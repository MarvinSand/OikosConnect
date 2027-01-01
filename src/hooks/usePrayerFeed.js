import { useState, useEffect, useCallback, useRef } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from './useAuth'
import { readCache, writeCache } from '../lib/swrCache'
import { useRefresh } from '../lib/pullRefresh'
import {
  normalizePrayer, dedupePrayers, sortByCreatedDesc,
  KIND_OIKOS, KIND_PERSONAL,
} from '../lib/prayerModel'

// ════════════════════════════════════════════════════════════════════════
// Der Gebete-Feed
// ════════════════════════════════════════════════════════════════════════
// Vereint sämtliche Gebete, die für den Nutzer sichtbar sind – eigene und
// öffentliche Anliegen, Anliegen von Geschwistern, Oikos-Anliegen, Community-
// Anliegen und im Chat geteilte Gebete – dedupliziert und nach Datum sortiert.
// Offen/Erhört, Kreis und Thema filtert der Feed selbst (pages/ForYou), damit
// ein Filterwechsel nichts neu laden muss.

const PROFILE_SELECT = 'profiles!owner_id(id, username, full_name, gender, is_christian, avatar_url)'

// Fehler weiterwerfen statt still als „keine Gebete" zu behandeln – sonst
// würde ein Netzwerkfehler den gecachten Feed mit einer leeren Liste
// überschreiben.
function rowsOrThrow({ data, error }) {
  if (error) throw error
  return data || []
}

// Verbundene Geschwister (akzeptierte Freundschaften).
// 'Alle' lädt Geschwister- UND Oikos-Gebete parallel – beide brauchen die
// Freundesliste. Kurz gehaltenes Promise, damit nur ein Request rausgeht.
let siblingIdsMemo = { userId: null, at: 0, promise: null }
export function fetchSiblingIds(userId) {
  const now = Date.now()
  if (siblingIdsMemo.userId === userId && now - siblingIdsMemo.at < 3000) return siblingIdsMemo.promise
  const promise = fetchSiblingIdsRaw(userId).catch(err => { siblingIdsMemo = { userId: null, at: 0, promise: null }; throw err })
  siblingIdsMemo = { userId, at: now, promise }
  return promise
}

async function fetchSiblingIdsRaw(userId) {
  const data = rowsOrThrow(await supabase
    .from('friendships')
    .select('requester_id, addressee_id')
    .or(`requester_id.eq.${userId},addressee_id.eq.${userId}`)
    .eq('status', 'accepted'))
  return data.map(f => (f.requester_id === userId ? f.addressee_id : f.requester_id))
}

// ── Einzelne Quellen ────────────────────────────────────────────────────
const LIMIT = 150 // je Quelle
const personalQuery = () => supabase.from('personal_prayer_requests')
  .select(`*, ${PROFILE_SELECT}`).order('created_at', { ascending: false }).limit(LIMIT)
const personal = (res, source) => rowsOrThrow(res).map(r => normalizePrayer(r, { kind: KIND_PERSONAL, source }))

// Öffentliche Anliegen (inkl. eigener)
const fetchPublic = async () => personal(await personalQuery().eq('visibility', 'public'), 'personal')

// Eigene Anliegen – unabhängig von der Sichtbarkeit (privat, Geschwister,
// bestimmte Personen, Community, öffentlich).
const fetchOwn = async userId => personal(await personalQuery().eq('owner_id', userId), 'personal')

// Anliegen verbundener Geschwister: persönliche und Oikos-Anliegen
async function fetchSiblings(userId) {
  const ids = await fetchSiblingIds(userId)
  if (ids.length === 0) return []
  // Kein profiles!owner_id-Embed bei prayer_requests: owner_id verweist auf
  // auth.users, nicht auf profiles – PostgREST kann den Join nicht auflösen
  // und lässt die ganze Abfrage leer laufen. Profile werden in
  // attachPrayerContext() separat nachgeladen (wie usePrayerRequests.js).
  const [own, oikos] = await Promise.all([
    personalQuery().in('owner_id', ids).in('visibility', ['public', 'siblings']),
    supabase.from('prayer_requests').select('*').in('owner_id', ids).not('person_id', 'is', null)
      .order('created_at', { ascending: false }).limit(LIMIT),
  ])
  return [
    ...personal(own, 'sibling'),
    // zählt zu „Geschwister“ und zu „Oikos“
    ...rowsOrThrow(oikos).map(r => ({ ...normalizePrayer(r, { kind: KIND_OIKOS, source: 'oikos' }), sources: ['oikos', 'sibling'] })),
  ]
}

async function fetchOwnOikos() {
  // Maps -> Personen -> Anliegen früher 3 Requests in Reihe; die RPC (phase77)
  // läuft als SECURITY INVOKER und liefert dieselben Zeilen in einem.
  const data = rowsOrThrow(await supabase.rpc('get_own_oikos_prayers', { p_status: 'all', p_limit: LIMIT }))
  return data.map(r => normalizePrayer(r, { kind: KIND_OIKOS, source: 'oikos' }))
}

// Anliegen aus allen Communities, in denen der Nutzer Mitglied ist.
// Keine Mitgliedschafts-Vorab-Query: die Policy "Read personal_prayer_requests"
// zeigt Community-Anliegen ohnehin nur Mitgliedern der jeweiligen Community.
const fetchCommunities = async () => personal(
  await personalQuery().eq('visibility', 'community').not('visibility_community_id', 'is', null), 'community')

// Gebete, die in einem Chat geteilt wurden (Direktnachricht oder Community).
async function fetchShared() {
  // Keine conversation_members-Vorab-Query: die Policy "conversation members
  // can read messages" liefert ohnehin nur Nachrichten eigener Chats.
  const msgs = rowsOrThrow(await supabase
    .from('messages')
    .select('personal_prayer_request_id, prayer_request_id, created_at')
    .eq('type', 'prayer_request')
    .neq('is_deleted', true)
    .order('created_at', { ascending: false })
    .limit(LIMIT))

  const ids = column => [...new Set(msgs.map(m => m[column]).filter(Boolean))]
  const personalIds = ids('personal_prayer_request_id')
  const oikosIds = ids('prayer_request_id')
  const none = Promise.resolve({ data: [] })
  const [own, oikos] = await Promise.all([
    personalIds.length ? personalQuery().in('id', personalIds) : none,
    oikosIds.length ? supabase.from('prayer_requests').select('*').in('id', oikosIds) : none,
  ])
  return [
    ...(own.data || []).map(r => normalizePrayer(r, { kind: KIND_PERSONAL, source: 'shared' })),
    ...(oikos.data || []).map(r => normalizePrayer(r, { kind: KIND_OIKOS, source: 'shared' })),
  ]
}

// ── Herkunft + Autor nachladen ───────────────────────────────────────────
// Person → Map → Map-Besitzer bzw. Community-Name, sowie die Autoren-Profile
// von Oikos-Anliegen (prayer_requests.owner_id verweist auf auth.users, nicht
// auf profiles – ein profiles!owner_id-Embed dort scheitert und lässt die
// Abfrage leer laufen). Bewusst als eigene .in()-Queries statt verschachtelter
// Embeds: ein nicht auflösbarer Join würde die ganze Liste still leeren
// (siehe CLAUDE.md). Schlägt hier etwas fehl, fehlt nur die Kontext-Zeile
// bzw. der Autor.
export async function attachPrayerContext(prayers, userId) {
  const personIds = [...new Set(prayers.map(p => p.personId).filter(Boolean))]
  const communityIds = [...new Set(prayers.map(p => p.communityId).filter(Boolean))]
  const oikosOwnerIds = [...new Set(prayers.filter(p => p.kind === KIND_OIKOS && !p.author).map(p => p.ownerId).filter(Boolean))]
  if (personIds.length === 0 && communityIds.length === 0 && oikosOwnerIds.length === 0) return prayers

  // Früher 3 Requests in Reihe (Person -> Map -> Besitzer); jetzt eine RPC
  // (phase77, SECURITY INVOKER). Schlägt sie fehl, fehlt nur die Kontext-Zeile.
  const { data: ctx } = await supabase.rpc('get_prayer_context', {
    p_person_ids: personIds, p_community_ids: communityIds, p_owner_ids: oikosOwnerIds,
  })
  const byId = list => Object.fromEntries((list || []).map(x => [x.id, x]))
  const personById = byId(ctx?.people)
  const communityById = byId(ctx?.communities)
  const mapById = byId(ctx?.maps)
  const profileById = byId(ctx?.profiles)

  return prayers.map(p => {
    const withAuthor = !p.author && profileById[p.ownerId] ? { ...p, author: profileById[p.ownerId] } : p

    if (withAuthor.communityId) {
      const community = communityById[withAuthor.communityId]
      return community ? { ...withAuthor, communityName: community.name } : withAuthor
    }
    const person = withAuthor.personId ? personById[withAuthor.personId] : null
    if (!person) return withAuthor
    const map = person.map_id ? mapById[person.map_id] : null
    const owner = map?.user_id && map.user_id !== userId ? profileById[map.user_id] : null
    return {
      ...withAuthor,
      personName: withAuthor.personName || person.name,
      mapId: map?.id || person.map_id || null,
      mapName: map?.name || null,
      mapOwnerId: map?.user_id || null,
      mapOwnerName: owner ? (owner.full_name || owner.username) : null,
      isOwnMap: !!map && map.user_id === userId,
    }
  })
}

async function fetchPrayers(userId) {
  // Ein Gebet kann über mehrere Wege sichtbar sein (z.B. Community-Anliegen,
  // das jemand im Chat geteilt hat) – dedupePrayers merkt sich alle.
  const groups = await Promise.all([
    fetchPublic(), fetchOwn(userId), fetchSiblings(userId), fetchOwnOikos(), fetchCommunities(), fetchShared(),
  ])
  return sortByCreatedDesc(await attachPrayerContext(dedupePrayers(groups.flat()), userId))
}

const CACHE = 'prayerFeed'

export function usePrayerFeed() {
  const { user } = useAuth()
  // Letzten Stand (siehe swrCache.js) sofort zeigen, still aktualisieren
  const [prayers, setPrayers] = useState(() => readCache(user?.id, CACHE) ?? [])
  const [loading, setLoading] = useState(() => readCache(user?.id, CACHE) === undefined)
  // Zwei Ladevorgänge zugleich (Öffnen + Speichern): nur die jüngste Antwort zählt
  const runRef = useRef(0)

  const load = useCallback(async () => {
    if (!user) return
    const run = ++runRef.current
    try {
      const fresh = await fetchPrayers(user.id)
      if (run !== runRef.current) return
      writeCache(user.id, CACHE, fresh)
      setPrayers(fresh)
    } catch (err) {
      console.error('[usePrayerFeed] Laden fehlgeschlagen:', err)
    } finally {
      if (run === runRef.current) setLoading(false)
    }
  }, [user?.id])

  useEffect(() => { load() }, [load])
  useRefresh(load)

  return { prayers, loading, reload: load }
}
