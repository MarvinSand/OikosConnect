import { useSyncExternalStore } from 'react'

// Bevorzugte Übersetzung für eingeblendete Verse (Vers-Sheets, Lernbereich).
// Wird gesetzt, sobald jemand an einem Vers die Übersetzung wechselt, und gilt
// dann überall – unabhängig von der Übersetzung, in der ein Vers geteilt wurde.
const KEY = 'oikos-verse-bible-id'
const listeners = new Set()
let current = null
try { current = localStorage.getItem(KEY) } catch { /* ignore */ }

export function getVerseBibleId() { return current }

export function setVerseBibleId(id) {
  current = id ? String(id) : null
  try { current ? localStorage.setItem(KEY, current) : localStorage.removeItem(KEY) } catch { /* ignore */ }
  listeners.forEach(fn => fn())
}

export function useVerseBibleId() {
  return useSyncExternalStore(fn => { listeners.add(fn); return () => listeners.delete(fn) }, () => current, () => current)
}
