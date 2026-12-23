// Merkt sich einen Zielpfad über Login/Registrierung hinweg (z. B. geteilter Event-Link).
// sessionStorage reicht für Login im selben Tab; localStorage (mit Ablauf) überbrückt die
// E-Mail-Bestätigung, bei der die App oft in einem neuen Tab öffnet.
const KEY = 'oikos_return_to'
const LS_KEY = 'oikos_return_to_ls'
const TTL = 24 * 3600 * 1000

export function rememberReturnTo(path) {
  try { sessionStorage.setItem(KEY, path) } catch { /* ignore */ }
  try { localStorage.setItem(LS_KEY, JSON.stringify({ path, t: Date.now() })) } catch { /* ignore */ }
}

export function takeReturnTo() {
  let v = null
  try { v = sessionStorage.getItem(KEY); sessionStorage.removeItem(KEY) } catch { /* ignore */ }
  try {
    const raw = localStorage.getItem(LS_KEY)
    localStorage.removeItem(LS_KEY)
    if (!v && raw) {
      const o = JSON.parse(raw)
      if (o?.path && Date.now() - o.t < TTL) v = o.path
    }
  } catch { /* ignore */ }
  // Nur Pfade dieser App („//host“ und „/\\host“ wären fremde Adressen)
  return v && /^\/(?![/\\])[^\s\\]*$/.test(v) ? v : '/'
}
