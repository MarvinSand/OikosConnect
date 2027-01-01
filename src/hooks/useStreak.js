import { useEffect, useSyncExternalStore } from 'react'
import { supabase } from '../lib/supabase'
import { readCache, writeCache } from '../lib/swrCache'
import { userTimeZone } from '../lib/prayerDays'
import { refreshWidgets } from '../lib/widgets'
import { useAuth } from './useAuth'
import { useRefresh } from '../lib/pullRefresh'

// Eigene Gebetsserie – EIN geteilter Stand für Kopfleiste, Seitenleiste, Übersicht
// (RPC get_my_streak, phase150). `prayedNow()` nach jedem gespeicherten Gebet rufen:
// zählt sofort hoch und gleicht dann mit dem Server ab.
const EMPTY = { current: 0, longest: 0, prayed_today: false, live: 0, loaded: false }

let uid = null
let state = EMPTY
let timer = null
let celebrate = null // Zahl der neuen Serie, kurz nach dem ersten Gebet des Tages
let held = 0 // > 0: Gebetsmodus oder Live-Gebet ist offen, die Feier wartet bis danach
const listeners = new Set()
const emit = () => listeners.forEach(l => l())

async function load() {
  if (!uid) return
  const forUid = uid
  const { data, error } = await supabase.rpc('get_my_streak', { p_tz: userTimeZone() })
  if (error || !data || Array.isArray(data) || uid !== forUid) return // alten Stand behalten
  state = { ...EMPTY, ...data, loaded: true }
  writeCache(uid, 'streak', { ...state, live: 0 })
  emit()
}

export function refreshStreak(delay = 300) {
  clearTimeout(timer)
  timer = setTimeout(load, delay)
}

export function prayedNow() {
  if (uid && state.loaded && !state.prayed_today) {
    const current = state.current + 1
    state = { ...state, current, prayed_today: true, longest: Math.max(state.longest, current) }
    celebrate = current
    writeCache(uid, 'streak', { ...state, live: 0 })
    emit()
  }
  refreshStreak(1500)
  refreshWidgets()
}

export function clearCelebration() {
  if (celebrate == null) return
  celebrate = null
  emit()
}

// Solange aufgerufen: keine Feier zeigen (Gebetsmodus, Live-Gebet). Gibt frei, sobald die Seite schließt.
export function useHoldCelebration() {
  useEffect(() => {
    held++
    return () => { held--; emit() }
  }, [])
}

const subscribe = l => { listeners.add(l); return () => listeners.delete(l) }
export const useStreak = () => useSyncExternalStore(subscribe, () => state)
export const useStreakCelebration = () => useSyncExternalStore(subscribe, () => (held ? null : celebrate))

// Hält den Stand aktuell. Nur einmal einhängen (AppShellInner).
export function useStreakSync() {
  const { user } = useAuth()
  const userId = user?.id ?? null
  if (uid !== userId) {
    uid = userId
    celebrate = null
    const cached = readCache(userId, 'streak')
    // Stand von gestern: „heute gebetet“ gilt nicht mehr
    const sameDay = cached?.today && new Date(`${cached.today}T12:00:00`).toDateString() === new Date().toDateString()
    state = cached ? { ...EMPTY, ...cached, prayed_today: sameDay ? cached.prayed_today : false } : EMPTY
  }
  useRefresh(load)
  useEffect(() => {
    if (!userId) return undefined
    refreshStreak()
    const onVisible = () => { if (!document.hidden) refreshStreak() }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [userId])
}
