// Generischer Proxy zur YouVersion Platform API (api.youversion.com).
//
// Zweck: Der YOUVERSION_APP_KEY darf nie im Frontend-Bundle landen (jede
// VITE_-Variable ist im ausgelieferten JS für alle sichtbar). Diese Function
// hängt den Key serverseitig an und reicht die Anfrage 1:1 durch, damit das
// Frontend gegen die reale YouVersion-API-Struktur entwickeln kann, ohne dass
// wir jeden Endpoint einzeln nachbauen müssen.
//
// Aufruf vom Frontend: GET /bible-api/<beliebiger-youversion-pfad>?query
//   z.B. /bible-api/v1/bibles/de-elb/books/JHN/chapters/3/verses
// -> wird zu https://api.youversion.com/v1/bibles/de-elb/books/JHN/chapters/3/verses
// mit Header X-YVP-App-Key.
//
// Verifiziert (per Debug-Logging gegen echte Responses, da developers.
// youversion.com per Egress-Proxy nicht direkt abrufbar war):
//   - GET /v1/bibles?language_ranges[]=* liefert ALLE Übersetzungen
//     (paginiert über next_page_token/page_token, total_size im Response).
//   - GET /v1/highlights?bible_id=&passage_id=<BUCH>.<KAPITEL> liefert die
//     Highlights des verbundenen Nutzers FÜR DIESES KAPITEL (asUser=1) -
//     es gibt keine "alle Highlights"-Liste ohne Passage-Filter.
//   - /v1/notes und /v1/bookmarks existieren nicht (404) - Notizen/Lesezeichen
//     aus der YouVersion-App lassen sich über diese API nicht synchronisieren,
//     nur Highlights.
//
// Optional: Ist der aufrufende Oikos-User per "Login mit YouVersion"
// verbunden UND wird ?asUser=1 übergeben, wird zusätzlich (bzw. statt App-Key)
// der gespeicherte User-Access-Token mitgeschickt – nötig für persönliche
// Endpoints wie Highlights/Notizen/Lesezeichen. Der Token verlässt die
// Function dabei nie in Richtung Frontend.

import { corsHeaders, json, withCors } from '../_shared/cors.ts'
import { getUserId, serviceClient } from '../_shared/authUser.ts'

const APP_KEY = Deno.env.get('YOUVERSION_APP_KEY')!
const UPSTREAM_BASE = 'https://api.youversion.com'
// Passagen-Cache richtet sich nach dem Cache-Control-Header von YouVersion (max-age, public). Ohne max-age
// oder mit private/no-store/no-cache wird nicht wiederverwendet (nur kurz zum Bündeln gleichzeitiger Abrufe
// und als Notnagel bei 429, siehe MAX_STALE_MS). Docs: developers.youversion.com/guides/caching
const COALESCE_MS = 15_000
const MAX_STALE_MS = 24 * 3600 * 1000
const TOKEN_URL = 'https://api.youversion.com/auth/token'

async function getFreshUserAccessToken(userId: string, force = false): Promise<string | null> {
  const db = serviceClient()
  const { data: row } = await db
    .from('user_youversion_tokens')
    .select('access_token, refresh_token, expires_at')
    .eq('user_id', userId)
    .maybeSingle()
  if (!row) return null

  if (!force && new Date(row.expires_at).getTime() > Date.now() + 30_000) {
    return row.access_token
  }
  if (!row.refresh_token) return row.access_token

  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'X-YVP-App-Key': APP_KEY },
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: row.refresh_token,
      client_id: APP_KEY,
    }),
  })
  if (!res.ok) return row.access_token

  const data = await res.json()
  const expiresAt = new Date(Date.now() + (data.expires_in ?? 3600) * 1000).toISOString()
  await db.from('user_youversion_tokens').update({
    access_token: data.access_token,
    refresh_token: data.refresh_token ?? row.refresh_token,
    expires_at: expiresAt,
    updated_at: new Date().toISOString(),
  }).eq('user_id', userId)

  return data.access_token
}

// ─── Schutz des YouVersion-Kontingents ───
// YouVersion begrenzt den App-Key (429, retry-after 300 s). Jede weitere Anfrage
// während der Sperre verlängert sie. Deshalb: (1) Cache zuerst (auch abgelaufene
// Einträge, wenn YouVersion gerade bremst), (2) Circuit-Breaker mit wachsender
// Wartezeit und nur einer Probe-Anfrage, (3) pro Kapitel nur ein Abruf, auch wenn
// viele Teilnehmer einer Bibelstudie gleichzeitig dasselbe Kapitel öffnen,
// (4) Highlight-Sync (persönliches Konto) wird bei 401/403 nicht ständig wiederholt.
const BREAKER_KEY = '__blocked__'
const BREAKER_STEPS_S = [300, 600, 1200, 1800] // 5, 10, 20, 30 Min bei wiederholter Sperre
const PROBE_LOCK_MS = 20_000
const LOCK_MS = 15_000
const HL_CACHE_MS = 2 * 60_000 // Highlights je Nutzer + Kapitel
const HL_DENY_MS = 60 * 60_000 // Highlights-Sync bei 401/403 pausieren

type UpRes = { status: number; body: string; ct: string; ra: number; rl: string; cc: string }

// Lebensdauer laut Cache-Control in ms: >0 = wiederverwendbar, 0 = nicht wiederverwenden, -1 = gar nicht speichern
function cacheTtlMs(cc: string): number {
  const c = cc.toLowerCase()
  if (/\bprivate\b|\bno-store\b/.test(c)) return -1
  if (/\bno-cache\b/.test(c)) return 0
  const m = c.match(/(?:^|[ ,])s-maxage=(\d+)/) || c.match(/(?:^|[ ,])max-age=(\d+)/)
  return m ? Number(m[1]) * 1000 : 0
}
const inflightUpstream = new Map<string, Promise<UpRes>>()

type Breaker = { until: number; streak: number }
async function readBreaker(): Promise<Breaker> {
  try {
    const { data } = await serviceClient().from('bible_passage_cache').select('body').eq('cache_key', BREAKER_KEY).maybeSingle()
    if (!data) return { until: 0, streak: 0 }
    try {
      const j = JSON.parse(data.body)
      if (j && typeof j === 'object') return { until: Number(j.until) || 0, streak: Number(j.streak) || 0 }
    } catch { /* altes Format: nur Zahl */ }
    return { until: Number(data.body) || 0, streak: 1 }
  } catch (e) { console.error('breaker read failed', e); return { until: 0, streak: 0 } }
}
async function writeBreaker(b: Breaker) {
  try {
    await serviceClient().from('bible_passage_cache')
      .upsert({ cache_key: BREAKER_KEY, body: JSON.stringify(b), fetched_at: new Date().toISOString() })
  } catch (e) { console.error('breaker write failed', e) }
}

// fresh: laut Cache-Control noch gültig. allowStale: nur als Notnagel (z. B. YouVersion-Sperre), höchstens MAX_STALE_MS alt.
// recentMs: Ergebnis eines gerade eben beendeten Abrufs (Bündeln gleichzeitiger Anfragen).
async function readCache(key: string, allowStale: boolean, recentMs = 0): Promise<string | null> {
  try {
    const { data: hit } = await serviceClient().from('bible_passage_cache').select('body, fetched_at, expires_at').eq('cache_key', key).maybeSingle()
    if (!hit) return null
    const age = Date.now() - new Date(hit.fetched_at).getTime()
    if (hit.expires_at && Date.now() < new Date(hit.expires_at).getTime()) return hit.body
    if (recentMs && age < recentMs) return hit.body
    return allowStale && age < MAX_STALE_MS ? hit.body : null
  } catch (e) { console.error('cache read failed', e); return null }
}
async function writeCache(key: string, body: string, ttlMs = 0) {
  try {
    if (ttlMs < 0) return
    await serviceClient().from('bible_passage_cache')
      .upsert({ cache_key: key, body, fetched_at: new Date().toISOString(), expires_at: new Date(Date.now() + ttlMs).toISOString() })
  } catch (e) { console.error('cache write failed', e) }
}

function cachedResponse(body: string, tag: string) {
  return withCors(new Response(body, { status: 200, headers: { 'Content-Type': 'application/json', 'X-Cache': tag } }))
}

// Nutzer-Highlights: Pause nach 401/403 (Token ungültig / keine Berechtigung)
async function highlightsDenied(userId: string): Promise<boolean> {
  const v = await readCache(`__hl_deny__:${userId}`, true)
  return !!v && Number(v) > Date.now()
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders })

  const url = new URL(req.url)
  const isPublicBibleList = req.method === 'GET' && /^\/(functions\/v1\/)?bible-api\/v1\/bibles\/?$/.test(url.pathname)

  const userId = isPublicBibleList ? 'debug' : await getUserId(req)
  if (!userId) return json({ error: 'unauthorized' }, 401)

  // Der Funktionsname selbst ist Teil des Pfads (/functions/v1/bible-api/...)
  const path = url.pathname.replace(/^\/(functions\/v1\/)?bible-api/, '') || '/'
  // Nur die Bibel-Endpunkte weiterreichen: Der App-Key (und ggf. das Nutzer-Token) darf nie an einen anderen Host gehen
  if (!/^\/v1\/[\w./%~-]+$/.test(path) || path.includes('..') || /%2e|%2f|%5c/i.test(path)) return json({ error: 'invalid_path' }, 400)
  const asUser = url.searchParams.get('asUser') === '1'
  url.searchParams.delete('asUser')

  const upstream = new URL(UPSTREAM_BASE + path)
  upstream.search = url.searchParams.toString()
  if (upstream.origin !== UPSTREAM_BASE) return json({ error: 'invalid_path' }, 400)
  const query = upstream.search.slice(1)

  const headers: Record<string, string> = { 'X-YVP-App-Key': APP_KEY, Accept: 'application/json' }

  const isGet = req.method === 'GET'
  // Server-Cache nur für reine Text-Passagen (kein asUser). Ablauf laut Cache-Control (cacheTtlMs).
  const cacheable = !asUser && isGet && /^\/v1\/bibles\/[^/]+\/passages\/[^/]+$/.test(path)
  const cacheKey = path + '?' + query
  const isHighlights = asUser && isGet && path === '/v1/highlights'
  const hlKey = `hl:${userId}:${query}`

  if (cacheable) {
    const hit = await readCache(cacheKey, false)
    if (hit) return cachedResponse(hit, 'HIT')
  }
  if (isHighlights) {
    // Pause nach 401/403 → gar nicht erst bei YouVersion anfragen (leere Antwort, Client bleibt ruhig)
    if (await highlightsDenied(userId)) return json({ data: [], skipped: 'denied' }, 200)
    try {
      const { data: h } = await serviceClient().from('bible_passage_cache').select('body, fetched_at').eq('cache_key', hlKey).maybeSingle()
      if (h && Date.now() - new Date(h.fetched_at).getTime() < HL_CACHE_MS) return cachedResponse(h.body, 'HIT')
    } catch { /* ignorieren */ }
  }

  // Circuit-Breaker: während der Sperre nichts an YouVersion senden. Nach Ablauf darf nur
  // eine Anfrage als Probe durch (alle anderen warten weiter), sonst verlängert ein Schwall
  // direkt nach Ablauf die Sperre sofort wieder.
  const blk = await readBreaker()
  if (blk.until > Date.now()) {
    if (cacheable) {
      const stale = await readCache(cacheKey, true)
      if (stale) return cachedResponse(stale, 'STALE')
    }
    const wait = Math.ceil((blk.until - Date.now()) / 1000)
    return withCors(new Response('Rate limit exceeded (cached block)', { status: 429, headers: { 'Retry-After': String(wait) } }))
  }
  if (blk.streak > 0) await writeBreaker({ until: Date.now() + PROBE_LOCK_MS, streak: blk.streak }) // Probe läuft

  // Mehrere Teilnehmer öffnen gleichzeitig dasselbe Kapitel: nur einer fragt YouVersion,
  // die anderen warten kurz und lesen aus dem Cache.
  const lockKey = '__lock__:' + cacheKey
  let lockOwned = false
  if (cacheable) {
    let gotLock = false
    try {
      const db = serviceClient()
      const ins = await db.from('bible_passage_cache').insert({ cache_key: lockKey, body: '1', fetched_at: new Date().toISOString() })
      if (!ins.error) gotLock = true
      else {
        const { data: l } = await db.from('bible_passage_cache').select('fetched_at').eq('cache_key', lockKey).maybeSingle()
        if (!l || Date.now() - new Date(l.fetched_at).getTime() > LOCK_MS) {
          await db.from('bible_passage_cache').upsert({ cache_key: lockKey, body: '1', fetched_at: new Date().toISOString() })
          gotLock = true
        }
      }
    } catch (e) { console.error('lock failed', e); gotLock = true }
    if (gotLock) { lockOwned = true } else {
      for (let i = 0; i < 8; i++) {
        await new Promise(r => setTimeout(r, 700))
        const hit = await readCache(cacheKey, false, COALESCE_MS)
        if (hit) return cachedResponse(hit, 'WAIT')
      }
    }
  }

  try {
    if (asUser) {
      const accessToken = await getFreshUserAccessToken(userId)
      if (!accessToken) return json({ error: 'not_connected_to_youversion' }, 409)
      headers.Authorization = `Bearer ${accessToken}`
    }

    const call = (hdrs: Record<string, string>): Promise<UpRes> => fetch(upstream.toString(), { headers: hdrs }).then(async r => ({
      status: r.status, body: await r.text(), ct: r.headers.get('Content-Type') || 'application/json',
      ra: Number(r.headers.get('retry-after')) || 0,
      cc: r.headers.get('cache-control') || '',
      rl: [...r.headers.entries()].filter(([k]) => /retry|limit|remaining|reset/i.test(k)).map(([k, v]) => `${k}=${v}`).join(' '),
    }))

    let res: UpRes
    if (cacheable) {
      let p = inflightUpstream.get(cacheKey)
      if (!p) { p = call(headers).finally(() => inflightUpstream.delete(cacheKey)); inflightUpstream.set(cacheKey, p) }
      res = await p
    } else {
      res = await call(headers)
    }

    // Nutzer-Token abgelehnt: einmal erneuern und wiederholen
    if (isHighlights && res.status === 401) {
      const fresh = await getFreshUserAccessToken(userId, true)
      if (fresh) res = await call({ ...headers, Authorization: `Bearer ${fresh}` })
    }

    if (res.status === 429) {
      const streak = Math.min((blk.streak || 0) + 1, BREAKER_STEPS_S.length)
      const secs = Math.max(res.ra || 0, BREAKER_STEPS_S[streak - 1])
      await writeBreaker({ until: Date.now() + secs * 1000, streak })
      if (cacheable) {
        const stale = await readCache(cacheKey, true)
        if (stale) return cachedResponse(stale, 'STALE')
      }
    } else if (blk.streak > 0) {
      await writeBreaker({ until: 0, streak: 0 }) // wieder frei
    }

    if (res.status === 204 || (res.ok && !res.body.trim())) return json({ data: [] }, 200) // leere Antwort (z. B. keine Highlights)
    if (res.ok) {
      if (cacheable) await writeCache(cacheKey, res.body, cacheTtlMs(res.cc))
      if (isHighlights) await writeCache(hlKey, res.body, HL_CACHE_MS)
      console.log(`upstream ${res.status} for ${upstream.toString()} cc=[${res.cc}]: ${res.body.slice(0, 80)}`)
    } else {
      console.error(`upstream ${res.status} for ${upstream.toString()}: ${res.body.slice(0, 300)} | ${res.rl}`)
      if (isHighlights && (res.status === 401 || res.status === 403)) {
        await writeCache(`__hl_deny__:${userId}`, String(Date.now() + HL_DENY_MS), HL_DENY_MS)
        return json({ data: [], skipped: res.status === 401 ? 'token' : 'permission' }, 200)
      }
    }
    return withCors(new Response(res.body, {
      status: res.status,
      headers: { 'Content-Type': res.ct, ...(res.status === 429 ? { 'Retry-After': String(res.ra || 300) } : {}) },
    }))
  } finally {
    if (lockOwned) { try { await serviceClient().from('bible_passage_cache').delete().eq('cache_key', lockKey) } catch { /* ignorieren */ } }
  }
})
