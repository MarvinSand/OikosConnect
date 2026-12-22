import { useRef } from 'react'

// Ziehgriff am oberen Rand eines unteren Fensters. Meldet die Höhe als Anteil (min–max)
// der Höhe des Eltern-Containers (nächster Vorfahre mit data-resize-parent).
// Berechnet wird aus der echten Unterkante des Fensters (data-resize-panel) und dem Punkt,
// an dem der Griff angefasst wurde – so bleibt der Zeiger beim Ziehen exakt auf dem Griff
// (auch wenn unter dem Fenster noch eine Leiste liegt oder das Fenster begrenzt wird).
// `reserve`: Pixel, die dem Rest (z. B. den Kacheln) mindestens bleiben müssen.
export default function ResizeHandle({ onHeight, min = 0.12, max = 0.92, reserve = 0 }) {
  const ref = useRef(null)
  function start(e) {
    const el = ref.current
    const parent = el?.closest('[data-resize-parent]')
    if (!el || !parent) return
    e.preventDefault()
    const panel = el.closest('[data-resize-panel]') || parent
    const grab = e.clientY - panel.getBoundingClientRect().top // Abstand Zeiger ↔ Oberkante des Fensters
    const parentH = parent.getBoundingClientRect().height
    const maxFrac = Math.min(max, Math.max(min, (parentH - reserve) / parentH))
    try { el.setPointerCapture(e.pointerId) } catch { /* ignorieren */ }
    let raf = 0
    let lastY = e.clientY
    const apply = () => {
      raf = 0
      const bottom = panel.getBoundingClientRect().bottom // ändert sich nicht, solange nur die Höhe wächst
      const h = bottom - (lastY - grab)
      onHeight(Math.min(maxFrac, Math.max(min, h / parentH)))
    }
    const move = ev => { lastY = ev.clientY; if (!raf) raf = requestAnimationFrame(apply) }
    const end = () => {
      if (raf) cancelAnimationFrame(raf)
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', end)
      el.removeEventListener('pointercancel', end)
      try { el.releasePointerCapture(e.pointerId) } catch { /* ignorieren */ }
    }
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', end)
    el.addEventListener('pointercancel', end)
  }
  return (
    <div ref={ref} onPointerDown={start} role="separator" aria-orientation="horizontal"
      style={{ flexShrink: 0, height: 26, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'row-resize', touchAction: 'none', zIndex: 5 }}>
      <div style={{ width: 44, height: 5, borderRadius: 3, background: 'var(--color-border, #8884)' }} />
    </div>
  )
}
