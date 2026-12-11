import { publicOrigin } from './platform'

// Teilbare Links zu Weltkarten-Events und Gemeinden. Die Adresse öffnet die
// installierte App (Universal/App Link) oder sonst eine öffentliche Vorschauseite.
export const eventUrl = id => `${publicOrigin()}/event/${id}`
export const gemeindeUrl = id => `${publicOrigin()}/gemeinde/${id}`

// System-Teilen-Dialog (Web Share / WebView), sonst Link kopieren.
export async function shareExternal({ title, text, url }) {
  if (typeof navigator.share === 'function') {
    try { await navigator.share({ title, text, url }); return 'shared' } catch { return 'cancelled' }
  }
  try { await navigator.clipboard.writeText(url); return 'copied' } catch { return 'failed' }
}

// Lernbereich: offizielle Kurse per id ('fragen'), eigene per uuid → /lernen/<id>
const LEARN_UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
export const learnUrl = courseId => `${publicOrigin()}/lernen/${String(courseId).replace(/^u-/, '')}`
// Client-Kurs-id aus dem Link-Teil (uuid → 'u-<uuid>')
export const learnCourseIdFromSlug = slug => (new RegExp(`^${LEARN_UUID}$`, 'i').test(slug) ? `u-${slug.toLowerCase()}` : slug)
// Alle /lernen/<id>-Links in einem Text (beliebiger Host oder nur Pfad)
export function findLearnLinks(text) {
  if (!text) return []
  const re = new RegExp(`(?:^|[\\s(])(?:https?:\\/\\/[^\\s/]+)?\\/lernen\\/(${LEARN_UUID}|[a-z_]{2,40})(?![\\w-])`, 'gi')
  const out = []
  let m
  while ((m = re.exec(text))) {
    const id = learnCourseIdFromSlug(m[1])
    if (!out.includes(id)) out.push(id)
  }
  return out
}
