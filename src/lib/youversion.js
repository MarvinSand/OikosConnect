import { supabase } from './supabase'

const FUNCTIONS_BASE = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1`

async function authHeaders() {
  const { data: { session } } = await supabase.auth.getSession()
  if (!session?.access_token) throw new Error('not_authenticated')
  return { Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json' }
}

// Für den Sign-in/up-Flow (Login-Bildschirm): es gibt noch keine Oikos-
// Session. `apikey` reicht der Edge Function (verify_jwt ist dort
// deaktiviert, die Function unterscheidet den Modus selbst danach, ob ein
// gültiges Bearer-Token mitkommt oder nicht).
function anonHeaders() {
  return { apikey: import.meta.env.VITE_SUPABASE_ANON_KEY, 'Content-Type': 'application/json' }
}

// ─── YouVersion Login (OAuth/PKCE über die youversion-auth Edge Function) ───

export async function startYouVersionLogin(redirectUri) {
  const headers = await authHeaders()
  const res = await fetch(`${FUNCTIONS_BASE}/youversion-auth`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ action: 'start', redirectUri }),
  })
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'start_failed')
  return res.json() // { authorizeUrl, state }
}

export async function completeYouVersionLogin({ code, state, redirectUri }) {
  const headers = await authHeaders()
  const res = await fetch(`${FUNCTIONS_BASE}/youversion-auth`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ action: 'callback', code, state, redirectUri }),
  })
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'callback_failed')
  return res.json() // { connected: true }
}

// ─── "Mit YouVersion anmelden/registrieren" (Login-Bildschirm, kein Oikos-
// Login vorausgesetzt) ───

export async function startYouVersionSignIn(redirectUri) {
  const res = await fetch(`${FUNCTIONS_BASE}/youversion-auth`, {
    method: 'POST',
    headers: anonHeaders(),
    body: JSON.stringify({ action: 'start', redirectUri }),
  })
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'start_failed')
  return res.json() // { authorizeUrl, state, mode: 'signin' }
}

export async function completeYouVersionSignIn({ code, state, redirectUri }) {
  const res = await fetch(`${FUNCTIONS_BASE}/youversion-auth`, {
    method: 'POST',
    headers: anonHeaders(),
    body: JSON.stringify({ action: 'callback', code, state, redirectUri }),
  })
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'callback_failed')
  return res.json() // { email, tokenHash }
}

export async function disconnectYouVersion() {
  const headers = await authHeaders()
  const res = await fetch(`${FUNCTIONS_BASE}/youversion-auth`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ action: 'disconnect' }),
  })
  if (!res.ok) throw new Error('disconnect_failed')
  return res.json()
}

// ─── Bibeltext (bible-api Proxy) ───

const inflight = new Map()

// YouVersion bremst den App-Key (429, Wartezeit per Retry-After). Währenddessen gar
// nicht erst anfragen – jede Anfrage verlängert die Sperre.
let cooldownUntil = 0
export function bibleCooldownLeftMs() { return Math.max(0, cooldownUntil - Date.now()) }
function rateLimitError(seconds) {
  const e = new Error('bible_api_429')
  e.retryAfter = seconds
  return e
}
// Gleiche Anfragen, die gleichzeitig laufen, teilen sich einen Abruf
// (YouVersion begrenzt den App-Key – doppelte Calls verbrauchen das Kontingent).
export function fetchBiblePath(path, opts = {}) {
  const key = `${path}|${opts.asUser ? 1 : 0}`
  if (inflight.has(key)) return inflight.get(key)
  // Nur persönliche Abrufe (Highlights) lokal stoppen; Passagen fragt der Server aus seinem Cache/Breaker (kostet YouVersion nichts)
  if (opts.asUser && cooldownUntil > Date.now()) return Promise.reject(rateLimitError(Math.ceil((cooldownUntil - Date.now()) / 1000)))
  const p = fetchBiblePathOnce(path, opts).finally(() => inflight.delete(key))
  inflight.set(key, p)
  return p
}

async function fetchBiblePathOnce(path, { asUser = false } = {}) {
  const separator = path.includes('?') ? '&' : '?'
  const qs = asUser ? `${separator}asUser=1` : ''
  const url = `${FUNCTIONS_BASE}/bible-api${path}${qs}`
  // Automatisch wiederholen: nach längerer Offenheit/Hintergrund kann das
  // Token abgelaufen sein (401 → Session erneuern), die Function kalt starten
  // (5xx/Timeout) oder das Netz kurz weg sein.
  const delays = [0, 800, 2000]
  let lastErr = new Error('bible_api_failed')
  for (let i = 0; i < delays.length; i++) {
    if (delays[i]) await new Promise(r => setTimeout(r, delays[i]))
    try {
      let { data: { session } } = await supabase.auth.getSession()
      // Token fehlt oder läuft in <60 s ab → vorab erneuern
      if (session?.expires_at && session.expires_at * 1000 - Date.now() < 60000) {
        const { data } = await supabase.auth.refreshSession()
        if (data?.session) session = data.session
      }
      if (!session?.access_token) throw new Error('not_authenticated')
      const ctrl = new AbortController()
      const timer = setTimeout(() => ctrl.abort(), 15000)
      let res
      try {
        res = await fetch(url, { headers: { Authorization: `Bearer ${session.access_token}` }, signal: ctrl.signal })
      } finally { clearTimeout(timer) }
      if (res.status === 401) {
        await supabase.auth.refreshSession()
        lastErr = new Error('bible_api_401')
        continue
      }
      if (res.status === 429) {
        // Retry-After ist per CORS lesbar (Access-Control-Expose-Headers); sonst 5 Min.
        const secs = Math.max(30, Number(res.headers.get('Retry-After')) || 300)
        cooldownUntil = Date.now() + secs * 1000
        throw rateLimitError(secs)
      }
      if (res.status >= 500) { lastErr = new Error(`bible_api_${res.status}`); continue }
      if (!res.ok) throw new Error(`bible_api_${res.status}`)
      return await res.json()
    } catch (e) {
      lastErr = e
      if (e.message === 'not_authenticated' || /^bible_api_4/.test(e.message)) break
      if (e instanceof SyntaxError) break // leere/ungültige Antwort: nicht wiederholen
    }
  }
  throw lastErr
}
