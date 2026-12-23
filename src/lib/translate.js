import { supabase } from './supabase'

// Übersetzung von Nutzertexten (Beiträge, Gebete, Kommentare, Chats, Events …).
// Der Aufruf läuft über die Edge Function `translate-text` (Google Cloud Translation,
// Schlüssel nur serverseitig). Serverseitig gibt es einen gemeinsamen Cache
// (Tabelle translation_cache), clientseitig einen Speicher-Cache pro Sitzung.

const mem = new Map()      // key → { text, source }
const inflight = new Map() // key → Promise

export function translateText(text, target) {
  const clean = String(text || '').trim()
  if (!clean) return Promise.resolve({ text: '', source: null })
  const key = `${target}\u0000${clean}`
  if (mem.has(key)) return Promise.resolve(mem.get(key))
  if (inflight.has(key)) return inflight.get(key)
  const p = supabase.functions.invoke('translate-text', { body: { text: clean, target } })
    .then(({ data, error }) => {
      if (error || !data?.translated) throw new Error(data?.error || error?.message || 'translate_failed')
      const out = { text: data.translated, source: data.source || null }
      mem.set(key, out)
      return out
    })
    .finally(() => inflight.delete(key))
  inflight.set(key, p)
  return p
}
