import { useEffect, useSyncExternalStore } from 'react'
import { supabase } from '../lib/supabase'
import { readCache, writeCache } from '../lib/swrCache'
import { userTimeZone } from '../lib/prayerDays'
import { useAuth } from './useAuth'
import { useRefresh } from '../lib/pullRefresh'

// Karten der Startseite in einem Aufruf (RPC get_home_engagement, phase155):
// { streak, live, question, start, newcomers, event, review }. EIN geteilter Stand,
// damit Startseite, Fragen-Seite und Fenster dasselbe zeigen.
const NAME = 'homeEngage'
let uid = null
let state = null
let busy = null
const listeners = new Set()
const set = next => { state = next; if (uid && next) writeCache(uid, NAME, next); listeners.forEach(l => l()) }

export function refreshHomeEngagement() {
  if (!uid) return Promise.resolve()
  if (busy) return busy
  const forUid = uid
  busy = supabase.rpc('get_home_engagement', { p_tz: userTimeZone() }).then(({ data, error }) => {
    if (uid !== forUid) return
    if (!error && data && !Array.isArray(data)) set(data)
    else if (!state) { state = { question: null, live: null }; listeners.forEach(l => l()) } // Fehler: letzten Stand behalten, sonst Karten weglassen
  }, () => {}).finally(() => { busy = null })
  return busy
}

// Sofort anzeigen, was der Server gleich bestätigt (Antwort gegeben, begrüßt …)
export function patchHomeEngagement(fn) { if (state) set(fn(state)) }

const subscribe = l => { listeners.add(l); return () => listeners.delete(l) }
// Nur mitlesen, ohne selbst zu laden (z. B. viele Karten im Feed)
export const useHomeEngagementState = () => useSyncExternalStore(subscribe, () => state)

export function useHomeEngagement() {
  const { user } = useAuth()
  const userId = user?.id ?? null
  if (uid !== userId) { uid = userId; busy = null; state = readCache(userId, NAME) || null }
  useEffect(() => {
    if (!userId) return undefined
    refreshHomeEngagement()
    const onVisible = () => { if (!document.hidden) refreshHomeEngagement() }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [userId])
  useRefresh(refreshHomeEngagement)
  return useHomeEngagementState()
}
