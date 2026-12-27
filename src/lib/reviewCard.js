import { paintScene } from './verseCard'
import { toDate, heatLevel, monthCells } from './prayerDays'
import { getLocale, tr } from '../i18n'

// Monatsrückblick als Bild (1080 × 1920, für Stories). Zeigt nur Zahlen: Namen und
// Titel von Anliegen gehören nicht in ein öffentlich geteiltes Bild.
export const REVIEW_SCENES = ['night', 'dawn', 'aurora', 'dunes', 'cross', 'beams']
export const monthName = (month, year) => toDate(month).toLocaleDateString(getLocale(), year ? { month: 'long', year: 'numeric' } : { month: 'long' })

// Die vier wichtigsten Zahlen neben den Gebeten, leere fallen weg
export function reviewTiles(r) {
  return [
    [r.days, r.days === 1 ? tr('Gebetstag') : tr('Gebetstage')],
    [r.people?.count, r.people?.count === 1 ? tr('Mensch, für den ich bete') : tr('Menschen, für die ich bete')],
    [r.answered?.count, r.answered?.count === 1 ? tr('Erhörung') : tr('Erhörungen')],
    [r.prayed_for_me?.count, r.prayed_for_me?.count === 1 ? tr('Gebet für mich') : tr('Gebete für mich')],
    [r.new_siblings?.count, r.new_siblings?.count === 1 ? tr('neue Verbindung') : tr('neue Geschwister')],
    [r.longest > 1 ? r.longest : 0, tr('Tage am Stück')],
  ].filter(([n]) => n > 0).slice(0, 4)
}

function lines(c, text, width) {
  const out = []; let line = ''
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word
    if (line && c.measureText(next).width > width) { out.push(line); line = word } else line = next
  }
  return [...out, line]
}

export async function drawReviewCard(canvas, { scene, review }) {
  const w = 1080; const h = 1920; const mid = w / 2
  const [bg] = await Promise.all([
    paintScene(document.createElement('canvas'), scene, w, h),
    document.fonts?.load('800 60px Inter'), document.fonts?.load('700 30px Inter'), document.fonts?.load('600 30px Inter'),
  ])
  canvas.width = w; canvas.height = h
  const c = canvas.getContext('2d')
  const font = (weight, size, track = 0) => { c.font = `${weight} ${size}px Inter, sans-serif`; if ('letterSpacing' in c) c.letterSpacing = `${size * track}px` }
  c.drawImage(bg, 0, 0)
  const veil = c.createLinearGradient(0, 0, 0, h)
  ;[[0, 0.3], [0.3, 0.42], [0.8, 0.5], [1, 0.35]].forEach(([p, a]) => veil.addColorStop(p, `rgba(5,8,24,${a})`))
  c.fillStyle = veil; c.fillRect(0, 0, w, h)

  c.textAlign = 'center'; c.textBaseline = 'alphabetic'
  c.fillStyle = 'rgba(255,255,255,.8)'; font(700, 34, 0.16)
  c.fillText(monthName(review.month, true).toLocaleUpperCase(getLocale()), mid, 268)
  c.fillStyle = '#fff'
  const head = tr('Mein Monat im Gebet')
  let size = 80
  do { font(800, size, -0.03); size -= 2 } while (c.measureText(head).width > w - 150 && size > 40)
  c.fillText(head, mid, 362)

  // Große Zahl
  const num = review.prayers.toLocaleString(getLocale())
  font(800, num.length > 4 ? 220 : 280, -0.05)
  const gold = c.createLinearGradient(0, 430, 0, 680); gold.addColorStop(0, '#FFE3A3'); gold.addColorStop(1, '#FF9F43')
  c.fillStyle = gold; c.fillText(num, mid, 670)
  c.fillStyle = '#fff'; font(700, 52, -0.01)
  c.fillText(review.prayers === 1 ? tr('Gebet') : tr('Gebete'), mid, 752)

  // Kalender: jeder Punkt ein Tag, je heller, desto mehr Gebete
  const month = review.month.slice(0, 7)
  const cells = monthCells({ month, today: `${month}-31`, days: review.daily || [] })
  const step = 88; const rows = Math.ceil(cells.length / 7); const row = rows > 5 ? 62 : 70
  const x0 = mid - step * 3; const y0 = 850
  cells.forEach((d, i) => {
    if (d.empty) return
    const x = x0 + (i % 7) * step; const y = y0 + Math.floor(i / 7) * row; const lv = heatLevel(d.prayers)
    if (lv) {
      const g = c.createRadialGradient(x, y, 0, x, y, 46); g.addColorStop(0, `rgba(255,190,90,${0.2 + lv * 0.12})`); g.addColorStop(1, 'rgba(255,170,70,0)')
      c.fillStyle = g; c.fillRect(x - 46, y - 46, 92, 92)
    }
    c.fillStyle = lv ? ['', '#E98A3A', '#FFB04D', '#FFE0A0'][lv] : 'rgba(255,255,255,.2)'
    c.beginPath(); c.arc(x, y, lv ? 21 : 13, 0, 7); c.fill()
  })

  // Kacheln
  const tiles = reviewTiles(review); const tw = 430; const th = 178; const gap = 24; const ty = 1250
  tiles.forEach(([n, label], i) => {
    const alone = tiles.length % 2 === 1 && i === tiles.length - 1
    const x = alone ? mid - tw / 2 : i % 2 ? mid + gap / 2 : mid - gap / 2 - tw; const y = ty + Math.floor(i / 2) * (th + gap)
    c.fillStyle = 'rgba(255,255,255,.13)'; c.beginPath(); c.roundRect ? c.roundRect(x, y, tw, th, 36) : c.rect(x, y, tw, th); c.fill()
    c.strokeStyle = 'rgba(255,255,255,.18)'; c.lineWidth = 2; c.stroke()
    c.fillStyle = '#fff'; font(800, 74, -0.03); c.fillText(n.toLocaleString(getLocale()), x + tw / 2, y + 84)
    c.fillStyle = 'rgba(255,255,255,.86)'
    let s = 32; let text
    do { font(600, s); text = lines(c, label, tw - 44); s -= 2 } while (text.length > 2 && s > 20)
    if (text.length > 1) { font(600, Math.min(s + 2, 28)); text = lines(c, label, tw - 44) }
    text.forEach((l, k) => c.fillText(l, x + tw / 2, y + (text.length > 1 ? 122 : 138) + k * 34))
  })

  c.fillStyle = 'rgba(255,255,255,.9)'; font(700, 32, 0.01); c.fillText('Oikos Connect', mid, h - 142)
  if ('letterSpacing' in c) c.letterSpacing = '0px'
  return canvas
}
