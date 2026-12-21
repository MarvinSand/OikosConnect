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
// Ablauf des Passagen-Caches (7 Tage). Lizenz: Bedingungen von YouVersion zum Zwischenspeichern prüfen.
const CACHE_TTL_MS = 7 * 24 * 3600 * 1000
const TOKEN_URL = 'https://api.youversion.com/auth/token'

async function getFreshUserAccessToken(userId: string): Promise<string | null> {
  const db = serviceClient()
  const { data: row } = await db
    .from('user_youversion_tokens')
    .select('access_token, refresh_token, expires_at')
    .eq('user_id', userId)
    .maybeSingle()
  if (!row) return null

  if (new Date(row.expires_at).getTime() > Date.now() + 30_000) {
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

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders })

  const url = new URL(req.url)
  const isPublicBibleList = req.method === 'GET' && /^\/(functions\/v1\/)?bible-api\/v1\/bibles\/?$/.test(url.pathname)

  const userId = isPublicBibleList ? 'debug' : await getUserId(req)
  if (!userId) return json({ error: 'unauthorized' }, 401)

  // Der Funktionsname selbst ist Teil des Pfads (/functions/v1/bible-api/...)
  const path = url.pathname.replace(/^\/(functions\/v1\/)?bible-api/, '') || '/'
  const asUser = url.searchParams.get('asUser') === '1'
  url.searchParams.delete('asUser')

  const upstream = new URL(UPSTREAM_BASE + path)
  upstream.search = url.searchParams.toString()

  const headers: Record<string, string> = { 'X-YVP-App-Key': APP_KEY, Accept: 'application/json' }

  if (asUser) {
    const accessToken = await getFreshUserAccessToken(userId)
    if (!accessToken) return json({ error: 'not_connected_to_youversion' }, 409)
    headers.Authorization = `Bearer ${accessToken}`
  }

  // Server-Cache nur für reine Text-Passagen (kein asUser): schont das
  // YouVersion-Kontingent (429). Ablauf: CACHE_TTL_MS.
  const cacheable = !asUser && req.method === 'GET' && /^\/v1\/bibles\/[^/]+\/passages\/[^/]+$/.test(path)
  const cacheKey = path + '?' + upstream.search.slice(1)
  if (cacheable) {
    try {
      const { data: hit } = await serviceClient()
        .from('bible_passage_cache').select('body, fetched_at').eq('cache_key', cacheKey).maybeSingle()
      if (hit && Date.now() - new Date(hit.fetched_at).getTime() < CACHE_TTL_MS) {
        return withCors(new Response(hit.body, { status: 200, headers: { 'Content-Type': 'application/json', 'X-Cache': 'HIT' } }))
      }
    } catch (e) { console.error('cache read failed', e) }
  }

  // Circuit-Breaker: YouVersion antwortet bei 429 mit retry-after (300 s). Jeder
  // weitere Versuch währenddessen verlängert die Sperre -> gar nicht erst anfragen.
  try {
    const { data: blk } = await serviceClient()
      .from('bible_passage_cache').select('body').eq('cache_key', '__blocked__').maybeSingle()
    const until = blk ? Number(blk.body) : 0
    if (until > Date.now()) {
      const wait = Math.ceil((until - Date.now()) / 1000)
      return withCors(new Response('Rate limit exceeded (cached block)', { status: 429, headers: { 'Retry-After': String(wait) } }))
    }
  } catch (e) { console.error('breaker read failed', e) }

  const upstreamRes = await fetch(upstream.toString(), { headers })
  const body = await upstreamRes.text()

  if (cacheable && upstreamRes.ok) {
    try {
      await serviceClient().from('bible_passage_cache')
        .upsert({ cache_key: cacheKey, body, fetched_at: new Date().toISOString() })
    } catch (e) { console.error('cache write failed', e) }
  }

  if (upstreamRes.status === 429) {
    const ra = Number(upstreamRes.headers.get('retry-after')) || 300
    try {
      await serviceClient().from('bible_passage_cache')
        .upsert({ cache_key: '__blocked__', body: String(Date.now() + ra * 1000), fetched_at: new Date().toISOString() })
    } catch (e) { console.error('breaker write failed', e) }
  }

  if (!upstreamRes.ok) {
    const rl = [...upstreamRes.headers.entries()].filter(([k]) => /retry|limit|remaining|reset/i.test(k)).map(([k, v]) => `${k}=${v}`).join(' ')
    console.error(`upstream ${upstreamRes.status} for ${upstream.toString()}: ${body.slice(0, 500)} | ${rl}`)
  } else {
    console.log(`upstream ${upstreamRes.status} for ${upstream.toString()}: ${body.slice(0, 200)}`)
  }

  return withCors(new Response(body, {
    status: upstreamRes.status,
    headers: { 'Content-Type': upstreamRes.headers.get('Content-Type') || 'application/json' },
  }))
})
