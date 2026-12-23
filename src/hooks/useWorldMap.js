import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from './useAuth'
import { readCache, writeCache } from '../lib/swrCache'
import { syncRegionGroupsFromCoords } from '../lib/regionGroups'
import { customSlots } from '../lib/recurrence'

export function haversine(lat1, lon1, lat2, lon2) {
  const R = 6371
  const dLat = (lat2 - lat1) * Math.PI / 180
  const dLon = (lon2 - lon1) * Math.PI / 180
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) ** 2
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

// Ablaufzeit einer Aktivität berechnen. Wiederkehrende Events ohne Enddatum
// laufen nie ab (bleiben dauerhaft in der "kommende Events"-Liste); mit
// Enddatum der Serie läuft die Karten-Sichtbarkeit an diesem Tag aus.
// Einmalige Events verschwinden wie bisher kurz nach ihrem Ende.
function computeExpiresAt(data) {
  // Einzelne Termine: läuft nach dem letzten Termin (+ Dauer bzw. 3 h) ab
  if (data.recurrence_freq === 'custom') {
    const slots = customSlots(data)
    if (!slots.length) return null
    const lastEnd = Math.max(...slots.map(s => (s.end ? s.end.getTime() : s.start.getTime() + 3 * 60 * 60 * 1000)))
    return new Date(lastEnd + 60 * 60 * 1000).toISOString()
  }
  if (data.recurrence_freq) {
    return data.recurrence_end_date
      ? new Date(`${data.recurrence_end_date}T23:59:59`).toISOString()
      : null
  }
  if (data.ends_at) return new Date(new Date(data.ends_at).getTime() + 60 * 60 * 1000).toISOString()
  if (data.starts_at) return new Date(new Date(data.starts_at).getTime() + 3 * 60 * 60 * 1000).toISOString()
  return null
}

// Eine Gemeinde mit mehreren Treffpunkten erscheint pro Standort als eigener Pin/
// Listeneintrag – alle zeigen auf dieselbe Community (gleiche `id`). `pinKey`
// unterscheidet die Einträge (Haupt-Standort = id).
function expandGemeindeLocations(gems) {
  const out = []
  for (const { locations, ...g } of gems || []) {
    out.push({ ...g, pinKey: g.id })
    for (const loc of locations || []) {
      if (loc.latitude == null || loc.longitude == null) continue
      out.push({
        ...g,
        pinKey: `${g.id}:${loc.id}`,
        location_label: loc.label || null,
        address: loc.address || g.address,
        latitude: loc.latitude,
        longitude: loc.longitude,
        meeting_info: loc.meeting_info || g.meeting_info,
      })
    }
  }
  return out
}

// Gecachte Aktivitäten ohne die inzwischen abgelaufenen
function withoutExpired(acts) {
  const now = Date.now()
  return (acts || []).filter(a => !a.expires_at || new Date(a.expires_at).getTime() > now)
}

// `usersOnly`: nur eigenes Profil + sichtbare Nutzer laden (Mitgliederkarte in
// Communities), ohne Events und Gemeinden.
export function useWorldMap({ usersOnly = false } = {}) {
  const { user } = useAuth()
  // Zuletzt geladener Stand als Startwert (siehe swrCache.js)
  const [cached] = useState(() => readCache(user?.id, 'worldMap'))
  const [visibleUsers, setVisibleUsers] = useState(cached?.visibleUsers ?? [])
  const [activities, setActivities] = useState(() => withoutExpired(cached?.activities))
  const [gemeinden, setGemeinden] = useState(cached?.gemeinden ?? [])
  const [myProfile, setMyProfile] = useState(cached?.myProfile ?? null)
  const [loading, setLoading] = useState(!cached)
  const [loadFailed, setLoadFailed] = useState(false)

  const loadData = useCallback(async () => {
    if (!user) return
    if (!readCache(user.id, 'worldMap')) setLoading(true)
    setLoadFailed(false)
    try {
      const now = new Date().toISOString()

      // Profil, sichtbare Nutzer und Aktivitäten hängen nicht voneinander ab –
      // vorher liefen sie teils seriell. Wer auf der Karte sichtbar ist und mit
      // welcher Präzision entscheidet serverseitig get_world_map_users() (RPC):
      // Freunde sehen die Präzisionsstufe aus location_precision_friends, alle
      // anderen App-Nutzer die aus location_precision_public – 'hidden' schließt
      // die jeweilige Zielgruppe komplett aus. Das ersetzt den früheren
      // Freundschafts-Only-Filter (nur akzeptierte Freunde sahen überhaupt etwas).
      const [{ data: profile }, { data: worldMapUsers, error: usersError }, { data: acts }, { data: gems }] = await Promise.all([
        // Eigenes Profil inkl. privater Standortfelder nur über die Owner-RPC
        supabase.rpc('get_my_profile').maybeSingle(),
        supabase.rpc('get_world_map_users'),
        // Kein is_public-Filter mehr – Row Level Security entscheidet, welche Events
        // (öffentlich / Geschwister / Gemeinde / eigene) der Nutzer sehen darf.
        usersOnly ? { data: null } : supabase
          .from('world_map_activities')
          .select(`
            *,
            author:profiles!author_id(id, full_name, username, avatar_url),
            participants:activity_participants(user_id, joined_at, is_admin, profile:profiles!user_id(id, full_name, username, avatar_url, is_christian))
          `)
          .or(`expires_at.is.null,expires_at.gt.${now}`)
          .order('created_at', { ascending: false })
          .limit(500),
        // Öffentliche Gemeinden/Hausgemeinden mit Standort – RLS erlaubt
        // public.communities Lesen für alle (is_public = true), siehe phase58b.
        usersOnly ? { data: null } : supabase
          .from('communities')
          .select('id, name, description, avatar_url, address, latitude, longitude, meeting_info, locations:community_locations(id, label, address, latitude, longitude, meeting_info)')
          .eq('community_type', 'gemeinde')
          .eq('is_public', true)
          .not('latitude', 'is', null)
          .not('longitude', 'is', null)
          .limit(500),
      ])
      // Profil-Request fehlgeschlagen (z. B. offline): bisherigen Stand behalten
      if (!profile) { setLoadFailed(true); return }
      setMyProfile(profile)
      if (usersOnly) {
        if (usersError) { setLoadFailed(true); return }
        setVisibleUsers(worldMapUsers || [])
        const prev = readCache(user.id, 'worldMap')
        if (prev) writeCache(user.id, 'worldMap', { ...prev, myProfile: profile, visibleUsers: worldMapUsers || [] })
        return
      }
      setActivities(acts || [])
      const expandedGems = expandGemeindeLocations(gems)
      setGemeinden(expandedGems)
      setVisibleUsers(worldMapUsers || [])
      writeCache(user.id, 'worldMap', {
        myProfile: profile,
        activities: acts || [],
        gemeinden: expandedGems,
        visibleUsers: worldMapUsers || [],
      })
    } catch (err) {
      console.error('useWorldMap load failed:', err)
      setLoadFailed(true)
    } finally {
      setLoading(false)
    }
  }, [user?.id, usersOnly]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    loadData()
  }, [loadData])

  const nearbyUsers = myProfile?.latitude && myProfile?.longitude
    ? visibleUsers
        .map(u => ({
          ...u,
          distance: haversine(myProfile.latitude, myProfile.longitude, u.latitude, u.longitude),
        }))
        .sort((a, b) => a.distance - b.distance)
        .slice(0, 20)
    : []

  async function createActivity(data) {
    const visibility = data.visibility_mode || 'public'
    const { data: act, error } = await supabase
      .from('world_map_activities')
      .insert({
        author_id: user.id,
        title: data.title,
        description: data.description || null,
        avatar_url: data.avatar_url || null,
        image_urls: Array.isArray(data.image_urls) && data.image_urls.length > 0 ? data.image_urls : null,
        activity_type: data.activity_type,
        activity_emoji: data.activity_emoji || '📍',
        latitude: data.latitude,
        longitude: data.longitude,
        location_name: data.location_name || null,
        starts_at: data.starts_at || null,
        ends_at: data.ends_at || null,
        max_participants: data.max_participants || null,
        visibility_mode: visibility,
        visibility_user_ids: visibility === 'specific' && Array.isArray(data.visibility_user_ids)
          ? data.visibility_user_ids
          : [],
        is_public: visibility === 'public',
        recurrence_freq: data.recurrence_freq || null,
        recurrence_interval: data.recurrence_freq && data.recurrence_freq !== 'custom' ? (Number(data.recurrence_interval) || 1) : null,
        recurrence_weekdays: data.recurrence_freq === 'weekly' && Array.isArray(data.recurrence_weekdays) && data.recurrence_weekdays.length > 0
          ? data.recurrence_weekdays
          : null,
        recurrence_end_date: data.recurrence_freq && data.recurrence_freq !== 'custom' ? (data.recurrence_end_date || null) : null,
        recurrence_dates: data.recurrence_freq === 'custom' && Array.isArray(data.recurrence_dates) && data.recurrence_dates.length > 0
          ? data.recurrence_dates
          : null,
        expires_at: data.expires_at || computeExpiresAt(data),
      })
      .select(`
        *,
        author:profiles!author_id(id, full_name, username, avatar_url),
        participants:activity_participants(user_id, joined_at, is_admin, profile:profiles!user_id(id, full_name, username, avatar_url, is_christian))
      `)
      .single()
    if (!error && act) {
      // Bei Sichtbarkeit "Gemeinde": ausgewählte Communities verknüpfen
      if (visibility === 'communities' && Array.isArray(data.community_ids) && data.community_ids.length > 0) {
        const rows = data.community_ids.map(cid => ({ activity_id: act.id, community_id: cid }))
        const { error: commError } = await supabase.from('activity_communities').insert(rows)
        if (commError) console.error('activity_communities insert failed:', commError)
      }
      // join_activity() statt create_activity_chat(): legt zusätzlich zur
      // Chat-Mitgliedschaft auch den activity_participants-Eintrag für den
      // Ersteller an, damit er selbst als "beigetreten" gezählt wird (strikte
      // Obermenge derselben RPC-Signatur/Rückgabe).
      const { data: convId, error: chatError } = await supabase.rpc('join_activity', { p_activity_id: act.id })
      if (chatError) console.error('join_activity (on create) failed:', chatError)
      const actWithConv = {
        ...act,
        conversation_id: convId || null,
        participants: [
          ...(act.participants || []),
          { user_id: user.id, joined_at: new Date().toISOString(), profile: act.author },
        ],
      }
      setActivities(prev => [actWithConv, ...prev])
      return { act: actWithConv, error, chatError }
    }
    return { act, error }
  }

  async function joinActivityChat(activityId) {
    const { data: convId, error } = await supabase.rpc('join_activity_chat', { p_activity_id: activityId })
    if (!error && convId) {
      setActivities(prev =>
        prev.map(a => a.id !== activityId ? a : { ...a, conversation_id: convId })
      )
    }
    return { convId, error }
  }

  async function joinActivity(activityId) {
    const { data: convId, error } = await supabase.rpc('join_activity', { p_activity_id: activityId })
    if (!error) {
      setActivities(prev =>
        prev.map(a =>
          a.id !== activityId
            ? a
            : {
                ...a,
                conversation_id: convId,
                participants: [
                  ...(a.participants || []),
                  { user_id: user.id, joined_at: new Date().toISOString(), profile: myProfile },
                ],
              }
        )
      )
    }
    return { convId, error }
  }

  async function leaveActivity(activityId) {
    const { error } = await supabase.rpc('leave_activity', { p_activity_id: activityId })
    if (!error) {
      setActivities(prev =>
        prev.map(a =>
          a.id !== activityId
            ? a
            : { ...a, participants: (a.participants || []).filter(p => p.user_id !== user.id) }
        )
      )
    }
  }

  async function deleteActivity(activityId) {
    await supabase.from('world_map_activities').delete().eq('id', activityId)
    setActivities(prev => prev.filter(a => a.id !== activityId))
  }

  // Eigenes Event bearbeiten (Titel, Beschreibung, Emoji, Zeiten, Wiederholung)
  async function updateActivity(activityId, updates) {
    const patch = { ...updates }
    // Ablaufzeit neu berechnen, wenn sich Zeiten oder Wiederholung ändern
    const RECOMPUTE_KEYS = ['ends_at', 'starts_at', 'recurrence_freq', 'recurrence_end_date', 'recurrence_dates']
    if (RECOMPUTE_KEYS.some(k => k in updates)) {
      const current = activities.find(a => a.id === activityId) || {}
      patch.expires_at = computeExpiresAt({ ...current, ...updates })
    }
    const { data, error } = await supabase
      .from('world_map_activities')
      .update(patch)
      .eq('id', activityId)
      .select('*, author:profiles!author_id(id, full_name, username, avatar_url)')
      .single()
    if (!error && data) {
      // bestehende Felder (participants, conversation_id) erhalten
      setActivities(prev => prev.map(a => a.id === activityId ? { ...a, ...data } : a))
    }
    return { data, error }
  }

  // Ersteller macht Teilnehmer zu Event-Admins (dürfen bearbeiten) oder nimmt es zurück
  async function setActivityAdmin(activityId, userId, isAdmin) {
    const { error } = await supabase.rpc('set_activity_admin', { p_activity_id: activityId, p_user_id: userId, p_admin: isAdmin })
    if (!error) {
      setActivities(prev => prev.map(a => a.id !== activityId ? a : {
        ...a, participants: (a.participants || []).map(p => p.user_id === userId ? { ...p, is_admin: isAdmin } : p),
      }))
    }
    return { error }
  }

  async function updateLocationVisibility(showOnMap) {
    const { error } = await supabase
      .from('profiles')
      .update({
        show_on_world_map: showOnMap,
        world_map_last_updated: new Date().toISOString(),
      })
      .eq('id', user.id)
    if (!error) {
      setMyProfile(prev => ({ ...prev, show_on_world_map: showOnMap }))
      // Auf der Weltkarte sichtbar + Standort → automatisch in die Gruppen von
      // Land und Bundesland (best effort, Fehler stören das Speichern nicht)
      if (showOnMap && myProfile?.latitude != null && myProfile?.longitude != null) {
        syncRegionGroupsFromCoords(myProfile.latitude, myProfile.longitude).catch(() => {})
      }
    }
    return !error
  }

  // Adresse + Präzisions-Einstellungen (öffentlich/Freunde) speichern – patch
  // enthält nur die tatsächlich geänderten Felder (Auto-Save pro Feld in der
  // LocationSettingsSheet), analog zu updateLocationVisibility oben.
  async function updateLocationSettings(patch) {
    const { error } = await supabase
      .from('profiles')
      .update({ ...patch, world_map_last_updated: new Date().toISOString() })
      .eq('id', user.id)
    if (!error) {
      setMyProfile(prev => ({ ...prev, ...patch }))
    }
    return !error
  }

  const myActivities = activities.filter(a => a.author_id === user?.id)

  return {
    reload: loadData,
    visibleUsers,
    activities,
    gemeinden,
    nearbyUsers,
    myProfile,
    loading,
    loadFailed,
    createActivity,
    joinActivity,
    joinActivityChat,
    leaveActivity,
    deleteActivity,
    updateActivity,
    setActivityAdmin,
    updateLocationVisibility,
    updateLocationSettings,
    myActivities,
    reload: loadData,
  }
}
