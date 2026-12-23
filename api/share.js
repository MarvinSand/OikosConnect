// Liefert die SPA (index.html) für /event/:id und /gemeinde/:id, ergänzt um Open-Graph-Tags,
// damit Links in Messengern eine schöne Vorschau zeigen (Crawler führen kein JavaScript aus).
// Nutzt dieselben öffentlichen RPCs wie die Vorschauseite – nur öffentliche Felder.
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

export default async function handler(req, res) {
  const { type, id } = req.query
  const host = req.headers['x-forwarded-host'] || req.headers.host
  const origin = `https://${host}`
  let html = ''
  try {
    html = await (await fetch(`${origin}/index.html`)).text()
  } catch {
    res.status(502).send('Service unavailable')
    return
  }
  try {
    const isEvent = type === 'event'
    if (!/^[0-9a-fA-F-]{36}$/.test(id || '')) throw new Error('bad id')
    const url = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL
    const key = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY
    if (!url || !key) throw new Error('no env')
    const r = await fetch(`${url}/rest/v1/rpc/${isEvent ? 'get_public_event_preview' : 'get_public_gemeinde_preview'}`, {
      method: 'POST',
      headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_id: id }),
    })
    const d = await r.json()
    if (!d || typeof d !== 'object' || !(d.title || d.name)) throw new Error('not public')
    const title = isEvent ? d.title : d.name
    const when = isEvent && d.starts_at
      ? new Date(d.starts_at).toLocaleString('de-DE', { dateStyle: 'full', timeStyle: 'short', timeZone: 'Europe/Berlin' })
      : ''
    const where = isEvent ? d.location_name : d.address
    const desc = [when, where, d.description].filter(Boolean).join(' · ').slice(0, 200) ||
      (isEvent ? 'Event auf Oikos Connect' : 'Gemeinde auf Oikos Connect')
    const image = (isEvent && d.image_urls?.[0]) || d.avatar_url || ''
    const tags = [
      ['og:type', 'website'], ['og:site_name', 'Oikos Connect'], ['og:title', title],
      ['og:description', desc], ['og:url', `${origin}/${isEvent ? 'event' : 'gemeinde'}/${id}`],
      ...(image ? [['og:image', image]] : []),
      ['twitter:card', image ? 'summary_large_image' : 'summary'], ['twitter:title', title], ['twitter:description', desc],
      ...(image ? [['twitter:image', image]] : []),
    ].map(([k, v]) => `<meta property="${k}" name="${k}" content="${esc(v)}">`).join('\n')
    html = html
      // Ersetzungs-Funktionen statt Strings: sonst würden $&, $` und $' aus Nutzertexten als Muster ausgewertet
      .replace(/<title>.*?<\/title>/s, () => `<title>${esc(title)} – Oikos Connect</title>`)
      .replace('</head>', () => `${tags}\n</head>`)
  } catch { /* Fallback: unveränderte App */ }
  res.setHeader('Content-Type', 'text/html; charset=utf-8')
  res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600')
  res.status(200).send(html)
}
