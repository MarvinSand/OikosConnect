// Kleine Animation an einem Knopf: Herzen, Gebetslicht, „Amen“. Die Teilchen
// hängen am <body> (Karten mit overflow: hidden schneiden sie nicht ab) und
// räumen sich selbst weg. Bei „Bewegung reduzieren“ passiert nichts.
const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

const rand = (a, b) => a + Math.random() * (b - a)

function add(host, css, text) {
  const el = document.createElement('span')
  el.style.cssText = `position:absolute;left:0;top:0;will-change:transform,opacity;${css}`
  if (text) el.textContent = text
  host.appendChild(el)
  return el
}

// Teilchen fliegt vom Mittelpunkt zu (dx, dy) und verblasst
function fly(el, dx, dy, { duration = 900, delay = 0, from = 0.3, to = 1, spin = 0, arc = 0 } = {}) {
  const at = (x, y, s, r) => `translate(-50%,-50%) translate(${x}px,${y}px) scale(${s}) rotate(${r}deg)`
  return el.animate([
    { transform: at(0, 0, from, 0), opacity: 0 },
    { transform: at(dx * 0.45, dy * 0.6 - arc, to * 1.1, spin * 0.5), opacity: 1, offset: 0.28 },
    { transform: at(dx, dy, to * 0.7, spin), opacity: 0 },
  ], { duration, delay, easing: 'cubic-bezier(.16,.75,.35,1)', fill: 'both' })
}

function ring(host, color, size = 74) {
  add(host, `width:${size}px;height:${size}px;border-radius:50%;border:2.5px solid ${color};box-sizing:border-box`).animate([
    { transform: 'translate(-50%,-50%) scale(.25)', opacity: 0.9 },
    { transform: 'translate(-50%,-50%) scale(1)', opacity: 0 },
  ], { duration: 520, easing: 'ease-out', fill: 'both' })
}

const spark = (host, color, size) =>
  add(host, `width:${size}px;height:${size}px;border-radius:50%;background:${color};box-shadow:0 0 ${size * 2}px ${color}`)

const KINDS = {
  heart(host) {
    ring(host, '#E0245E', 60)
    for (let i = 0; i < 9; i++) {
      const a = -Math.PI / 2 + rand(-1.35, 1.35)
      const d = rand(34, 70)
      fly(add(host, `font-size:${rand(11, 20)}px;line-height:1`, i % 3 ? '❤️' : '💗'), Math.cos(a) * d, Math.sin(a) * d, { duration: rand(700, 1050), delay: i * 14, spin: rand(-30, 30) })
    }
  },
  // Gebet: warmes Licht steigt nach oben, die Hände schweben mit
  prayer(host) {
    add(host, 'width:120px;height:120px;border-radius:50%;background:radial-gradient(circle,rgba(255,206,92,.6),rgba(255,206,92,0) 65%)').animate([
      { transform: 'translate(-50%,-50%) scale(.3)', opacity: 0 }, { opacity: 1, offset: 0.3 }, { transform: 'translate(-50%,-62%) scale(1.15)', opacity: 0 },
    ], { duration: 1000, easing: 'ease-out', fill: 'both' })
    fly(add(host, 'font-size:26px;line-height:1', '🙏'), 0, -64, { duration: 1150, to: 1.15 })
    for (let i = 0; i < 14; i++) fly(spark(host, i % 3 ? '#FFCE5C' : '#FFF2C9', rand(3, 6)), rand(-34, 34), rand(-96, -38), { duration: rand(850, 1350), delay: rand(0, 220) })
  },
  amen(host) {
    ring(host, '#5AC8FA', 84)
    fly(add(host, 'font:800 19px var(--font-ui);letter-spacing:-.01em;white-space:nowrap;color:#5AC8FA;text-shadow:0 1px 10px rgba(90,200,250,.65)', 'Amen!'), 0, -58, { duration: 1200, to: 1.2, spin: rand(-7, 7) })
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + rand(-0.15, 0.15)
      const d = rand(30, 58)
      fly(spark(host, ['#5AC8FA', '#FFD60A', '#FFFFFF', '#30D158'][i % 4], rand(3, 5.5)), Math.cos(a) * d, Math.sin(a) * d, { duration: rand(600, 950) })
    }
  },
}

export function burst(el, kind = 'heart') {
  if (!el?.getBoundingClientRect || !el.animate || reduced()) return
  const r = el.getBoundingClientRect()
  const host = document.createElement('div')
  host.setAttribute('aria-hidden', 'true')
  host.style.cssText = `position:fixed;left:${r.left + r.width / 2}px;top:${r.top + r.height / 2}px;width:0;height:0;pointer-events:none;z-index:100000`
  document.body.appendChild(host)
  ;(KINDS[kind] || KINDS.heart)(host)
  setTimeout(() => host.remove(), 1700)
}
