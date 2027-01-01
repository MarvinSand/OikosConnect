import { useState, useEffect, useCallback, useRef } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from './useAuth'
import { readCache, writeCache } from '../lib/swrCache'
import { newInviteCode } from '../lib/inviteCode'
import { useRefresh } from '../lib/pullRefresh'

// `useCommunities` wird von über zehn Komponenten benutzt, von denen mehrere
// gleichzeitig auf einer Seite hängen (Sheets, Composer, Modals). Ohne
// gemeinsamen Cache feuerte jede Instanz dieselben zwei Abfragen erneut.
// Der Cache liefert einen sofortigen Startwert und bündelt parallele Ladungen.
let cache = { userId: null, rows: null }
let inFlight = null

async function fetchCommunities(userId) {
  // Mitgliederzahl als eingebettetes Aggregat statt als zweiter, vom
  // ersten Ergebnis abhängiger Request - ein Round-Trip statt zwei.
  const { data, error } = await supabase
    .from('community_members')
    .select('id, role, joined_at, community_id, communities(id, name, description, is_public, join_mode, avatar_url, invite_code, created_by, created_at, community_type, region_key, address, latitude, longitude, meeting_info, community_members(count))')
    .eq('user_id', userId)

  // Fehler weiterwerfen: ein Netzwerkfehler soll die (gecachte) Liste nicht
  // durch eine leere ersetzen
  if (error) throw error
  if (!data || data.length === 0) return []

  return data.map((m) => {
    const { community_members: countRows, ...community } = m.communities || {}
    return {
      membershipId: m.id,
      role: m.role,
      joinedAt: m.joined_at,
      memberCount: countRows?.[0]?.count || 1,
      ...community,
    }
  })
}

export function useCommunities() {
  const { user } = useAuth()
  const userId = user?.id ?? null
  // Nach App-Start aus dem persistenten Cache vorbefüllen (siehe swrCache.js)
  if (userId && cache.userId !== userId) {
    const persisted = readCache(userId, 'communities')
    if (Array.isArray(persisted)) cache = { userId, rows: persisted }
  }
  const cached = cache.userId === userId ? cache.rows : null

  const [myCommunities, setMyCommunities] = useState(cached || [])
  const [loading, setLoading] = useState(!cached)
  const mounted = useRef(true)

  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])

  const load = useCallback(async (force = false) => {
    if (!userId) {
      setMyCommunities([])
      setLoading(false)
      return
    }

    if (force || !inFlight || cache.userId !== userId) {
      if (force || cache.userId !== userId) inFlight = null
      if (!inFlight) {
        inFlight = fetchCommunities(userId).then(
          rows => { cache = { userId, rows }; writeCache(userId, 'communities', rows); inFlight = null; return rows },
          () => { inFlight = null; return cache.userId === userId && cache.rows ? cache.rows : [] },
        )
      }
    }

    const pending = inFlight
    if (!cache.rows || cache.userId !== userId) setLoading(true)
    const rows = await pending
    if (!mounted.current) return
    setMyCommunities(rows)
    setLoading(false)
  }, [userId])

  useEffect(() => {
    if (!userId) {
      setMyCommunities([])
      setLoading(false)
      return
    }
    load()
  }, [userId, load])

  useRefresh(() => load()) // ohne force: mehrere Instanzen teilen sich eine Abfrage

  async function createCommunity({ name, description, is_public = false, join_mode = 'open', community_type = 'group', address = null, latitude = null, longitude = null, meeting_info = null }) {
    const invite_code = newInviteCode()
    const { data, error } = await supabase.rpc('create_community', {
      p_name: name,
      p_description: description || '',
      p_invite_code: invite_code,
      p_is_public: is_public,
    })
    if (error) throw error
    let community = typeof data === 'string' ? JSON.parse(data) : data

    // Standortfelder und Beitritts-Modus gehören nicht zur create_community-RPC
    // – als Admin dürfen wir die eigene, gerade erstellte Community direkt aktualisieren.
    if (community_type === 'gemeinde' || join_mode !== 'open') {
      const patch = { join_mode }
      if (community_type === 'gemeinde') Object.assign(patch, { community_type, address, latitude, longitude, meeting_info })
      const { data: updated, error: updateError } = await supabase
        .from('communities')
        .update(patch)
        .eq('id', community.id)
        .select('*')
        .single()
      if (!updateError && updated) community = updated
    }

    // Create a community conversation (don't throw if this fails)
    try {
      await supabase.from('conversations').insert({ type: 'community', community_id: community.id })
    } catch (_) {
      // Silently ignore – chat will be created lazily
    }

    await load(true)
    return community
  }

  // RPC (SECURITY DEFINER): private Communities sind für Nicht-Mitglieder
  // weder lesbar noch per Insert beitretbar – der Code ist die Einladung.
  async function joinByCode(code) {
    const { data, error } = await supabase.rpc('join_community_by_code', { p_code: code.trim() })
    if (error) throw new Error(error.message || 'Kein gültiger Code')
    await load(true)
    return typeof data === 'string' ? JSON.parse(data) : data
  }

  async function leaveCommunity(communityId) {
    setMyCommunities(prev => prev.filter(c => c.id !== communityId))
    // Cache invalidieren, sonst zeigen andere Instanzen die Community weiter an
    if (cache.userId === userId && cache.rows) {
      cache = { userId, rows: cache.rows.filter(c => c.id !== communityId) }
      writeCache(userId, 'communities', cache.rows)
    }
    const { error } = await supabase.from('community_members').delete().eq('community_id', communityId).eq('user_id', userId)
    if (error) { await load(true); throw error }
  }

  // Nur der Ersteller darf löschen (RLS: created_by = auth.uid()). Alle
  // abhängigen Zeilen (Mitglieder, Chat, Beiträge, Events, …) hängen per
  // ON DELETE CASCADE an communities.id, siehe phase58_community_admin.sql.
  async function deleteCommunity(communityId) {
    setMyCommunities(prev => prev.filter(c => c.id !== communityId))
    if (cache.userId === userId && cache.rows) {
      cache = { userId, rows: cache.rows.filter(c => c.id !== communityId) }
      writeCache(userId, 'communities', cache.rows)
    }
    const { error } = await supabase.from('communities').delete().eq('id', communityId)
    if (error) throw error
  }

  const reload = useCallback(() => load(true), [load])

  return { myCommunities, loading, createCommunity, joinByCode, leaveCommunity, deleteCommunity, reload }
}
