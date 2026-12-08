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
