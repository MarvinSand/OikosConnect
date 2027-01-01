import { useSyncExternalStore } from 'react'

// Gebetszeit, die man für einen Blick in die Oikos Map oder ein Profil verlassen hat:
// { userId, items, options, refs }. Nur bis zum Neuladen gemerkt.
let state = null
const subs = new Set()
export function setPrayerResume(next) { state = next; subs.forEach(f => f()) }
export const usePrayerResume = () => useSyncExternalStore(f => { subs.add(f); return () => subs.delete(f) }, () => state)
