import { Capacitor, registerPlugin } from '@capacitor/core'
import { supabase } from './supabase'
import { getLang } from '../i18n'

// Widgets für Home- und Sperrbildschirm. Gezeichnet werden sie nativ
// (Android: java/…/widgets, iOS: OikosWidgets), sie holen ihre Daten selbst mit einem
// eigenen Zugang (nur lesen, je Gerät, RPC get_widget_data, phase161). Hier: Zugang
// anlegen, nach Änderungen auffrischen, beim Abmelden löschen.
const plugin = Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('OikosWidgets') ? registerPlugin('OikosWidgets') : null

// false im Web und in älteren App-Versionen ohne Widgets
export const widgetsAvailable = !!plugin

const RELOAD_EVERY = 5 * 60 * 1000
let busy = null
let lastReload = 0
let timer = null

export const getWidgetState = () => plugin.getState()
export const pinWidget = kind => plugin.pin({ kind }).then(r => !!r.ok)

async function connect(userId) {
  const s = await plugin.getState()
  const lang = getLang() === 'de' ? 'de' : 'en'
  const mine = s.token && s.uid === userId
  if (mine && s.lang === lang) return plugin.reload({ force: false })
  let token = mine ? s.token : null
  if (!token) {
    // Von einem anderen Konto übrig (z. B. App neu installiert)
    if (s.token) await supabase.rpc('revoke_widget_token', { p_token: s.token })
    const { data, error } = await supabase.rpc('create_widget_token', { p_platform: Capacitor.getPlatform() })
    if (error || !data) return
    token = data
  }
  await plugin.setSession({
    url: import.meta.env.VITE_SUPABASE_URL, key: import.meta.env.VITE_SUPABASE_ANON_KEY, token, uid: userId, lang,
  })
}

// Beim App-Start, beim Zurückkehren und nach einem Sprachwechsel
export function connectWidgets(userId) {
  if (!plugin || !userId) return Promise.resolve()
  busy ??= connect(userId).catch(() => {}).finally(() => { busy = null })
  return busy
}

export async function disconnectWidgets() {
  if (!plugin) return
  await busy
  const { token } = await plugin.getState()
  await plugin.clear()
  if (token) await supabase.rpc('revoke_widget_token', { p_token: token })
}

// Nach einem Gebet: Die Serie soll sofort stimmen
export function refreshWidgets(delay = 2000) {
  if (!plugin) return
  clearTimeout(timer)
  timer = setTimeout(() => { lastReload = Date.now(); plugin.reload({ force: true }).catch(() => {}) }, delay)
}

// Beim Verlassen der App: neue Bekenntnisse, Anliegen oder Termine übernehmen
export function refreshWidgetsOnLeave() {
  if (plugin && Date.now() - lastReload > RELOAD_EVERY) refreshWidgets(0)
}

export const onWidgetOpen = fn => plugin.addListener('open', fn)
