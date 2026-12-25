import { useEffect, useSyncExternalStore } from 'react'
import { useLocation } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { subscribeShared } from '../lib/realtime'
import { readCache, writeCache } from '../lib/swrCache'
import { useAuth } from './useAuth'

// Zahlen für „Neues“ in Navigation, Reitern und Kopfleiste – EIN geteilter Store und
// EIN Request (RPC get_nav_counts, phase146) statt einer Abfrage pro Stelle.
//
// Zwei Arten von Zahlen:
// - seit dem letzten Besuch neu (SEEN_KEYS): „zuletzt gesehen“ liegt pro Nutzer in
//   localStorage; beim ersten Mal = jetzt, damit niemand mit einer großen Zahl startet.
// - offen, bis erledigt: requests (Geschwister-Anfragen), chats (ungelesene Chats).
const SEEN_KEYS = ['highlights', 'feed', 'prayers', 'events', 'studies']
const EMPTY = { highlights: 0, feed: 0, prayers: 0, events: 0, studies: 0, requests: 0, chats: 0 }

let uid = null
let counts = EMPTY
const listeners = new Set()
const viewing = new Map() // Bereich → wie oft er gerade sichtbar ist
let timer = null
let rpcMissing = false

function setCounts(next) {
  if (Object.keys(EMPTY).every(k => next[k] === counts[k])) return
  counts = next
  if (uid) writeCache(uid, 'navCounts', counts)
  listeners.forEach(l => l())
}

const seenKey = k => `oikos_seen:${uid}:${k}`
function readSeen(k) {
  const now = new Date().toISOString()
  try {
    const v = localStorage.getItem(seenKey(k))
    if (v) return v
    localStorage.setItem(seenKey(k), now)
  } catch { /* privater Modus: zählt dann ab jetzt */ }
  return now
}
function writeSeen(k) {
  if (!uid) return
  try { localStorage.setItem(seenKey(k), new Date().toISOString()) } catch { /* ignore */ }
}

// Solange phase146 nicht eingespielt ist: dieselben Zahlen aus Einzelabfragen.
async function loadSingly(seen) {
  const count = (table, owner, key) => supabase.from(table)
    .select('id', { count: 'exact', head: true }).gt('created_at', seen[key]).neq(owner, uid)
  const [highlights, feed, prayers, events, studies, requests, chats] = await Promise.all([
    supabase.rpc('get_home_highlights'),
    count('feed_posts', 'author_id', 'feed').is('moderation_hidden_at', null),
    count('personal_prayer_requests', 'owner_id', 'prayers').eq('visibility', 'public').is('moderation_hidden_at', null),
    count('world_map_activities', 'author_id', 'events').or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`),
    count('call_rooms', 'created_by', 'studies').eq('is_study', true),
    supabase.from('friendships').select('id', { count: 'exact', head: true }).eq('addressee_id', uid).eq('status', 'pending'),
    supabase.rpc('get_my_conversations'),
  ])
  return {
    highlights: (highlights.data || []).filter(h => Date.parse(h.created_at) > Date.parse(seen.highlights)).length,
    feed: feed.count || 0, prayers: prayers.count || 0, events: events.count || 0,
    studies: studies.count || 0, requests: requests.count || 0,
    chats: (chats.data || []).filter(c => c.unread).length,
  }
}

async function load() {
  if (!uid) return
  const forUid = uid
  const seen = Object.fromEntries(SEEN_KEYS.map(k => [k, readSeen(k)]))
  let { data, error } = rpcMissing ? {} : await supabase.rpc('get_nav_counts', { p_seen: seen })
  if (error?.code === 'PGRST202') { rpcMissing = true; error = null }
  if (rpcMissing) data = await loadSingly(seen)
  if (error || !data || uid !== forUid) return // alten Stand behalten
  const next = { ...EMPTY, ...data }
  for (const k of SEEN_KEYS) {
    if (viewing.has(k)) { next[k] = 0; writeSeen(k) }
    else if (readSeen(k) !== seen[k]) next[k] = 0 // während der Abfrage angesehen
  }
  setCounts(next)
}

// Mehrere Auslöser kurz hintereinander (Seitenwechsel, Nachrichten-Schwall) = eine Abfrage
export function refreshNavCounts(delay = 400) {
  clearTimeout(timer)
  timer = setTimeout(load, delay)
}

function subscribe(l) {
  listeners.add(l)
  return () => listeners.delete(l)
}

export function useNavCounts() {
  return useSyncExternalStore(subscribe, () => counts)
}

// Bereich gilt als gesehen, solange er sichtbar ist (key = null: gerade nicht).
export function useMarkSeen(key) {
  const { user } = useAuth()
  useEffect(() => {
    if (!key || !user?.id) return undefined
    viewing.set(key, (viewing.get(key) || 0) + 1)
    writeSeen(key)
    setCounts({ ...counts, [key]: 0 })
    return () => {
      const n = viewing.get(key) - 1
      if (n > 0) viewing.set(key, n)
      else viewing.delete(key)
      writeSeen(key)
    }
  }, [key, user?.id])
}

// Hält den Store aktuell. Nur einmal einhängen (AppShellInner).
export function useNavCountsSync() {
  const { user } = useAuth()
  const { pathname } = useLocation()
  const userId = user?.id ?? null

  // Während des Renderns, damit useMarkSeen in Kind-Effekten schon den richtigen Nutzer hat
  if (uid !== userId) {
    uid = userId
    counts = { ...EMPTY, ...(readCache(userId, 'navCounts') || {}) }
  }

  useEffect(() => { if (userId) refreshNavCounts() }, [userId, pathname])

  useEffect(() => {
    if (!userId) return undefined
    const tick = () => { if (!document.hidden) refreshNavCounts() }
    const interval = setInterval(tick, 60000)
    document.addEventListener('visibilitychange', tick)
    const unsubscribe = subscribeShared(
      'messages-insert',
      [{ event: 'INSERT', schema: 'public', table: 'messages' }],
      tick,
    )
    return () => {
      clearInterval(interval)
      document.removeEventListener('visibilitychange', tick)
      unsubscribe()
    }
  }, [userId])
}
