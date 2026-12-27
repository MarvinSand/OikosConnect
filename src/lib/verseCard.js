// Verskarten: Bibelvers auf einem Hintergrund, komplett auf dem Gerät gezeichnet
// (Canvas, keine Bilddienste). Hintergründe sind gemalte Landschaften (`draw`),
// eigene App-Fotos (`src`) oder ein Foto des Nutzers.
export const FORMATS = {
  story: { w: 1080, h: 1920, label: 'Story' },
  post: { w: 1080, h: 1350, label: 'Beitrag' },
  square: { w: 1080, h: 1080, label: 'Quadrat' },
}
export const FONTS = {
  classic: { label: 'Klassisch', css: s => `500 ${s}px Lora, Georgia, serif`, load: '500 60px Lora', line: 1.36, max: 1, track: -0.01 },
  bold: { label: 'Kräftig', css: s => `800 ${s}px Inter, sans-serif`, load: '800 60px Inter', line: 1.2, max: 0.96, track: -0.035 },
  hand: { label: 'Handschrift', css: s => `600 ${s}px Caveat, cursive`, load: '600 60px Caveat', line: 1.12, max: 1.42, track: 0 },
}

// ─── Malwerkzeuge ────────────────────────────────────────────
const rng = seed => () => { // mulberry32: gleiche Karte sieht immer gleich aus
  seed = (seed + 0x6D2B79F5) | 0
  let x = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x
  return ((x ^ (x >>> 14)) >>> 0) / 4294967296
}
function curve(seed) { // weiches 1D-Rauschen, 0 … 1
  const r = rng(seed); const v = Array.from({ length: 256 }, r)
  const at = x => { const i = Math.floor(x); const f = x - i; const s = f * f * (3 - 2 * f); return v[i & 255] * (1 - s) + v[(i + 1) & 255] * s }
  return (x, oct = 4) => { let a = 0, amp = 0.5, sum = 0; for (let o = 0; o < oct; o++) { a += at(x * 2 ** o + o * 17) * amp; sum += amp; amp /= 2 } return a / sum }
}
function sky(c, w, h, stops) {
  const g = c.createLinearGradient(0, 0, 0, h)
  stops.forEach(([p, col]) => g.addColorStop(p, col))
  c.fillStyle = g; c.fillRect(0, 0, w, h)
}
function glow(c, x, y, r, stops, mode = 'screen') {
  const g = c.createRadialGradient(x, y, 0, x, y, r)
  stops.forEach(([p, col]) => g.addColorStop(p, col))
  c.save(); c.globalCompositeOperation = mode; c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2); c.restore()
}
// Bergkette/Hügel bis zum unteren Rand. top/bottom = Farbverlauf der Fläche
function ridge(c, w, h, { y, amp, freq, seed, top, bottom, oct = 4, sharp = false, end = h }) {
  const n = curve(seed); const step = Math.max(1, w / 360)
  const at = x => { let v = n((x / w) * freq, oct); if (sharp) v = 1 - Math.abs(v * 2 - 1); return y - (v - 0.5) * amp }
  c.beginPath(); c.moveTo(0, h)
  for (let x = 0; x <= w + step; x += step) c.lineTo(x, at(x))
  c.lineTo(w, h); c.closePath()
  const g = c.createLinearGradient(0, y - amp / 2, 0, end)
  g.addColorStop(0, top); g.addColorStop(1, bottom || top)
  c.fillStyle = g; c.fill()
  return at
}
function stars(c, w, h, count, seed, { to = 0.75, size = 1.5, band = null } = {}) {
  const r = rng(seed); const u = w / 1080
  for (let i = 0; i < count; i++) {
    let x = r() * w; let y = r() * h * to
    if (band) { const d = (r() + r() + r() - 1.5) * band.width * w; const t = r() * 1.3 - 0.15; x = w * (band.x0 + (band.x1 - band.x0) * t) + d; y = h * (band.y0 + (band.y1 - band.y0) * t) + d * 0.25 }
    const s = (0.35 + r() ** 3 * size) * u
    c.globalAlpha = (0.25 + r() * 0.75) * Math.max(0, 1 - (y / (h * to)) ** 3)
    c.fillStyle = r() > 0.86 ? '#FFE3B8' : r() > 0.7 ? '#CFE0FF' : '#fff'
    c.beginPath(); c.arc(x, y, Math.max(0.35, s), 0, 7); c.fill()
  }
  c.globalAlpha = 1
}
function pines(c, w, at, seed, color, count, size) {
  const r = rng(seed); c.fillStyle = color
  for (let i = 0; i < count; i++) {
    const x = ((i + r() * 0.9) / count) * w; const hh = size * w * (0.45 + r() * 0.75); const ww = hh * 0.34; const y = at(x) + hh * 0.08
    c.beginPath(); c.moveTo(x, y - hh)
    for (let k = 1; k <= 5; k++) { const p = k / 5; c.lineTo(x + ww * p * 0.5, y - hh * (1 - p)); c.lineTo(x + ww * p * 0.28, y - hh * (1 - p) - hh * 0.02) }
    c.lineTo(x, y)
    for (let k = 5; k >= 1; k--) { const p = k / 5; c.lineTo(x - ww * p * 0.28, y - hh * (1 - p) - hh * 0.02); c.lineTo(x - ww * p * 0.5, y - hh * (1 - p)) }
    c.closePath(); c.fill()
  }
}
function layer(w, h) { const k = document.createElement('canvas'); k.width = Math.max(1, Math.round(w)); k.height = Math.max(1, Math.round(h)); return k }
// Weichzeichnen ohne ctx.filter (fehlt in Safari): klein malen, groß ziehen
function soft(c, w, h, div, paint, mode = 'source-over', alpha = 1) {
  const k = layer(w / div, h / div); const kc = k.getContext('2d'); kc.scale(k.width / w, k.height / h); paint(kc)
  const m = layer(k.width / 2, k.height / 2); const mc = m.getContext('2d'); mc.imageSmoothingQuality = 'high'; mc.drawImage(k, 0, 0, m.width, m.height)
  c.save(); c.globalCompositeOperation = mode; c.globalAlpha = alpha; c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high'; c.drawImage(m, 0, 0, w, h); c.restore()
}
let grainTile = null
function grain(c, w, h, alpha = 0.05) { // gegen Farbstreifen, wirkt wie Film
  if (!grainTile) {
    grainTile = layer(220, 220); const g = grainTile.getContext('2d'); const d = g.createImageData(220, 220); const r = rng(9)
    for (let i = 0; i < d.data.length; i += 4) { const v = r() * 255; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255 }
    g.putImageData(d, 0, 0)
  }
  c.save(); c.globalAlpha = alpha; c.globalCompositeOperation = 'overlay'; c.fillStyle = c.createPattern(grainTile, 'repeat'); c.fillRect(0, 0, w, h); c.restore()
}

// ─── Hintergründe ────────────────────────────────────────────
function dawn(c, w, h) {
  sky(c, w, h, [[0, '#1B2A5B'], [0.25, '#54508F'], [0.45, '#B9698F'], [0.6, '#F49A6C'], [0.7, '#FFD08C'], [1, '#FFE3B0']])
  const sx = w * 0.5; const sy = h * 0.7
  glow(c, sx, sy, w * 0.95, [[0, 'rgba(255,226,150,.95)'], [0.12, 'rgba(255,196,110,.62)'], [0.45, 'rgba(255,140,100,.22)'], [1, 'rgba(255,120,120,0)']])
  c.fillStyle = '#FFF6DC'; c.beginPath(); c.arc(sx, sy, w * 0.042, 0, 7); c.fill()
  soft(c, w, h, 18, k => { const r = rng(4); for (let i = 0; i < 11; i++) { k.fillStyle = `rgba(255,${190 + r() * 50},${170 + r() * 40},${0.1 + r() * 0.16})`; k.beginPath(); k.ellipse(r() * w, h * (0.28 + r() * 0.3), w * (0.2 + r() * 0.35), h * 0.008 + r() * h * 0.012, -0.04, 0, 7); k.fill() } })
  ridge(c, w, h, { y: h * 0.735, amp: h * 0.07, freq: 3.2, seed: 11, top: '#C9788A', bottom: '#F0AE8E', end: h * 0.84 })
  ridge(c, w, h, { y: h * 0.785, amp: h * 0.075, freq: 2.6, seed: 23, top: '#8C5583', bottom: '#D18A8C', end: h * 0.9 })
  ridge(c, w, h, { y: h * 0.85, amp: h * 0.08, freq: 2.1, seed: 37, top: '#543B6E', bottom: '#8F5C80', end: h })
  const at = ridge(c, w, h, { y: h * 0.93, amp: h * 0.07, freq: 1.7, seed: 51, top: '#241C42', bottom: '#120E26' })
  pines(c, w, at, 6, '#1A1535', 26, 0.055)
  grain(c, w, h)
}
function night(c, w, h) {
  sky(c, w, h, [[0, '#050817'], [0.4, '#0B1534'], [0.7, '#1B2D5E'], [0.86, '#3B4E8A'], [1, '#5E6BA6']])
  soft(c, w, h, 26, k => { // Milchstraße: viele weiche Flecken entlang einer Diagonalen
    const r = rng(8)
    for (let i = 0; i < 90; i++) {
      const t = r(); const d = (r() + r() + r() - 1.5) * 0.17; const x = w * (t + d); const y = h * (0.66 - t * 0.66 + d * 0.3); const R = w * (0.08 + r() * 0.17)
      const col = ['130,150,240', '205,160,225', '250,205,190'][i % 3]; const g = k.createRadialGradient(x, y, 0, x, y, R)
      g.addColorStop(0, `rgba(${col},${0.05 + r() * 0.07})`); g.addColorStop(1, `rgba(${col},0)`); k.fillStyle = g; k.fillRect(x - R, y - R, R * 2, R * 2)
    }
  }, 'screen')
  stars(c, w, h, 900, 3, { size: 1.7, to: 0.86 })
  stars(c, w, h, 1500, 5, { size: 1.1, to: 0.86, band: { x0: 0.02, y0: 0.68, x1: 0.98, y1: 0, width: 0.17 } })
  const r = rng(77)
  for (let i = 0; i < 9; i++) { const x = r() * w; const y = r() * h * 0.6; glow(c, x, y, w * 0.022, [[0, 'rgba(255,255,255,.95)'], [0.12, 'rgba(200,220,255,.5)'], [1, 'rgba(160,190,255,0)']]) }
  ridge(c, w, h, { y: h * 0.86, amp: h * 0.13, freq: 2.6, seed: 91, top: '#26376B', bottom: '#33467E', oct: 6, sharp: true })
  ridge(c, w, h, { y: h * 0.915, amp: h * 0.12, freq: 2.2, seed: 64, top: '#121C42', bottom: '#1B2854', oct: 6, sharp: true })
  const at = ridge(c, w, h, { y: h * 0.965, amp: h * 0.05, freq: 1.8, seed: 32, top: '#060A1C', bottom: '#03050F' })
  pines(c, w, at, 14, '#050818', 40, 0.075)
  grain(c, w, h, 0.04)
}
function sea(c, w, h) {
  const hz = h * 0.66
  sky(c, w, h, [[0, '#8FC7DA'], [0.3, '#B9DDE2'], [0.52, '#F3E3CF'], [0.66, '#FFD9B0'], [1, '#FFD9B0']])
  glow(c, w * 0.5, hz, w * 0.9, [[0, 'rgba(255,240,205,1)'], [0.18, 'rgba(255,222,170,.7)'], [1, 'rgba(255,210,170,0)']])
  soft(c, w, h, 14, k => { const r = rng(21); for (let i = 0; i < 26; i++) { k.fillStyle = `rgba(255,255,255,${0.12 + r() * 0.2})`; k.beginPath(); k.ellipse(r() * w, h * (0.06 + r() * 0.46), w * (0.12 + r() * 0.24), h * (0.008 + r() * 0.018), 0, 0, 7); k.fill() } })
  c.fillStyle = '#FFFBEE'; c.beginPath(); c.arc(w * 0.5, hz - w * 0.05, w * 0.05, 0, 7); c.fill()
  const g = c.createLinearGradient(0, hz, 0, h); g.addColorStop(0, '#E9C9A9'); g.addColorStop(0.1, '#8DB9C2'); g.addColorStop(0.5, '#3E8596'); g.addColorStop(1, '#1D5266')
  c.fillStyle = g; c.fillRect(0, hz, w, h - hz)
  const r = rng(5)
  for (let i = 0; i < 640; i++) { // Lichtstraße und Wellen
    const p = r() ** 1.5; const y = hz + p * (h - hz); const spread = w * (0.05 + p * 0.3); const near = r() < 0.55
    const x = near ? w * 0.5 + (r() + r() - 1) * spread : r() * w; const len = w * (0.01 + p * 0.09) * (0.4 + r())
    c.strokeStyle = near ? `rgba(255,240,205,${0.75 - p * 0.45})` : `rgba(${r() > 0.5 ? '255,255,255' : '15,60,78'},${0.06 + r() * 0.12})`
    c.lineWidth = Math.max(0.5, w * (0.0012 + p * 0.0032)); c.lineCap = 'round'
    c.beginPath(); c.moveTo(x - len, y); c.quadraticCurveTo(x, y - len * 0.05, x + len, y); c.stroke()
  }
  grain(c, w, h, 0.04)
}
function peaks(c, w, h) {
  sky(c, w, h, [[0, '#C9DCE9'], [0.35, '#E4ECF0'], [0.6, '#F6EDE2'], [1, '#EFE3D6']])
  glow(c, w * 0.72, h * 0.5, w * 0.7, [[0, 'rgba(255,246,225,.95)'], [0.25, 'rgba(255,236,205,.5)'], [1, 'rgba(255,236,205,0)']])
  const L = [[0.6, 0.15, 3.1, 7, '#B7CBD9', '#E6E6E2'], [0.68, 0.17, 2.7, 19, '#8FAABF', '#D5DCDD'], [0.76, 0.17, 2.3, 41, '#6484A0', '#B4C4CC'], [0.85, 0.16, 2, 58, '#3E607F', '#7F9BAE'], [0.94, 0.13, 1.6, 73, '#1E3A56', '#2E4E6C']]
  L.forEach(([y, a, f, s, top, bottom], i) => {
    const at = ridge(c, w, h, { y: h * y, amp: h * a, freq: f, seed: s, top, bottom, oct: 6, sharp: true, end: h * (y + 0.13) })
    if (i === 4) pines(c, w, at, 31, '#16304A', 34, 0.06)
    else soft(c, w, h, 20, k => { const r = rng(s); for (let n = 0; n < 9; n++) { k.fillStyle = `rgba(255,255,255,${0.12 + r() * 0.14})`; k.beginPath(); k.ellipse(r() * w, h * (y + 0.07 + r() * 0.03), w * (0.2 + r() * 0.3), h * 0.018, 0, 0, 7); k.fill() } })
  })
  grain(c, w, h, 0.045)
}
function aurora(c, w, h) {
  sky(c, w, h, [[0, '#040A1A'], [0.5, '#06202E'], [0.85, '#0C3B42'], [1, '#0E4A4C']])
  stars(c, w, h, 700, 12, { size: 1.5, to: 0.88 })
  const bands = [[0.52, 0.34, '64,255,170', 61], [0.4, 0.3, '92,230,255', 83], [0.6, 0.38, '170,110,255', 29]]
  bands.forEach(([base, height, col, seed], b) => soft(c, w, h, 9, k => {
    const n = curve(seed)
    for (let x = 0; x < w; x += w / 190) {
      const y = h * (base + (n((x / w) * 2.4, 3) - 0.5) * 0.36); const s = n((x / w) * 22 + 40, 3); const hh = h * height * (0.45 + s * 0.8)
      const g = k.createLinearGradient(0, y - hh, 0, y + h * 0.035); g.addColorStop(0, `rgba(${col},0)`); g.addColorStop(0.72, `rgba(${col},${(b === 2 ? 0.2 : 0.34) * s})`); g.addColorStop(0.93, `rgba(${col},${(b === 2 ? 0.35 : 0.85) * s})`); g.addColorStop(1, `rgba(${col},0)`)
      k.fillStyle = g; k.fillRect(x, y - hh, w / 170, hh + h * 0.035)
    }
  }, 'screen', b === 2 ? 0.8 : 1))
  ridge(c, w, h, { y: h * 0.88, amp: h * 0.11, freq: 2.2, seed: 15, top: '#06242C', bottom: '#0A3238', oct: 6, sharp: true })
  const at = ridge(c, w, h, { y: h * 0.95, amp: h * 0.05, freq: 1.7, seed: 44, top: '#020B10', bottom: '#010509' })
  pines(c, w, at, 22, '#02090E', 32, 0.12)
  grain(c, w, h, 0.045)
}
function dunes(c, w, h) {
  sky(c, w, h, [[0, '#2F2350'], [0.3, '#8B4A6B'], [0.52, '#E58A5F'], [0.66, '#FBC987'], [1, '#FBC987']])
  glow(c, w * 0.26, h * 0.6, w * 0.8, [[0, 'rgba(255,240,200,.95)'], [0.1, 'rgba(255,214,150,.7)'], [1, 'rgba(255,150,100,0)']])
  c.fillStyle = '#FFF4D8'; c.beginPath(); c.arc(w * 0.26, h * 0.6, w * 0.036, 0, 7); c.fill()
  const D = [[0.69, 0.05, 2.1, 3, '#DE9462', '#B9673F'], [0.755, 0.085, 1.5, 26, '#CB7446', '#8F4630'], [0.84, 0.12, 1.25, 48, '#AB5736', '#5E2927'], [0.95, 0.12, 1, 70, '#6F3027', '#2B1217']]
  D.forEach(([y, a, f, s, top, bottom], i) => {
    const at = ridge(c, w, h, { y: h * y, amp: h * a, freq: f, seed: s, top, bottom, oct: 1, end: h * (y + 0.15) })
    // Schattenseite: Fläche unterhalb einer zweiten, versetzten Welle
    const n = curve(s + 7)
    c.beginPath(); c.moveTo(w, at(w))
    for (let x = w; x >= 0; x -= w / 120) c.lineTo(x, at(x) + 1)
    for (let x = 0; x <= w; x += w / 120) c.lineTo(x, at(x) + h * a * (0.12 + n((x / w) * f * 1.4 + 3, 1) * 0.95))
    c.closePath(); const g = c.createLinearGradient(0, h * (y - a / 2), 0, h * (y + a)); g.addColorStop(0, 'rgba(255,206,150,.34)'); g.addColorStop(1, 'rgba(255,190,130,0)'); c.fillStyle = g; c.fill()
    c.lineWidth = Math.max(0.4, w * 0.001) // Windrippel, nach vorn deutlicher
    for (let k = 1; k < 14; k++) { c.strokeStyle = `rgba(50,14,10,${(0.05 + i * 0.02) * (1 - k / 14)})`; c.beginPath(); for (let x = 0; x <= w; x += w / 90) { const yy = at(x) + h * 0.009 * k * (1 + k * 0.06) + n((x / w) * 6 + k, 2) * h * 0.006; x ? c.lineTo(x, yy) : c.moveTo(x, yy) } c.stroke() }
  })
  grain(c, w, h, 0.055)
}
function cross(c, w, h) {
  sky(c, w, h, [[0, '#0F1430'], [0.3, '#3A2A55'], [0.52, '#9A4659'], [0.68, '#EE8D4E'], [0.8, '#FFD37F'], [1, '#FFD37F']])
  const x = w * 0.5; const base = h * 0.815
  c.save(); c.globalCompositeOperation = 'screen' // Strahlen
  const r = rng(17)
  for (let i = 0; i < 26; i++) { const a = -Math.PI * (0.04 + 0.92 * r()); const s = 0.012 + r() * 0.035; const len = h * (0.5 + r() * 0.5); const g = c.createRadialGradient(x, base - h * 0.06, 0, x, base - h * 0.06, len); g.addColorStop(0, `rgba(255,220,150,${0.1 + r() * 0.16})`); g.addColorStop(1, 'rgba(255,190,120,0)'); c.fillStyle = g; c.beginPath(); c.moveTo(x, base - h * 0.06); c.lineTo(x + Math.cos(a - s) * len, base - h * 0.06 + Math.sin(a - s) * len); c.lineTo(x + Math.cos(a + s) * len, base - h * 0.06 + Math.sin(a + s) * len); c.closePath(); c.fill() }
  c.restore()
  glow(c, x, base - h * 0.06, w * 0.75, [[0, 'rgba(255,246,215,1)'], [0.1, 'rgba(255,224,150,.8)'], [0.4, 'rgba(255,150,80,.24)'], [1, 'rgba(255,120,80,0)']])
  ridge(c, w, h, { y: h * 0.86, amp: h * 0.05, freq: 2.8, seed: 9, top: '#8E4A46', bottom: '#5B2D38' })
  c.fillStyle = '#170D18' // Hügel mit Kreuz
  c.beginPath(); c.moveTo(0, h); c.lineTo(0, h * 0.95); c.bezierCurveTo(w * 0.2, h * 0.93, w * 0.33, base + h * 0.012, x, base + h * 0.008); c.bezierCurveTo(w * 0.68, base + h * 0.012, w * 0.8, h * 0.925, w, h * 0.94); c.lineTo(w, h); c.closePath(); c.fill()
  const kh = h * 0.135 + w * 0.03; const t = w * 0.021
  c.fillRect(x - t / 2, base - kh, t, kh + h * 0.02); c.fillRect(x - kh * 0.3, base - kh * 0.74, kh * 0.6, t)
  const gr = rng(3); c.strokeStyle = '#170D18'; c.lineWidth = Math.max(0.5, w * 0.0018) // Gras
  for (let i = 0; i < 420; i++) { const gx = gr() * w; const d = Math.abs(gx - x) / (w / 2); const gy = base + h * 0.01 + d ** 1.7 * h * 0.125; c.beginPath(); c.moveTo(gx, gy + 6); c.quadraticCurveTo(gx + (gr() - 0.5) * w * 0.012, gy - h * 0.006, gx + (gr() - 0.5) * w * 0.022, gy - h * (0.004 + gr() * 0.01)); c.stroke() }
  grain(c, w, h)
}
function paper(c, w, h) {
  c.fillStyle = '#F4ECDD'; c.fillRect(0, 0, w, h)
  glow(c, w * 0.5, h * 0.42, h * 0.75, [[0, 'rgba(255,252,243,1)'], [0.6, 'rgba(248,240,224,.4)'], [1, 'rgba(226,209,180,.55)']], 'source-over')
  const r = rng(2); const u = w / 1080
  for (let i = 0; i < 700; i++) { c.strokeStyle = `rgba(${r() > 0.5 ? '150,120,80' : '255,255,255'},${0.05 + r() * 0.09})`; c.lineWidth = 0.9 * u; const x = r() * w; const y = r() * h; const a = r() * 7; const l = (6 + r() * 26) * u; c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + Math.cos(a) * l * 0.5 + r() * 5 * u, y + Math.sin(a) * l * 0.5, x + Math.cos(a) * l, y + Math.sin(a) * l); c.stroke() }
  const twig = (x0, y0, dir, flip) => { // Olivenzweig
    c.save(); c.translate(x0, y0); c.scale(flip * u, u); c.rotate(dir)
    c.strokeStyle = '#7E8B62'; c.lineWidth = 3.4; c.lineCap = 'round'; c.beginPath(); c.moveTo(0, 0); c.bezierCurveTo(90, -40, 200, -50, 330, -16); c.stroke()
    for (let i = 0; i < 13; i++) { const t = 0.08 + i * 0.073; const px = 330 * t; const py = -150 * t * (1 - t) - 16 * t * t; const up = i % 2 ? 1 : -1; const len = 66 - i * 2.4; c.save(); c.translate(px, py); c.rotate(up * (0.75 - t * 0.35)); const g = c.createLinearGradient(0, 0, len, 0); g.addColorStop(0, '#6F7F55'); g.addColorStop(1, i % 3 ? '#9DAA7E' : '#B4B98F'); c.fillStyle = g; c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(len * 0.45, -len * 0.27, len, 0); c.quadraticCurveTo(len * 0.45, len * 0.27, 0, 0); c.fill(); c.strokeStyle = 'rgba(70,82,50,.35)'; c.lineWidth = 1.1; c.beginPath(); c.moveTo(4, 0); c.lineTo(len * 0.86, 0); c.stroke(); c.restore() }
    c.restore()
  }
  const m = 46 * u
  c.strokeStyle = 'rgba(158,124,70,.55)'; c.lineWidth = 2 * u; c.strokeRect(m, m, w - m * 2, h - m * 2)
  c.strokeStyle = 'rgba(158,124,70,.28)'; c.lineWidth = 1.2 * u; c.strokeRect(m + 11 * u, m + 11 * u, w - (m + 11 * u) * 2, h - (m + 11 * u) * 2)
  twig(m + 14 * u, h - m - 96 * u, -0.42, 1); twig(w - m - 14 * u, m + 178 * u, -0.42 + 0.18, -1)
  grain(c, w, h, 0.06)
}
function bloom(c, w, h) {
  c.fillStyle = '#F6D9DC'; c.fillRect(0, 0, w, h)
  const B = [[0.1, 0.08, 0.75, '255,196,170'], [0.95, 0.16, 0.7, '224,196,255'], [0.55, 0.42, 0.62, '255,240,232'], [0.02, 0.66, 0.72, '200,214,255'], [0.98, 0.74, 0.75, '255,182,190'], [0.45, 1, 0.8, '255,214,160']]
  B.forEach(([x, y, r, col]) => glow(c, x * w, y * h, r * Math.max(w, h * 0.66), [[0, `rgba(${col},.95)`], [0.45, `rgba(${col},.55)`], [1, `rgba(${col},0)`]], 'source-over'))
  grain(c, w, h, 0.075)
}
function ink(c, w, h) {
  c.fillStyle = '#0A0A0C'; c.fillRect(0, 0, w, h)
  glow(c, w * 0.5, 0, h * 0.8, [[0, 'rgba(212,168,83,.2)'], [0.5, 'rgba(212,168,83,.05)'], [1, 'rgba(0,0,0,0)']])
  grain(c, w, h, 0.09)
}

const LIGHT = { ink: '#FFFFFF', soft: 'rgba(255,255,255,.86)' }
export const SCENES = [
  { id: 'dawn', label: 'Morgen', draw: dawn, ...LIGHT, shade: 0.3, y: 0.38 },
  { id: 'night', label: 'Sterne', draw: night, ...LIGHT, shade: 0.24, y: 0.42 },
  { id: 'peaks', label: 'Berge', draw: peaks, ink: '#1C2F43', soft: 'rgba(28,47,67,.8)', y: 0.3, room: 0.38 },
  { id: 'hero', label: 'Aufbruch', src: '/landing/img/hero-tall-1080.webp', ...LIGHT, shade: 0.3, y: 0.32, focus: 0.62, room: 0.46 },
  { id: 'cross', label: 'Kreuz', draw: cross, ...LIGHT, shade: 0.28, y: 0.35, room: 0.48 },
  { id: 'aurora', label: 'Nordlicht', draw: aurora, ...LIGHT, shade: 0.42, y: 0.42 },
  { id: 'paper', label: 'Papier', draw: paper, ink: '#33281B', soft: '#8A6A3A', y: 0.47 },
  { id: 'sea', label: 'Meer', draw: sea, ink: '#17394A', soft: 'rgba(23,57,74,.82)', y: 0.33, room: 0.46 },
  { id: 'beams', label: 'Licht', src: '/landing/img/beams-tall-1000.webp', ...LIGHT, shade: 0.55, y: 0.45, focus: 0.3 },
  { id: 'dunes', label: 'Wüste', draw: dunes, ...LIGHT, shade: 0.24, y: 0.33, room: 0.48 },
  { id: 'bloom', label: 'Sanft', draw: bloom, ink: '#43263F', soft: 'rgba(67,38,63,.78)', y: 0.46 },
  { id: 'final', label: 'Gemeinsam', src: '/landing/img/final-tall-1080.webp', ...LIGHT, shade: 0.3, y: 0.32, focus: 0.66, room: 0.46 },
  { id: 'ink', label: 'Schwarz', draw: ink, ink: '#F6EFE2', soft: '#D4A853', y: 0.47 },
]
export const OWN = { id: 'own', label: 'Eigenes Foto', ...LIGHT, shade: 0.5, dim: 0.22, y: 0.46, focus: 0.5 }

// ─── Zeichnen ────────────────────────────────────────────────
const images = new Map()
export function loadImage(src) {
  if (!images.has(src)) images.set(src, new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = e => { images.delete(src); no(e) }; i.src = src }))
  return images.get(src)
}
function cover(c, img, w, h, focus = 0.5) {
  const s = Math.max(w / img.width, h / img.height); const iw = img.width * s; const ih = img.height * s
  c.imageSmoothingQuality = 'high'
  c.drawImage(img, (w - iw) / 2, (h - ih) * focus, iw, ih)
}
export async function paintScene(canvas, scene, w, h, photo) {
  canvas.width = w; canvas.height = h
  const c = canvas.getContext('2d')
  const src = scene.id === 'own' ? photo : scene.src
  if (src) cover(c, await loadImage(src), w, h, scene.focus)
  else scene.draw?.(c, w, h)
  if (scene.dim) { c.fillStyle = `rgba(0,0,0,${scene.dim})`; c.fillRect(0, 0, w, h) }
  return canvas
}

function wrap(c, text, width) {
  const lines = []
  for (const part of text.split('\n')) {
    let line = ''
    for (const word of part.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word
      if (line && c.measureText(next).width > width) { lines.push(line); line = word } else line = next
    }
    lines.push(line)
  }
  return lines
}
const spacing = (c, px) => { if ('letterSpacing' in c) c.letterSpacing = `${px}px` }

// Schriftgröße so groß wie möglich, Zeilen möglichst gleich lang (wie text-wrap: balance)
function fit(c, text, font, width, height) {
  const len = text.length
  const top = Math.round((len < 60 ? 104 : len < 120 ? 88 : len < 220 ? 72 : 60) * font.max)
  let size = top; let lines = []
  for (; size >= 24; size -= 2) {
    c.font = font.css(size); spacing(c, size * font.track)
    lines = wrap(c, text, width)
    if (lines.length * size * font.line <= height && lines.every(l => c.measureText(l).width <= width)) break
  }
  let lo = width * 0.5; let hi = width
  for (let i = 0; i < 9; i++) { const m = (lo + hi) / 2; if (wrap(c, text, m).length <= lines.length) hi = m; else lo = m }
  return { size, lines: wrap(c, text, hi) }
}

const PAD = { story: 0.11, post: 0.1, square: 0.09 }
export async function drawVerseCard(canvas, { bg, scene, format, font: fontId = 'classic', text, reference, version }) {
  const { w, h } = FORMATS[format]; const font = FONTS[fontId]
  await Promise.all([document.fonts?.load(font.load, text), document.fonts?.load('700 30px Inter'), document.fonts?.load('600 30px Inter')]).catch(() => {})
  canvas.width = w; canvas.height = h
  const c = canvas.getContext('2d')
  c.drawImage(bg, 0, 0, w, h)
  const width = w * (1 - PAD[format] * 2)
  const { size, lines } = fit(c, text, font, width, h * (scene.room || 0.54) - 110)
  const lh = size * font.line; const refSize = 37; const gap = Math.max(40, size * 0.72)
  const block = lines.length * lh + gap + refSize
  const top = Math.max(h * (format === 'story' ? 0.13 : 0.07), h * (format === 'story' ? scene.y : Math.min(0.46, scene.y + 0.05)) - block / 2)
  if (scene.shade) { // ruhige Fläche hinter dem Text
    c.save(); c.translate(w / 2, top + block / 2); c.scale(1, Math.max(0.55, (block * 0.95) / w))
    const g = c.createRadialGradient(0, 0, 0, 0, 0, w * 0.78); g.addColorStop(0, `rgba(6,8,22,${scene.shade})`); g.addColorStop(0.55, `rgba(6,8,22,${scene.shade * 0.72})`); g.addColorStop(1, 'rgba(6,8,22,0)')
    c.fillStyle = g; c.fillRect(-w, -w, w * 2, w * 2); c.restore()
  }
  c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.fillStyle = scene.ink
  c.font = font.css(size); spacing(c, size * font.track)
  if (scene.shade) { c.shadowColor = 'rgba(0,0,10,.38)'; c.shadowBlur = size * 0.35; c.shadowOffsetY = size * 0.04 }
  lines.forEach((l, i) => c.fillText(l, w / 2, top + lh * i + size * 0.86 + (lh - size) / 2))
  const ry = top + lines.length * lh + gap
  c.fillStyle = scene.soft; c.font = `700 ${refSize}px Inter, sans-serif`; spacing(c, refSize * 0.09)
  c.fillText(reference.toLocaleUpperCase('de'), w / 2, ry + refSize * 0.8)
  if (version) { c.font = `600 ${refSize * 0.7}px Inter, sans-serif`; spacing(c, refSize * 0.05); c.globalAlpha = 0.8; c.fillText(version, w / 2, ry + refSize * 2.05); c.globalAlpha = 1 }
  // Absender, dezent
  const by = h - (format === 'story' ? 150 : 74)
  c.font = '700 30px Inter, sans-serif'; spacing(c, 0.4)
  const dark = scene.shade || scene.id === 'ink' || scene.id === 'sea' || scene.id === 'peaks'
  c.fillStyle = dark ? 'rgba(255,255,255,.88)' : scene.soft
  if (dark) { c.shadowColor = 'rgba(0,0,0,.45)'; c.shadowBlur = 12; c.shadowOffsetY = 1 }
  c.fillText('Oikos Connect', w / 2, by)
  c.shadowColor = 'transparent'; c.shadowBlur = 0; c.shadowOffsetY = 0; spacing(c, 0)
  return { size }
}

export const toBlob = (canvas, type = 'image/jpeg', q = 0.92) => new Promise((ok, no) => canvas.toBlob(b => (b ? ok(b) : no(new Error('toBlob'))), type, q))
