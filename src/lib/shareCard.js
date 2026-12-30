import { FONTS, FORMATS, SCENES, glow, grain, layer, loadImage } from './verseCard'

// Bilder zum Teilen außerhalb der App (Story, Beitrag): Vorlage + Hintergrund + Text, auf dem Gerät
// gezeichnet. Maße gelten für 1080 px Breite; `k` verkleinert alles (Vorschau).
//
// content: { kind, emoji, label, ask, title?, text?, reference?, version?, meta?, author?, cta }
//   title = große Zeile, text = Fließtext darunter; ohne title ist text die große Zeile
//   ask   = Kopfzeile der Sticker-Vorlage („Betest du mit?“) · meta = Fußzeile (Datum, Ort)
// design:  { layout, format, font, scale, align, color, dx, dy, line, showText, showAuthor }

// ─── Farbflächen als zusätzliche Hintergründe ────────────────
const wash = (stops, blobs = []) => (c, w, h) => {
  const g = c.createLinearGradient(0, 0, w * 0.6, h)
  stops.forEach((col, i) => g.addColorStop(i / (stops.length - 1), col))
  c.fillStyle = g; c.fillRect(0, 0, w, h)
  blobs.forEach(([x, y, r, col]) => glow(c, x * w, y * h, r * Math.max(w, h * 0.7), [[0, `rgba(${col},.7)`], [0.5, `rgba(${col},.28)`], [1, `rgba(${col},0)`]], 'source-over'))
  grain(c, w, h, 0.06)
}
const WHITE = { ink: '#FFFFFF', soft: 'rgba(255,255,255,.88)', y: 0.45 }
export const WASHES = [
  { id: 'w-sky', label: 'Himmelblau', draw: wash(['#6FD3FF', '#2F8CF0', '#1B49C4'], [[0.1, 0.05, 0.6, '190,240,255'], [0.95, 0.85, 0.6, '70,40,190']]), ...WHITE },
  { id: 'w-sunset', label: 'Abendrot', draw: wash(['#FF9A5A', '#E4497B', '#6A2BD0'], [[0.95, 0.12, 0.55, '255,205,120'], [0.05, 0.75, 0.5, '255,90,120']]), ...WHITE },
  { id: 'w-forest', label: 'Wald', draw: wash(['#2FA37C', '#12685A', '#0A3B40'], [[0.9, 0.08, 0.6, '150,235,170'], [0, 0.9, 0.5, '20,90,120']]), ...WHITE },
  { id: 'w-gold', label: 'Gold', draw: wash(['#FFF0C9', '#FBCB72', '#F09A3E'], [[0.1, 0.1, 0.6, '255,250,225'], [0.95, 0.9, 0.5, '240,120,70']]), ink: '#41260A', soft: 'rgba(65,38,10,.8)', y: 0.45, light: true },
  { id: 'w-violet', label: 'Violett', draw: wash(['#8B7BFF', '#5A3FD6', '#231457'], [[0.9, 0.1, 0.6, '255,170,230'], [0.05, 0.6, 0.5, '90,150,255']]), ...WHITE },
]
export const BACKGROUNDS = [...SCENES, ...WASHES]
const LIGHT_FOOT = new Set(['paper', 'bloom', 'w-gold']) // unten hell: Absender dunkel

export const LAYOUTS = [
  { id: 'text', label: 'Pur', colors: 'text' },
  { id: 'card', label: 'App-Karte', colors: 'card' },
  { id: 'glass', label: 'Glas', colors: 'text' },
  { id: 'sticker', label: 'Sticker', colors: 'bold' },
  { id: 'note', label: 'Notiz', colors: 'card' },
  { id: 'poster', label: 'Plakat', colors: 'text' },
]
export const COLORS = {
  text: ['#FFFFFF', '#14171F', '#FFD98A', '#9ADFFF', '#FFC2D2', '#BDF0CF'],
  card: ['#FFFFFF', '#14171F', '#FFF1CF', '#D3EEFD', '#FFE0E7', '#DBF3E4'],
  bold: ['#2E9BF0', '#F0577F', '#7B5CF0', '#EFA02E', '#2A9C68', '#14171F'],
}
const isDark = hex => { const n = parseInt(hex.slice(1), 16); return ((n >> 16) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000 < 140 }
const alpha = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})` }

// ─── Text setzen ─────────────────────────────────────────────
const UI = (weight, s) => `${weight} ${s}px Inter, sans-serif`
const spacing = (c, px) => { if ('letterSpacing' in c) c.letterSpacing = `${px}px` }
function wrap(c, text, width) {
  const lines = []
  for (const part of text.replace(/ ([–—]) /g, '\u00a0$1 ').split('\n')) { // Gedankenstrich nie am Zeilenanfang
    let line = ''
    for (let word of part.split(/[ \t]+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word
      if (c.measureText(next).width <= width) { line = next; continue }
      if (line) lines.push(line)
      while (c.measureText(word).width > width && word.length > 1) { // überlanges Wort trennen
        let n = word.length - 1
        while (n > 1 && c.measureText(`${word.slice(0, n)}-`).width > width) n--
        lines.push(`${word.slice(0, n)}-`); word = word.slice(n)
      }
      line = word
    }
    if (line || lines.length) lines.push(line)
  }
  while (lines.length && !lines[lines.length - 1]) lines.pop()
  return lines
}
// Zeilen möglichst gleich lang (wie text-wrap: balance)
function balanced(c, text, width) {
  const count = wrap(c, text, width).length
  let lo = width * 0.5; let hi = width
  for (let i = 0; i < 8; i++) { const m = (lo + hi) / 2; if (wrap(c, text, m).length <= count) hi = m; else lo = m }
  return wrap(c, text, hi)
}
function setFont(c, p) { c.font = p.css; spacing(c, p.track || 0) }

// Bausteine untereinander: { text, css, size, line, track, color, gap } → { h, draw(x, top, align) }
function stack(c, parts, width, shadow) {
  let h = 0
  const rows = parts.map((p, i) => { const y = h + (i ? p.gap : 0); h = y + p.lines.length * p.size * p.line; return { ...p, y } })
  return {
    h,
    draw(x, top, align) {
      c.textAlign = align; c.textBaseline = 'alphabetic'
      const px = align === 'center' ? x + width / 2 : x
      rows.forEach(p => {
        setFont(c, p); c.fillStyle = p.color
        if (shadow) shadow(p.size)
        p.lines.forEach((l, i) => c.fillText(l, px, top + p.y + p.size * p.line * i + p.size * 0.86 + (p.size * p.line - p.size) / 2))
      })
      clearShadow(c); spacing(c, 0)
    },
  }
}
const clearShadow = c => { c.shadowColor = 'transparent'; c.shadowBlur = 0; c.shadowOffsetY = 0 }

// Große Zeile + Fließtext so groß wie möglich in width × height
function copy(c, { main, sub, foot = [] }, { font, scale, width, height, ink, soft, center, upper, boost = 1 }) {
  const len = main.length
  const top = (len < 24 ? 112 : len < 60 ? 98 : len < 120 ? 82 : len < 220 ? 66 : 56) * font.max * boost * scale
  const subTop = Math.min(50, top * 0.58) * (font === FONTS.hand ? 1.25 : 1) * (scale > 1 ? scale : 1)
  const subFont = font === FONTS.bold ? s => UI(500, s) : font === FONTS.italic ? FONTS.classic.css : font.css
  const text = upper ? main.toLocaleUpperCase('de') : main
  let out; let s = 1
  for (; ; s -= 0.04) {
    const size = Math.max(30, Math.round(top * s)); const subSize = Math.max(27, Math.round(Math.min(subTop * Math.max(s, 0.62), size * 0.84)))
    const head = { css: font.css(size), size, line: upper ? 1.08 : font.line * (sub ? 0.94 : 1), track: size * font.track, color: ink }
    setFont(c, head)
    head.lines = center ? balanced(c, text, width) : wrap(c, text, width)
    out = [head]
    if (sub) {
      const body = { css: subFont(subSize), size: subSize, line: font === FONTS.hand ? 1.16 : 1.42, track: 0, color: soft, gap: Math.max(20, size * 0.3) }
      setFont(c, body); body.lines = center ? balanced(c, sub, width) : wrap(c, sub, width)
      out.push(body)
    }
    foot.forEach(f => { setFont(c, f); out.push({ ...f, lines: wrap(c, f.text, width) }) })
    const total = out.reduce((a, p, i) => a + (i ? p.gap : 0) + p.lines.length * p.size * p.line, 0)
    if (total <= height) break
    if (size === 30 || s < 0.3) { // passt nicht: hinten kürzen
      const cut = out[1] && sub ? out[1] : out[0]
      const keep = Math.max(1, cut.lines.length - Math.ceil((total - height) / (cut.size * cut.line)))
      if (keep < cut.lines.length) { cut.lines = cut.lines.slice(0, keep); cut.lines[keep - 1] = `${cut.lines[keep - 1].replace(/[\s.,;:!?-]+$/, '')} …`; out.cut = true }
      break
    }
  }
  return out
}

// ─── Formen ──────────────────────────────────────────────────
function box(c, x, y, w, h, r) {
  const q = Array.isArray(r) ? r : [r, r, r, r]
  c.beginPath(); c.moveTo(x + q[0], y); c.arcTo(x + w, y, x + w, y + h, q[1]); c.arcTo(x + w, y + h, x, y + h, q[2]); c.arcTo(x, y + h, x, y, q[3]); c.arcTo(x, y, x + w, y, q[0]); c.closePath()
}
function pill(c, text, x, y, { bg, color, center, size = 31 }) { // y = Oberkante
  c.font = UI(700, size); spacing(c, 0.2)
  const w = c.measureText(text).width + size * 1.7; const h = size * 2.05; const left = center ? x - w / 2 : x
  box(c, left, y, w, h, h / 2); c.fillStyle = bg; c.fill()
  c.fillStyle = color; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, left + w / 2, y + h / 2 + size * 0.04)
  c.textBaseline = 'alphabetic'; spacing(c, 0)
}
const PILL = 31 * 2.05
function clipImage(c, img, x, y, s, r) {
  c.save(); box(c, x, y, s, s, r); c.clip()
  const f = Math.max(s / img.width, s / img.height); c.imageSmoothingQuality = 'high'
  c.drawImage(img, x + (s - img.width * f) / 2, y + (s - img.height * f) / 2, img.width * f, img.height * f); c.restore()
}
const ICON = '/apple-touch-icon.png'

// Absender unten: Logo, Name, Aufruf (und QR-Code)
function brand(c, w, y, { icon, cta, dark, left, qr }) {
  const color = dark ? '#fff' : '#2A2018'; const s = qr ? 168 : 72; const gap = qr ? 28 : 20
  c.font = UI(700, 35); const w1 = c.measureText('Oikos Connect').width
  c.font = UI(500, 28); const w2 = c.measureText(cta).width
  const x = left ?? (w - s - gap - Math.max(w1, w2)) / 2
  if (dark) { c.shadowColor = 'rgba(0,0,0,.6)'; c.shadowBlur = 14; c.shadowOffsetY = 1 }
  if (qr) { box(c, x, y - s / 2, s, s, 26); c.fillStyle = '#fff'; c.fill(); clearShadow(c); c.imageSmoothingEnabled = false; c.drawImage(qr, x + 15, y - s / 2 + 15, s - 30, s - 30); c.imageSmoothingEnabled = true; if (dark) { c.shadowColor = 'rgba(0,0,0,.6)'; c.shadowBlur = 14 } }
  else if (icon) clipImage(c, icon, x, y - s / 2, s, 18)
  c.textAlign = 'left'; c.fillStyle = color
  c.font = UI(700, 35); c.fillText('Oikos Connect', x + s + gap, y - 3)
  c.globalAlpha = 0.86; c.font = UI(500, 28); c.fillText(cta, x + s + gap, y + 34); c.globalAlpha = 1
  clearShadow(c)
}

// Karte zeichnen. bg = fertig gemalter Hintergrund (beliebige Größe). → { cut, shift } (Text gekürzt / tatsächliche Verschiebung)
export async function drawShareCard(canvas, { bg, scene, content, design, qr = null, k = 1 }) {
  const { w, h } = FORMATS[design.format]; const story = design.format === 'story'; const square = design.format === 'square'
  const font = FONTS[design.font] || FONTS.classic
  const main = (content.title || content.text || '').trim()
  const sub = content.title && design.showText !== false ? (content.text || '').trim() : ''
  const line = (design.line || '').trim()
  await Promise.all([document.fonts?.load(font.load, main), ...[500, 600, 700].map(x => document.fonts?.load(`${x} 30px Inter`)), document.fonts?.load('500 40px Lora')]).catch(() => {})
  const author = design.showAuthor && content.author?.name ? content.author : null
  const [icon, face] = await Promise.all([ICON, author?.avatar].map(src => (src ? loadImage(src).catch(() => null) : null)))

  canvas.width = Math.round(w * k); canvas.height = Math.round(h * k)
  const c = canvas.getContext('2d')
  c.setTransform(k, 0, 0, k, 0, 0)
  c.drawImage(bg, 0, 0, w, h)

  const { layout } = design; const center = design.align !== 'left'; const scale = design.scale || 1
  const label = line || `${content.emoji ? `${content.emoji} ` : ''}${content.label}`
  const brandY = h - (story ? 190 : square ? 92 : 104) - (qr ? 34 : 0)
  const floor = brandY - (qr ? 118 : 74) // darunter gehört dem Absender
  const ceil = story ? 170 : square ? 60 : 76
  const maxH = Math.min(floor - ceil, h * (story ? 0.6 : 0.8))
  const sceneDark = scene.shade || isDark(scene.ink) === false
  const drop = size => { c.shadowColor = 'rgba(0,0,10,.4)'; c.shadowBlur = size * 0.35 * k; c.shadowOffsetY = size * 0.04 * k }
  // Fußzeilen: Bibelstelle, Angaben (Datum/Ort), Name
  const footer = (ink, soft, skipAuthor) => [
    content.reference && { text: content.reference, css: UI(700, 38), size: 38, line: 1.25, track: 1.2, color: soft, gap: 40 },
    content.version && { text: content.version, css: UI(600, 27), size: 27, line: 1.3, track: 0.8, color: soft, gap: 6 },
    content.meta && { text: content.meta, css: UI(600, 36), size: 36, line: 1.4, track: 0, color: ink, gap: 34 },
    author && !skipAuthor && { text: author.name, css: UI(600, 34), size: 34, line: 1.3, track: 0, color: soft, gap: 34 },
  ].filter(Boolean)
  // Block verschieben (Finger), aber im Bild halten
  let shift = [0, 0]
  const place = (bw, bh, cx, cy) => {
    const x = Math.min(Math.max(cx - bw / 2 + (design.dx || 0) * w, 24), w - bw - 24)
    const y = Math.min(Math.max(cy - bh / 2 + (design.dy || 0) * h, Math.min(ceil, floor - bh)), Math.max(floor - bh, ceil))
    shift = [(x + bw / 2 - cx) / w, (y + bh / 2 - cy) / h]
    return [x, y]
  }
  const mid = (ceil + floor) / 2
  let parts; let foot = { dark: !LIGHT_FOOT.has(scene.id) }

  if (layout === 'text' || layout === 'poster') {
    const poster = layout === 'poster'
    const ink = design.color || (poster ? '#FFFFFF' : scene.ink)
    const soft = design.color || poster ? alpha(ink, 0.86) : scene.soft
    const width = w * (poster ? 0.84 : square ? 0.82 : 0.79)
    const showPill = !!line || content.kind !== 'verse'
    const head = showPill ? PILL + (poster ? 34 : 40) : 0
    const room = poster ? maxH * 0.9 : Math.min(maxH, story ? h * (scene.room || 0.54) : maxH)
    parts = copy(c, { main, sub, foot: footer(ink, soft) }, { font, scale, width, height: room - head, ink, soft, center: center && !poster, upper: poster && font === FONTS.bold, boost: poster ? 1.22 : 1 })
    if (poster) { // Verlauf, damit der Text unten trägt
      const g = c.createLinearGradient(0, h * 0.2, 0, h); g.addColorStop(0, 'rgba(5,7,18,0)'); g.addColorStop(0.55, 'rgba(5,7,18,.55)'); g.addColorStop(1, 'rgba(5,7,18,.88)')
      c.fillStyle = g; c.fillRect(0, 0, w, h); foot = { dark: true, left: w * 0.08 }
    }
    const s = stack(c, parts, width, !isDark(ink) && (poster || scene.shade || design.color) ? drop : null)
    const bh = head + s.h
    const [x, y] = place(width, bh, poster ? w * 0.08 + width / 2 : w / 2, poster ? floor - 10 - bh / 2 : story ? Math.max(h * scene.y, ceil + bh / 2) : mid)
    if (!poster && scene.shade) { // ruhige Fläche hinter dem Text
      c.save(); c.translate(x + width / 2, y + bh / 2); c.scale(1, Math.max(0.55, (bh * 0.95) / w))
      const g = c.createRadialGradient(0, 0, 0, 0, 0, w * 0.78); g.addColorStop(0, `rgba(6,8,22,${scene.shade})`); g.addColorStop(0.55, `rgba(6,8,22,${scene.shade * 0.72})`); g.addColorStop(1, 'rgba(6,8,22,0)')
      c.fillStyle = g; c.fillRect(-w, -w, w * 2, w * 2); c.restore()
    }
    const mitte = center && !poster
    if (showPill) pill(c, label, mitte ? x + width / 2 : x, y, { bg: poster ? '#5AC8FA' : isDark(ink) ? alpha(ink, 0.1) : 'rgba(255,255,255,.2)', color: poster ? '#04222F' : ink, center: mitte })
    s.draw(x, y + head, mitte ? 'center' : 'left')
  } else if (layout === 'card' || layout === 'glass') {
    const glass = layout === 'glass'
    const paper = design.color || '#FFFFFF'
    const ink = glass ? design.color || (sceneDark ? '#FFFFFF' : scene.ink) : isDark(paper) ? '#FFFFFF' : '#12151C'
    const soft = alpha(ink, glass ? 0.86 : 0.72)
    const bw = w * 0.84; const pad = 62; const width = bw - pad * 2; const badge = 84
    const showHead = content.kind !== 'verse' || !!line || !!author
    const head = showHead ? badge + 38 : 0
    parts = copy(c, { main, sub, foot: footer(ink, soft, true) }, { font, scale, width, height: maxH - head - pad * 2, ink, soft, center: center && !author, boost: 0.95 })
    const s = stack(c, parts, width)
    const bh = pad * 2 + head + s.h
    const [x, y] = place(bw, bh, w / 2, mid)
    c.save(); c.shadowColor = `rgba(4,8,24,${glass ? 0.25 : 0.34})`; c.shadowBlur = 80 * k; c.shadowOffsetY = 26 * k
    box(c, x, y, bw, bh, 58); c.fillStyle = glass ? 'rgba(20,24,44,.35)' : paper; c.fill(); c.restore()
    if (glass) { // Hintergrund unter der Karte weichzeichnen
      c.save(); box(c, x, y, bw, bh, 58); c.clip()
      let small = layer(w / 14, h / 14); small.getContext('2d').drawImage(bg, 0, 0, small.width, small.height)
      const tiny = layer(small.width / 3, small.height / 3); const tc = tiny.getContext('2d'); tc.imageSmoothingQuality = 'high'; tc.drawImage(small, 0, 0, tiny.width, tiny.height)
      small = layer(w / 8, h / 8); const sc = small.getContext('2d'); sc.imageSmoothingQuality = 'high'; sc.drawImage(tiny, 0, 0, small.width, small.height)
      c.imageSmoothingQuality = 'high'; c.drawImage(small, 0, 0, w, h)
      c.fillStyle = isDark(ink) ? 'rgba(255,255,255,.5)' : 'rgba(14,18,38,.34)'; c.fillRect(x, y, bw, bh); c.restore()
      box(c, x, y, bw, bh, 58); c.lineWidth = 2.5; c.strokeStyle = 'rgba(255,255,255,.42)'; c.stroke()
    }
    if (showHead) {
      const hx = x + pad; const hy = y + pad
      if (author) {
        if (face) clipImage(c, face, hx, hy, badge, badge / 2)
        else { c.fillStyle = '#5AC8FA'; c.beginPath(); c.arc(hx + badge / 2, hy + badge / 2, badge / 2, 0, 7); c.fill(); c.fillStyle = '#04222F'; c.font = UI(700, 34); c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(initials(author.name), hx + badge / 2, hy + badge / 2 + 2); c.textBaseline = 'alphabetic' }
        c.textAlign = 'left'; c.fillStyle = ink; c.font = UI(700, 36); c.fillText(clip(c, author.name, width - badge - 24), hx + badge + 24, hy + 36)
        c.fillStyle = soft; c.font = UI(500, 30); c.fillText(clip(c, label, width - badge - 24), hx + badge + 24, hy + 75)
      } else pill(c, label, center ? x + bw / 2 : hx, hy + 6, { bg: glass ? alpha(ink, 0.16) : isDark(paper) ? 'rgba(90,200,250,.2)' : '#E1F4FE', color: glass ? ink : isDark(paper) ? '#8FDBFF' : '#0A66C9', center, size: 33 })
    }
    s.draw(x + pad, y + pad + head, center && !author ? 'center' : 'left')
  } else if (layout === 'sticker') {
    const tone = design.color || COLORS.bold[0]
    const bw = w * 0.8; const pad = 58; const width = bw - pad * 2; const disc = 132
    c.font = UI(800, 46); const headline = wrap(c, line || content.ask || content.label, width).slice(0, 2)
    const band = disc / 2 + 34 + headline.length * 56 + 34
    parts = copy(c, { main, sub, foot: footer('#12151C', 'rgba(18,21,28,.72)') }, { font, scale, width, height: maxH - band - pad * 2 - disc / 2, ink: '#12151C', soft: 'rgba(18,21,28,.72)', center, boost: 0.92 })
    const s = stack(c, parts, width)
    const bh = disc / 2 + band + pad * 2 + s.h
    const [x, y0] = place(bw, bh, w / 2, mid)
    const y = y0 + disc / 2
    c.save(); c.shadowColor = 'rgba(4,8,24,.34)'; c.shadowBlur = 80 * k; c.shadowOffsetY = 26 * k; box(c, x, y, bw, bh - disc / 2, 52); c.fillStyle = '#fff'; c.fill(); c.restore()
    box(c, x, y, bw, band, [52, 52, 0, 0]); c.fillStyle = tone; c.fill()
    c.beginPath(); c.arc(x + bw / 2, y, disc / 2 + 9, 0, 7); c.fillStyle = tone; c.fill()
    const dx = x + (bw - disc) / 2
    if (face || icon) clipImage(c, face || icon, dx, y - disc / 2, disc, disc / 2)
    c.fillStyle = '#fff'; c.font = UI(800, 46); spacing(c, -0.8); c.textAlign = 'center'
    headline.forEach((l, i) => c.fillText(l, x + bw / 2, y + disc / 2 + 34 + 42 + i * 56)); spacing(c, 0)
    s.draw(x + pad, y + band + pad, center ? 'center' : 'left')
  } else { // Notizzettel
    const paper = design.color || '#FFF7DC'; const ink = isDark(paper) ? '#FFFFFF' : '#2B2620'; const soft = alpha(ink, 0.78)
    const bw = w * 0.8; const pad = 70; const width = bw - pad * 2; const head = content.kind !== 'verse' || line ? 74 : 20
    parts = copy(c, { main, sub, foot: footer(ink, soft) }, { font, scale, width, height: maxH - head - pad * 2 - 20, ink, soft, center, boost: 0.95 })
    const s = stack(c, parts, width)
    const bh = Math.max(bw * 0.62, pad * 2 + head + s.h)
    const [x, y] = place(bw, bh, w / 2, mid)
    c.save(); c.translate(x + bw / 2, y + bh / 2); c.rotate(-0.028); c.translate(-bw / 2, -bh / 2)
    c.save(); c.shadowColor = 'rgba(10,8,4,.38)'; c.shadowBlur = 60 * k; c.shadowOffsetY = 30 * k; box(c, 0, 0, bw, bh, 10); c.fillStyle = paper; c.fill(); c.restore()
    const sheen = c.createLinearGradient(0, 0, bw, bh); sheen.addColorStop(0, 'rgba(255,255,255,.28)'); sheen.addColorStop(0.5, 'rgba(255,255,255,0)'); sheen.addColorStop(1, 'rgba(90,60,10,.09)')
    box(c, 0, 0, bw, bh, 10); c.fillStyle = sheen; c.fill()
    c.save(); c.translate(bw / 2, 4); c.rotate(0.05); c.fillStyle = 'rgba(255,255,255,.62)'; c.shadowColor = 'rgba(0,0,0,.14)'; c.shadowBlur = 10 * k; c.fillRect(-125, -34, 250, 68); c.restore() // Klebestreifen
    if (head > 20) { c.font = UI(700, 31); c.fillStyle = isDark(paper) ? '#8FDBFF' : '#0A66C9'; c.textAlign = center ? 'center' : 'left'; c.fillText(clip(c, label, width), center ? bw / 2 : pad, pad + 32) }
    s.draw(pad, pad + head + Math.max(0, (bh - pad * 2 - head - s.h) / 2), center ? 'center' : 'left')
    c.restore()
  }

  brand(c, w, brandY, { icon, cta: content.cta, qr, ...foot })
  c.setTransform(1, 0, 0, 1, 0, 0)
  return { cut: !!parts.cut, shift }
}

const initials = name => name.trim().split(/\s+/).map(x => Array.from(x)[0]).slice(0, 2).join('').toUpperCase()
function clip(c, text, width) {
  if (c.measureText(text).width <= width) return text
  let s = text
  while (s.length > 1 && c.measureText(`${s} …`).width > width) s = s.slice(0, -1)
  return `${s.trim()} …`
}
