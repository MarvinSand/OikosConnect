// Liefert die SPA (index.html) für /event/:id, /gemeinde/:id und /lernen/:id, ergänzt um Open-Graph-Tags,
// damit Links in Messengern eine schöne Vorschau zeigen (Crawler führen kein JavaScript aus).
// Nutzt dieselben öffentlichen RPCs wie die Vorschauseite – nur öffentliche Felder.
// Offizielle Kurse des Lernbereichs (Titel/Untertitel wie in src/lib/learn/courses.js)
const OFFICIAL = {
  fragen: ['Große Fragen', 'Gibt es Gott? Warum Leid? Wer ist Jesus? Ehrliche Antworten aus der Bibel.'],
  jesus: ['Jesus begegnen', 'Wie Gott wirklich ist – in Begegnungen mit Jesus. Mit der Einladung, ihm zu folgen.'],
  nachfolge: ['Mit Jesus leben', 'Jüngerschaft: beten, auf Gottes Wort bauen, vergeben, dem Heiligen Geist vertrauen.'],
  mission: ['Weitersagen', 'Wie Jesus Menschen erreicht hat – und wie du deinen Oikos mit dem Evangelium erreichst.'],
  gemeinde: ['Gemeinde leben', 'Wie Gemeinde nach dem Neuen Testament funktioniert und welchen Platz du darin hast.'],
}

const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

async function rpc(name, id) {
  if (!/^[0-9a-fA-F-]{36}$/.test(id || '')) throw new Error('bad id')
  const url = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL
  const key = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY
  if (!url || !key) throw new Error('no env')
  const r = await fetch(`${url}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_id: id }),
  })
  return r.json()
}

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
    let title, desc, image = '', path
    if (type === 'learn') {
      path = `lernen/${id}`
      if (OFFICIAL[id]) {
        ;[title, desc] = OFFICIAL[id]
        desc = `Kurs im Lernbereich · ${desc}`
      } else {
        const d = await rpc('get_public_learn_preview', id)
        if (!d || !d.title) throw new Error('not public')
        title = `${d.emoji || '📘'} ${d.title}`
        const n = Array.isArray(d.lessons) ? d.lessons.length : 0
        desc = [d.author_name && `Bibelstudium von ${d.author_name}`, `${n} Lektionen`, d.subtitle].filter(Boolean).join(' · ').slice(0, 200)
      }
    } else {
      const isEvent = type === 'event'
      path = `${isEvent ? 'event' : 'gemeinde'}/${id}`
      const d = await rpc(isEvent ? 'get_public_event_preview' : 'get_public_gemeinde_preview', id)
      if (!d || typeof d !== 'object' || !(d.title || d.name)) throw new Error('not public')
      title = isEvent ? d.title : d.name
      const when = isEvent && d.starts_at
        ? new Date(d.starts_at).toLocaleString('de-DE', { dateStyle: 'full', timeStyle: 'short', timeZone: 'Europe/Berlin' })
        : ''
      const where = isEvent ? d.location_name : d.address
      desc = [when, where, d.description].filter(Boolean).join(' · ').slice(0, 200) ||
        (isEvent ? 'Event auf Oikos Connect' : 'Gemeinde auf Oikos Connect')
      image = (isEvent && d.image_urls?.[0]) || d.avatar_url || ''
    }
    const tags = [
      ['og:type', 'website'], ['og:site_name', 'Oikos Connect'], ['og:title', title],
      ['og:description', desc], ['og:url', `${origin}/${path}`],
      ...(image ? [['og:image', image]] : []),
      ['twitter:card', image ? 'summary_large_image' : 'summary'], ['twitter:title', title], ['twitter:description', desc],
      ...(image ? [['twitter:image', image]] : []),
    ].map(([k, v]) => `<meta property="${k}" name="${k}" content="${esc(v)}">`).join('\n')
    html = html.replace(/<title>.*?<\/title>/s, `<title>${esc(title)} – Oikos Connect</title>`).replace('</head>', `${tags}\n</head>`)
  } catch { /* Fallback: unveränderte App */ }
  res.setHeader('Content-Type', 'text/html; charset=utf-8')
  res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600')
  res.status(200).send(html)
}
