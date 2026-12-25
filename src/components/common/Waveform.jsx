import { forwardRef, memo, useEffect, useRef } from 'react'

const Bars = memo(function Bars({ peaks, color }) {
  return (
    <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
      {peaks.map((p, i) => (
        <span key={i} style={{ width: 2.5, flexShrink: 0, height: `${Math.max(10, p * 100)}%`, borderRadius: 2, backgroundColor: color, transition: 'height .35s cubic-bezier(.16,1,.3,1)' }} />
      ))}
    </div>
  )
})

// Balken-Wellenform einer fertigen Aufnahme. Der gehörte Teil liegt als zweite,
// farbige Ebene darüber und wird nur zugeschnitten. Der Fortschritt kommt über die
// CSS-Variable --p (0–100%) am Element: so läuft er mit 60 fps ohne neues Rendern.
export const Waveform = forwardRef(function Waveform({ peaks, color, muted, height = 28, showThumb = true }, ref) {
  return (
    <div ref={ref} aria-hidden style={{ position: 'relative', height, width: '100%' }}>
      <Bars peaks={peaks} color={muted} />
      <div style={{ position: 'absolute', inset: '0 -3px', padding: '0 3px', clipPath: 'inset(0 calc(100% - var(--p, 0%)) 0 0)' }}>
        <div style={{ position: 'relative', height: '100%' }}><Bars peaks={peaks} color={color} /></div>
      </div>
      {showThumb && (
        <span style={{ position: 'absolute', top: '50%', left: 'var(--p, 0%)', width: 12, height: 12, margin: '-6px 0 0 -6px', borderRadius: '50%', backgroundColor: color, boxShadow: '0 1px 3px rgba(0,0,0,.3)' }} />
      )}
    </div>
  )
})

// Laufende Aufnahme: neue Balken kommen rechts dazu und wandern nach links.
export function LiveWaveform({ levelsRef, color = 'var(--color-text)', height = 28 }) {
  const ref = useRef(null)
  useEffect(() => {
    const cv = ref.current
    const ctx = cv.getContext('2d')
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const fill = getComputedStyle(cv).color
    const BAR = 2.5, STEP = 5
    let raf
    const draw = () => {
      raf = requestAnimationFrame(draw)
      const w = cv.clientWidth, h = cv.clientHeight
      if (!w) return
      if (cv.width !== Math.round(w * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr) }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, w, h)
      ctx.fillStyle = fill
      const levels = levelsRef.current
      const n = Math.floor(w / STEP)
      for (let i = 0; i < n; i++) {
        const v = levels[levels.length - 1 - i]
        const x = w - (i + 1) * STEP
        const bh = v == null ? BAR : Math.max(BAR, Math.pow(v, 0.7) * h)
        ctx.globalAlpha = v == null ? 0.25 : Math.min(1, (x + 24) / 48)
        ctx.beginPath()
        if (ctx.roundRect) ctx.roundRect(x, (h - bh) / 2, BAR, bh, BAR / 2)
        else ctx.rect(x, (h - bh) / 2, BAR, bh)
        ctx.fill()
      }
    }
    draw()
    return () => cancelAnimationFrame(raf)
  }, [levelsRef])
  return <canvas ref={ref} aria-hidden style={{ display: 'block', width: '100%', height, color }} />
}
