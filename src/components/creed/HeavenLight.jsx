import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react'
import { canvasDpr, FRAME_GAP, isLite } from '../../lib/perf'

// Der Himmel hinter „Laut bekennen“: Wolken verdecken ein Licht. Mit jeder gesprochenen Zeile
// reißen sie weiter auf, eine Welle geht durch das Bild, und die Worte steigen als Funken zum Licht.
//   open     0…1, wie weit der Himmel offen ist (Anteil der Zeilen)
//   levelRef aktuelle Lautstärke 0…1, das Licht atmet mit der Stimme
//   ref      { word(x, y), line(rect, stark) } in Pixeln des Bildschirms
const TAU = Math.PI * 2
const rand = (a, b) => a + Math.random() * (b - a)
const calm = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

// Weiche Flecken einmal zeichnen und dann nur noch verschieben (billiger als Unschärfe je Bild)
function blob(size, stops) {
  const c = document.createElement('canvas')
  c.width = c.height = size
  const g = c.getContext('2d')
  const r = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  for (const [at, color] of stops) r.addColorStop(at, color)
  g.fillStyle = r
  g.fillRect(0, 0, size, size)
  return c
}
function cloud(rgb, strength) {
  const c = document.createElement('canvas')
  c.width = 320; c.height = 200
  const g = c.getContext('2d')
  for (let i = 0; i < 15; i++) {
    const a = rand(0, TAU), d = Math.sqrt(Math.random())
    const x = 160 + Math.cos(a) * d * 92, y = 100 + Math.sin(a) * d * 40, r = rand(34, 62)
    const f = g.createRadialGradient(x, y, 0, x, y, r)
    f.addColorStop(0, `rgba(${rgb},${strength})`); f.addColorStop(1, `rgba(${rgb},0)`)
    g.fillStyle = f
    g.fillRect(x - r, y - r, r * 2, r * 2)
  }
  return c
}

// Strahlen als weiches Bild: Helligkeit schwankt sanft mit dem Winkel. Zwei davon drehen sich
// gegeneinander, dadurch flimmert das Licht, statt wie ein Rad zu kreisen.
function beams(size, top) {
  const c = document.createElement('canvas')
  c.width = c.height = size
  const g = c.getContext('2d')
  const img = g.createImageData(size, size)
  const waves = Array.from({ length: top }, (_, k) => [k + 2, rand(0, TAU), rand(0.5, 1) / Math.sqrt(1 + k * 0.16)])
  const ring = new Float32Array(2048)
  let max = 0
  for (let i = 0; i < 2048; i++) {
    const a = (i / 2048) * TAU
    let v = 0
    for (const [k, p, s] of waves) v += s * Math.sin(k * a + p)
    ring[i] = Math.max(0, v); max = Math.max(max, v)
  }
  const h = size / 2
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx = x - h + 0.5, dy = y - h + 0.5, d = Math.min(1, Math.hypot(dx, dy) / h)
    const at = ((Math.atan2(dy, dx) / TAU + 1) % 1) * 2048
    const i = at | 0, v = (ring[i] + (ring[(i + 1) % 2048] - ring[i]) * (at - i)) / max
    // Am Rand weich auslaufen, in der Mitte (wo alle Strahlen zusammenlaufen) gleichmäßig
    const core = Math.min(1, d / 0.16), fall = Math.pow(1 - d, 1.55)
    const o = (y * size + x) * 4
    img.data[o] = 255; img.data[o + 1] = 208 + 20 * (1 - d); img.data[o + 2] = 132 + 40 * (1 - d)
    img.data[o + 3] = 255 * fall * (0.2 * (1 - core) + core * Math.pow(v, 1.35))
  }
  g.putImageData(img, 0, 0)
  return c
}

const HeavenLight = forwardRef(function HeavenLight({ open = 0, levelRef, center = 0.15 }, ref) {
  const canvasRef = useRef(null)
  const world = useRef(null)
  const target = useRef(open)
  target.current = open

  useImperativeHandle(ref, () => ({
    word(x, y) {
      const w = world.current
      if (!w || w.still) return
      for (let i = 0; i < (isLite ? 1 : 3); i++) w.spark(x + rand(-14, 14), y + rand(-8, 8), 0.7)
    },
    line(rect, strong = false) {
      const w = world.current
      if (!w || w.still) return
      const box = canvasRef.current.getBoundingClientRect()
      const x = rect.left - box.left, y = rect.top - box.top
      const n = Math.round((isLite ? 18 : 62) * (strong ? 1.6 : 1))
      for (let i = 0; i < n; i++) w.spark(x + Math.random() * rect.width, y + Math.random() * rect.height, 1)
      w.rings.push({ x: x + rect.width / 2, y: y + rect.height / 2, t: 0, strong })
      w.push += strong ? 3.1 : 2.1 // Stoß: der Himmel schwingt auf und bleibt ein Stück weiter offen
      w.flash = Math.min(1, w.flash + (strong ? 0.9 : 0.55))
    },
  }), [])

  useEffect(() => {
    const el = canvasRef.current
    const g = el.getContext('2d')
    const still = calm()
    const dpr = canvasDpr()
    const art = {
      dark: [0, 1, 2].map(() => cloud('10,15,46', 0.6)),
      lit: [0, 1, 2].map(() => cloud('255,178,124', 0.12)),
      rays: [beams(isLite ? 256 : 448, 15), beams(isLite ? 256 : 448, 23)],
      spark: blob(32, [[0, 'rgba(255,255,255,1)'], [0.22, 'rgba(255,238,196,.95)'], [0.5, 'rgba(255,200,104,.38)'], [1, 'rgba(255,190,90,0)']]),
    }
    const w = world.current = { still, open: 0, speed: 0, push: 0, flash: 0, level: 0, rings: [], sparks: [], W: 0, H: 0 }
    const puffs = Array.from({ length: isLite ? 16 : 30 }, (_, i) => {
      const side = i % 2 ? 1 : -1
      return { side, x: Math.pow(Math.random(), 0.8) * 0.62, y: rand(-0.17, 0.2), s: rand(0.75, 1.5), far: rand(0.55, 1.15), k: i % 3, p: rand(0, TAU), v: rand(0.12, 0.3) }
    })
    const dust = still ? [] : Array.from({ length: isLite ? 10 : 26 }, () => ({ x: Math.random(), y: Math.random(), s: rand(2, 6), v: rand(0.008, 0.024), p: rand(0, TAU) }))

    w.spark = (x, y, size) => {
      if (w.sparks.length > 420) return
      w.sparks.push({ x, y, vx: rand(-46, 46), vy: rand(-70, 12), s: rand(2.6, 7) * size, t: 0, life: rand(1.3, 2.4), wait: rand(0, 0.4) })
    }

    function size() {
      const r = el.getBoundingClientRect()
      w.W = r.width; w.H = r.height
      el.width = Math.round(r.width * dpr); el.height = Math.round(r.height * dpr)
    }

    function draw(time, dt) {
      const { W, H } = w
      const cx = W / 2, cy = H * center
      const big = Math.max(W, H)
      const unit = Math.min(W, 620)
      // Feder: folgt dem Ziel, jeder Stoß lässt sie überschwingen
      if (still) w.open = target.current
      else {
        w.speed += ((target.current - w.open) * 9 - w.speed * 4.4 + w.push * 2.2) * dt
        w.open += w.speed * dt
        w.push *= Math.exp(-dt * 9)
        w.flash *= Math.exp(-dt * 2.1)
        w.level += ((levelRef?.current || 0) - w.level) * Math.min(1, dt * 9)
      }
      const o = Math.max(0, Math.min(1.25, w.open))
      const glow = 0.26 + o * 0.5 + Math.max(0, o - 0.9) * 0.5 + w.flash * 0.2 + w.level * 0.1

      g.setTransform(dpr, 0, 0, dpr, 0, 0)
      g.clearRect(0, 0, W, H)
      g.globalCompositeOperation = 'lighter'

      // Himmelslicht
      const R = big * (0.24 + o * 0.44 + w.flash * 0.05) * (1 + w.level * 0.08)
      const f = g.createRadialGradient(0, 0, 0, 0, 0, R)
      f.addColorStop(0, `rgba(255,252,240,${Math.min(1, glow * 1.05)})`)
      f.addColorStop(0.07, `rgba(255,236,190,${Math.min(1, glow * 0.9)})`)
      f.addColorStop(0.2, `rgba(255,196,116,${glow * 0.5})`)
      f.addColorStop(0.42, `rgba(236,136,120,${glow * 0.27})`)
      f.addColorStop(0.7, `rgba(112,88,206,${glow * 0.2})`)
      f.addColorStop(1, 'rgba(50,56,150,0)')
      g.fillStyle = f
      g.save()
      g.translate(cx, cy)
      g.scale(1.18, 0.86) // der Riss ist breiter als hoch
      g.fillRect(-W * 2, -H * 2, W * 4, H * 4)
      g.restore()

      // Strahlen: fallen aus der Öffnung nach unten
      const len = big * (0.72 + o * 0.62)
      art.rays.forEach((img, i) => {
        const t = still ? i : time
        g.globalAlpha = Math.min(1, (0.05 + o * 0.44 + w.flash * 0.28 + w.level * 0.08) * (0.86 + 0.14 * Math.sin(t * 0.5 + i * 2)))
        g.save()
        g.translate(cx, cy)
        g.rotate((i ? -1 : 1) * (still ? 0.4 : time * 0.014))
        g.drawImage(img, -len, -len, len * 2, len * 2)
        g.restore()
      })
      g.globalAlpha = 1

      // Wolken: liegen vor dem Licht und weichen zu beiden Seiten
      for (const p of puffs) {
        const t = still ? 0 : time
        const x = cx + p.side * (p.x * unit + o * p.far * unit * 0.62) + Math.sin(p.p + t * p.v) * 9
        const y = cy + p.y * unit * 1.5 * (1 + o * 0.9) + Math.cos(p.p + t * p.v * 0.8) * 6
        const sw = unit * 0.66 * p.s, sh = sw * 0.625
        g.globalCompositeOperation = 'source-over'
        g.globalAlpha = Math.max(0.3, 1 - o * 0.42)
        g.drawImage(art.dark[p.k], x - sw / 2, y - sh / 2, sw, sh)
        // Zum Licht gewandter Rand
        g.globalCompositeOperation = 'lighter'
        g.globalAlpha = Math.min(1, 0.16 + o * 0.62 + w.flash * 0.5)
        g.drawImage(art.lit[p.k], x - sw / 2 - p.side * sw * 0.11, y - sh / 2 - sh * 0.05, sw, sh)
      }
      g.globalCompositeOperation = 'lighter'

      // Die Öffnung selbst bricht immer durch, auch wenn zufällig eine Wolke davor liegt
      const core = unit * (0.09 + o * 0.05)
      g.globalAlpha = Math.min(0.7, o * 1.3 + w.flash * 0.2)
      g.drawImage(art.spark, cx - core, cy - core, core * 2, core * 2)

      // Staub im Licht
      for (const d of dust) {
        d.y -= d.v * dt
        if (d.y < -0.02) { d.y = 1.02; d.x = Math.random() }
        g.globalAlpha = (0.1 + o * 0.4) * (0.5 + 0.5 * Math.sin(d.p + time * 0.9))
        const x = (d.x + Math.sin(d.p + time * 0.2) * 0.02) * W
        g.drawImage(art.spark, x - d.s, d.y * H - d.s, d.s * 2, d.s * 2)
      }

      // Wellen: laufen von der Zeile durch das ganze Bild
      w.rings = w.rings.filter(r => (r.t += dt) < 1.7)
      for (const r of w.rings) {
        const k = r.t / 1.7, e = 1 - Math.pow(1 - k, 3), fade = Math.pow(1 - k, 1.6)
        const rad = 20 + e * big * 0.95
        for (const [lw, al] of [[r.strong ? 64 : 42, 0.1], [14, 0.16], [2.2, 0.75]]) {
          g.globalAlpha = al * fade
          g.strokeStyle = '#FFDFA0'; g.lineWidth = lw
          g.beginPath(); g.ellipse(r.x, r.y, rad, rad * 0.82, 0, 0, TAU); g.stroke()
        }
      }

      // Funken: lösen sich aus den Worten und werden zum Licht gezogen
      w.sparks = w.sparks.filter(s => {
        if (s.wait > 0) { s.wait -= dt; return true }
        s.t += dt
        const dx = cx - s.x, dy = cy - s.y, d = Math.hypot(dx, dy) || 1
        const pull = 90 + 1150 * Math.min(1, s.t / 1.1)
        s.vx += (dx / d) * pull * dt; s.vy += (dy / d) * pull * dt
        const drag = Math.exp(-dt * 1.3)
        s.vx *= drag; s.vy *= drag
        s.x += s.vx * dt; s.y += s.vy * dt
        if (d < 26) { w.flash = Math.min(1, w.flash + 0.012); return false }
        return s.t < s.life
      })
      for (const s of w.sparks) {
        if (s.wait > 0) continue
        g.globalAlpha = Math.min(1, s.t * 6) * Math.min(1, (s.life - s.t) * 2.2)
        const v = Math.hypot(s.vx, s.vy), l = s.s * (1 + v / 170) // schnelle Funken ziehen einen Schweif
        const k = dpr / (v || 1)
        g.setTransform(s.vx * k, s.vy * k, -s.vy * k, s.vx * k, s.x * dpr, s.y * dpr)
        g.drawImage(art.spark, -l, -s.s, l * 2, s.s * 2)
      }
      g.setTransform(dpr, 0, 0, dpr, 0, 0)
      g.globalAlpha = 1
      g.globalCompositeOperation = 'source-over'
    }

    size()
    const ro = new ResizeObserver(() => { size(); if (still) draw(0, 0) })
    ro.observe(el)
    w.redraw = () => draw(0, 0)
    if (still) { draw(0, 0); return () => ro.disconnect() }

    let raf, last = performance.now(), shown = 0
    const loop = now => {
      raf = requestAnimationFrame(loop)
      if (now - shown < FRAME_GAP || document.hidden) return
      shown = now
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      draw(now / 1000, dt)
    }
    raf = requestAnimationFrame(loop)
    return () => { cancelAnimationFrame(raf); ro.disconnect(); world.current = null }
  }, [center]) // eslint-disable-line

  // „Bewegung reduzieren“: kein Ablauf, nur der neue Stand
  useEffect(() => { if (world.current?.still) world.current.redraw() }, [open])

  return <canvas ref={canvasRef} aria-hidden="true" className="cs-sky" />
})

export default HeavenLight
