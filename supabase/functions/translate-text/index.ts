// Übersetzt Nutzertexte (Posts, Gebete, Kommentare, Chats …) in die Sprache des Betrachters.
// Google Cloud Translation (v2, ~130 Sprachen). Gemeinsamer Cache in `translation_cache`:
// derselbe Text wird pro Zielsprache nur einmal bezahlt. Schlüssel nur hier.
// Secret: GOOGLE_TRANSLATE_API_KEY. Body: { text, target } → { translated, source, cached }
import { json, corsHeaders } from '../_shared/cors.ts'
import { getUserId, serviceClient } from '../_shared/authUser.ts'

const MAX_CHARS = 5000
const HOURLY_LIMIT_CHARS = 60000 // Missbrauchsschutz je Nutzer (nur Cache-Fehlgriffe zählen)
// App-Code → Google-Code
const TARGETS: Record<string, string> = {
  de: 'de', en: 'en', es: 'es', fr: 'fr', it: 'it', pt: 'pt', nl: 'nl', pl: 'pl', ru: 'ru', uk: 'uk',
  ro: 'ro', cs: 'cs', hu: 'hu', sv: 'sv', da: 'da', no: 'no', fi: 'fi', el: 'el', tr: 'tr', ar: 'ar',
  he: 'iw', fa: 'fa', hi: 'hi', id: 'id', ko: 'ko', ja: 'ja', zh: 'zh-CN', sw: 'sw', tl: 'tl',
}

async function sha256(s: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

function decodeEntities(s: string) {
  return s.replace(/&(#x?[0-9a-f]+|amp|lt|gt|quot|apos);/gi, (m, e) => {
    const l = e.toLowerCase()
    if (l === 'amp') return '&'
    if (l === 'lt') return '<'
    if (l === 'gt') return '>'
    if (l === 'quot') return '"'
    if (l === 'apos') return "'"
    const n = l.startsWith('#x') ? parseInt(l.slice(2), 16) : parseInt(l.slice(1), 10)
    return Number.isFinite(n) ? String.fromCodePoint(n) : m
  })
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)

  const key = Deno.env.get('GOOGLE_TRANSLATE_API_KEY')
  if (!key) return json({ error: 'not_configured' }, 500)
  const userId = await getUserId(req)
  if (!userId) return json({ error: 'unauthorized' }, 401)

  const body = await req.json().catch(() => ({}))
  const text = typeof body.text === 'string' ? body.text.trim() : ''
  const target = TARGETS[String(body.target || '').toLowerCase()]
  if (!text || !target) return json({ error: 'bad_request' }, 400)
  if (text.length > MAX_CHARS) return json({ error: 'too_long' }, 413)

  const db = serviceClient()
  const hash = await sha256(`${target}\u0000${text}`)

  const { data: hit } = await db.from('translation_cache').select('translated, source_lang, hits').eq('hash', hash).maybeSingle()
  if (hit) {
    db.from('translation_cache').update({ hits: (hit.hits || 0) + 1 }).eq('hash', hash).then(() => {})
    return json({ translated: hit.translated, source: hit.source_lang, cached: true })
  }

  // Limit je Nutzer und Stunde
  const since = new Date(Date.now() - 3600_000).toISOString()
  const { data: usage } = await db.from('translation_usage').select('chars').eq('user_id', userId).gte('created_at', since)
  const used = (usage || []).reduce((n: number, r: { chars: number }) => n + (r.chars || 0), 0)
  if (used + text.length > HOURLY_LIMIT_CHARS) return json({ error: 'rate_limited' }, 429)

  const res = await fetch(`https://translation.googleapis.com/language/translate/v2?key=${encodeURIComponent(key)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ q: text, target, format: 'text' }),
  })
  if (!res.ok) return json({ error: 'provider_error', status: res.status }, 502)
  const j = await res.json().catch(() => null)
  const tr = j?.data?.translations?.[0]
  if (!tr?.translatedText) return json({ error: 'provider_error' }, 502)

  const translated = decodeEntities(String(tr.translatedText))
  const source = tr.detectedSourceLanguage || null
  await Promise.all([
    db.from('translation_cache').upsert({ hash, target, source_lang: source, translated, chars: text.length }),
    db.from('translation_usage').insert({ user_id: userId, chars: text.length }),
  ])
  return json({ translated, source, cached: false })
})
