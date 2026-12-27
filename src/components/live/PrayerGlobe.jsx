import { useEffect, useRef } from 'react'
import { LAND_E, LAND_W, LINES, toXYZ } from '../../lib/globeGeo'
import { canvasDpr, isLite } from '../../lib/perf'

// Nächtliche Erde des Live-Gebets: Jede Person, die mitbetet und auf der Weltkarte
// sichtbar ist, leuchtet als goldenes Licht an ihrem ungefähren Ort (serverseitig auf
// 0,1° gerundet). Alle anderen kreisen als Sterne um die Kugel. Ein „Amen“ steigt als
// Funke auf.
//
//   people    [{ id, lat?, lng? }]
//   stageRef  Element, in dem die Kugel sitzt (darf vom Inhalt überdeckt werden)
//   apiRef    erhält { amen(userId), wave() }
const D2R = Math.PI / 180
const TAU = Math.PI * 2
const FRAME = isLite ? 50 : 30
const ease = x => 1 - (1 - x) ** 3
const hash = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return (h >>> 0) / 4294967296 }

function glowSprite(rgb) {
  const c = document.createElement('canvas'); c.width = c.height = 96
  const k = c.getContext('2d'); const g = k.createRadialGradient(48, 48, 0, 48, 48, 48)
  g.addColorStop(0, `rgba(${rgb},.95)`); g.addColorStop(0.16, `rgba(${rgb},.55)`); g.addColorStop(0.45, `rgba(${rgb},.14)`); g.addColorStop(1, `rgba(${rgb},0)`)
  k.fillStyle = g; k.fillRect(0, 0, 96, 96)
  return c
}

export default function PrayerGlobe({ people, stageRef, apiRef }) {
  const ref = useRef(null)
  const lights = useRef([])
  const redraw = useRef(() => {})

  // Personen → Lichter. Wer am selben Ort betet, steht leicht versetzt.
  useEffect(() => {
    const old = new Map(lights.current.map(l => [l.id, l]))
    const seen = new Map()
    lights.current = people.map(p => {
      const h = hash(p.id); const base = old.get(p.id)
      const l = { id: p.id, h, born: base?.born ?? performance.now() }
      if (p.lat == null) return { ...l, orbit: true }
      const key = `${Math.round(p.lat)}:${Math.round(p.lng)}`; const n = seen.get(key) || 0; seen.set(key, n + 1)
      const a = h * TAU + n * 2.4; const d = n ? 0.7 * Math.sqrt(n) : 0
      return { ...l, v: toXYZ(p.lat + Math.sin(a) * d, p.lng + Math.cos(a) * d * 1.4) }
    })
    redraw.current()
  }, [people])

  useEffect(() => {
    const canvas = ref.current; const c = canvas.getContext('2d')
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const gold = glowSprite('255,205,110'); const white = glowSprite('255,246,220')
    let W = 0; let H = 0; let cx = 0; let cy = 0; let R = 100; let sky = null
    let raf = 0; let last = 0
    const sparks = []; const waves = []
    const p = [0, 0, 0]
    let sa = 0; let ca = 1; let sb = 0; let cb = 1
    const turn = (x, y, z) => { // Drehung um die Achse, dann Neigung
      const x1 = x * ca - z * sa; const z1 = x * sa + z * ca
      p[0] = x1; p[1] = y * cb - z1 * sb; p[2] = y * sb + z1 * cb
    }

    function layout() {
      const dpr = canvasDpr(); const box = canvas.getBoundingClientRect(); const stage = stageRef.current?.getBoundingClientRect()
      W = box.width; H = box.height
      if (!W || !stage) return
      canvas.width = W * dpr; canvas.height = H * dpr
      c.setTransform(dpr, 0, 0, dpr, 0, 0)
      R = Math.min(stage.width * 0.46, Math.max(stage.height * 0.66, 120), 330)
      cx = stage.left - box.left + stage.width / 2
      cy = stage.top - box.top + Math.max(stage.height * 0.5, 0) + R * 0.2
      // Sternenhimmel einmal malen
      sky = document.createElement('canvas'); sky.width = W * dpr; sky.height = H * dpr
      const k = sky.getContext('2d'); k.scale(dpr, dpr)
      let s = 7; const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647 }
      for (let i = 0; i < (W * H) / 2600; i++) {
        k.globalAlpha = 0.12 + r() * 0.6 * (1 - 0.5 * r()); k.fillStyle = r() > 0.8 ? '#FFE2B0' : '#DCE7FF'
        k.beginPath(); k.arc(r() * W, r() * H, 0.4 + r() ** 4 * 1.3, 0, TAU); k.fill()
      }
    }

    function dots(land, skipEu, size) {
      const { xyz, eu, n } = land
      const bins = [[], [], [], []]
      for (let i = 0; i < n; i++) {
        if (skipEu && eu[i]) continue
        const j = i * 3; turn(xyz[j], xyz[j + 1], xyz[j + 2])
        if (p[2] < 0.04) continue
        bins[Math.min(3, (p[2] * 4) | 0)].push(cx + p[0] * R, cy - p[1] * R)
      }
      bins.forEach((b, i) => {
        c.fillStyle = `rgba(150,184,255,${0.16 + i * 0.13})`; const s = size * (0.7 + i * 0.12)
        for (let k = 0; k < b.length; k += 2) c.fillRect(b[k] - s / 2, b[k + 1] - s / 2, s, s)
      })
    }
    function lines(set, color) {
      const { xyz, starts } = set
      c.strokeStyle = color; c.lineWidth = 0.7; c.beginPath()
      for (let l = 0; l < starts.length - 1; l++) {
        let pen = false
        for (let i = starts[l]; i < starts[l + 1]; i++) {
          const j = i * 3; turn(xyz[j], xyz[j + 1], xyz[j + 2])
          if (p[2] < 0.08) { pen = false; continue }
          const x = cx + p[0] * R; const y = cy - p[1] * R
          if (pen) c.lineTo(x, y); else { c.moveTo(x, y); pen = true }
        }
      }
      c.stroke()
    }
    const sprite = (img, x, y, r, a) => { c.globalAlpha = a; c.drawImage(img, x - r, y - r, r * 2, r * 2) }

    // Licht einer Person auf dem Bildschirm (null = Rückseite)
    function place(l, t) {
      if (l.orbit) {
        const a = l.h * TAU + t * (0.02 + l.h * 0.02); const d = R * (1.13 + ((l.h * 7) % 1) * 0.2)
        return [cx + Math.cos(a) * d, cy + Math.sin(a) * d * 0.96, 0.75]
      }
      turn(l.v[0], l.v[1], l.v[2])
      return p[2] < 0.06 ? null : [cx + p[0] * R * 1.005, cy - p[1] * R * 1.005, 0.45 + p[2] * 0.55]
    }

    function draw(now) {
      if (!sky) return
      const t = now / 1000
      // Europa bleibt im Blick: die Kugel wiegt sich, statt sich wegzudrehen
      const lon = (13 + (calm ? 0 : Math.sin(t / 17) * 24)) * D2R; const lat = (25 + (calm ? 0 : Math.sin(t / 23) * 5)) * D2R
      sa = Math.sin(lon); ca = Math.cos(lon); sb = Math.sin(lat); cb = Math.cos(lat)
      c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; c.clearRect(0, 0, W, H)
      c.drawImage(sky, 0, 0, W, H)

      // Atmosphäre und Kugel
      let g = c.createRadialGradient(cx, cy, R * 0.96, cx, cy, R * 1.34)
      g.addColorStop(0, 'rgba(98,150,255,.50)'); g.addColorStop(0.22, 'rgba(84,132,255,.20)'); g.addColorStop(1, 'rgba(60,90,220,0)')
      c.fillStyle = g; c.beginPath(); c.arc(cx, cy, R * 1.34, 0, TAU); c.fill()
      g = c.createRadialGradient(cx - R * 0.35, cy - R * 0.5, R * 0.1, cx, cy, R)
      g.addColorStop(0, '#152A6B'); g.addColorStop(0.6, '#0A1540'); g.addColorStop(1, '#060B26')
      c.fillStyle = g; c.beginPath(); c.arc(cx, cy, R, 0, TAU); c.fill()
      dots(LAND_W, !isLite, isLite ? 2 : 1.9)
      if (!isLite) { dots(LAND_E, false, 1.15); lines(LINES.coastEu, 'rgba(160,196,255,.30)') }
      // Morgenlicht am Rand
      g = c.createLinearGradient(cx - R, cy - R, cx + R * 0.5, cy + R * 0.2)
      g.addColorStop(0, 'rgba(255,196,110,.95)'); g.addColorStop(0.45, 'rgba(255,170,120,.35)'); g.addColorStop(1, 'rgba(120,160,255,.10)')
      c.strokeStyle = g; c.lineWidth = 1.6; c.beginPath(); c.arc(cx, cy, R + 0.5, 0, TAU); c.stroke()

      // Verbundene Lichter
      c.globalCompositeOperation = 'lighter'
      const pts = lights.current.map(l => ({ l, at: place(l, t) })).filter(x => x.at)
      const ground = pts.filter(x => !x.l.orbit)
      c.lineWidth = 0.9
      for (let i = 1; i < Math.min(ground.length, 26); i++) {
        let b = null; let best = 1e9
        for (let j = 0; j < i; j++) { const d = Math.hypot(ground[i].at[0] - ground[j].at[0], ground[i].at[1] - ground[j].at[1]); if (d < best) { best = d; b = ground[j] } }
        const [x1, y1] = ground[i].at; const [x2, y2] = b.at; const mx = (x1 + x2) / 2; const my = (y1 + y2) / 2
        const out = 1 + Math.min(0.5, best / R / 2.2); const qx = cx + (mx - cx) * out; const qy = cy + (my - cy) * out
        c.globalAlpha = 0.26; c.strokeStyle = '#FFCF7A'; c.beginPath(); c.moveTo(x1, y1); c.quadraticCurveTo(qx, qy, x2, y2); c.stroke()
        if (!calm && best > 14) { // wanderndes Licht
          const u = (t * 0.22 + ground[i].l.h) % 1; const v = 1 - u
          sprite(gold, v * v * x1 + 2 * v * u * qx + u * u * x2, v * v * y1 + 2 * v * u * qy + u * u * y2, 5, 0.8 * Math.sin(u * Math.PI))
        }
      }
      const k = Math.max(0.8, Math.min(1.25, R / 190))
      for (const { l, at: [x, y, a] } of pts) {
        const beat = calm ? 0.6 : 0.5 + 0.5 * Math.sin(t * 1.5 + l.h * 20); const born = Math.min(1, (now - l.born) / 900)
        const r = (l.orbit ? 9 : 17) * k * (0.82 + beat * 0.28) * ease(born)
        sprite(gold, x, y, r, a * (l.orbit ? 0.75 : 0.95)); sprite(white, x, y, r * 0.36, a)
        if (born < 1) { c.globalAlpha = 1 - born; c.strokeStyle = '#FFE2A3'; c.lineWidth = 1.5; c.beginPath(); c.arc(x, y, 6 + born * 34, 0, TAU); c.stroke() }
      }

      // Welle beim Wechsel des Anliegens
      for (let i = waves.length - 1; i >= 0; i--) {
        const u = (now - waves[i]) / 1700
        if (u >= 1) { waves.splice(i, 1); continue }
        c.globalAlpha = (1 - u) * 0.6; c.strokeStyle = '#FFD58A'; c.lineWidth = 2.4 * (1 - u) + 0.4
        c.beginPath(); c.arc(cx, cy, R * (0.2 + ease(u) * 1.25), 0, TAU); c.stroke()
      }
      // Aufsteigende Gebete
      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i]; const u = (now - s.t) / s.life
        if (u < 0) continue
        if (u >= 1) { sparks.splice(i, 1); continue }
        const e = ease(u); const x = s.x + s.dx * e + Math.sin(u * 7 + s.w) * 5; const y = s.y - s.up * e
        sprite(gold, x, y, s.r * (1 - u * 0.4), (1 - u) * 0.95); sprite(white, x, y, s.r * 0.35, (1 - u))
      }
      c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'
    }

    function loop(now) {
      raf = requestAnimationFrame(loop)
      if (now - last < FRAME) return
      last = now; draw(now)
    }
    const start = () => { cancelAnimationFrame(raf); if (calm) draw(performance.now()); else if (!document.hidden) raf = requestAnimationFrame(loop) }
    redraw.current = () => { if (calm) draw(performance.now()) }
    apiRef.current = {
      amen(id) {
        if (calm) return
        const now = performance.now(); const l = lights.current.find(x => x.id === id); const at = l && place(l, now / 1000)
        const [x, y] = at || [cx + (Math.random() - 0.5) * R, cy + R * 0.5]
        for (let i = 0; i < 7; i++) sparks.push({ t: now + i * 70, x, y, dx: (Math.random() - 0.5) * 60, up: R * (0.8 + Math.random() * 0.8), w: Math.random() * 6, r: 7 + Math.random() * 7, life: 1700 + Math.random() * 900 })
        if (l) l.born = now - 300
      },
      wave() { if (!calm) waves.push(performance.now()) },
    }
    layout(); start()
    const ro = new ResizeObserver(() => { layout(); redraw.current() })
    ro.observe(canvas); if (stageRef.current) ro.observe(stageRef.current)
    const vis = () => { if (document.hidden) cancelAnimationFrame(raf); else start() }
    document.addEventListener('visibilitychange', vis)
    return () => { cancelAnimationFrame(raf); ro.disconnect(); document.removeEventListener('visibilitychange', vis); apiRef.current = null; redraw.current = () => {} }
  }, [stageRef, apiRef])

  return <canvas ref={ref} aria-hidden="true" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }} />
}
