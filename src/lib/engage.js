import { useSyncExternalStore } from 'react'

// Fenster, die von überall aufgehen können (Frage des Tages, Verskarte, Zeugnis,
// Begrüßen, Monatsrückblick …). Gerendert in components/engage/EngageHost.jsx, das
// einmal in GlobalHosts hängt – so überleben sie das Schließen eines Menüs/Sheets.
//   openEngage('question', { question })
let open = null
// Kleiner Hinweis unten („Magst du davon erzählen?“), verschwindet von selbst
let prompt = null
const listeners = new Set()
const emit = () => listeners.forEach(l => l())
const subscribe = l => { listeners.add(l); return () => listeners.delete(l) }

export function openEngage(kind, props = {}) {
  if (open?.kind === 'tour' && kind !== 'tour') return // Während der Tour ersetzt kein anderes Fenster sie
  open = { kind, props, key: Date.now() }; prompt = null; emit()
}
export function closeEngage() { if (open) { open = null; emit() } }
export const useEngage = () => useSyncExternalStore(subscribe, () => open)

// { emoji, title, text, cta, onAct, id } – `id` begrenzt, wie oft derselbe Hinweis kommt
const PAUSE = { verse: 20 * 3600e3 } // höchstens so oft (ms); ohne Eintrag jedes Mal
const memKey = id => `oikos_prompt:${id}`

export function offerPrompt(p, delay = 900) {
  if (p.id && PAUSE[p.id]) {
    try {
      const { at = 0, no = 0 } = JSON.parse(localStorage.getItem(memKey(p.id)) || '{}')
      // Dreimal weggewischt: zwei Wochen Ruhe
      if (Date.now() - at < (no >= 3 ? 14 * 86400e3 : PAUSE[p.id])) return false
      localStorage.setItem(memKey(p.id), JSON.stringify({ at: Date.now(), no: no >= 3 ? 0 : no }))
    } catch { /* ohne Speicher einfach zeigen */ }
  }
  setTimeout(() => { if (!open) { prompt = { ...p, key: Date.now() }; emit() } }, delay)
  return true
}

export function closePrompt(declined = false) {
  if (!prompt) return
  if (declined && prompt.id && PAUSE[prompt.id]) {
    try {
      const m = JSON.parse(localStorage.getItem(memKey(prompt.id)) || '{}')
      localStorage.setItem(memKey(prompt.id), JSON.stringify({ ...m, no: (m.no || 0) + 1 }))
    } catch { /* egal */ }
  }
  prompt = null
  emit()
}
export const usePrompt = () => useSyncExternalStore(subscribe, () => prompt)
