import { useEffect, useRef } from 'react'
import { attachSheetDrag } from '../../lib/sheetDrag'

// Griff-Balken oben in jedem Bottom-Sheet. Er macht das ganze Sheet ziehbar:
// Es folgt dem Finger nach unten, schließt ab einer gewissen Strecke oder bei
// schnellem Wisch und federt sonst zurück (Details in lib/sheetDrag.js).
// Einfach als erstes Element ins Sheet setzen – mehr ist nicht nötig.
//   onClose   schließt das Fenster (wie der Klick auf die Abdunklung)
//   onExpand  optional: am Griff nach oben gezogen
//   margin    Außenabstand des Balkens
//   color     nur für Fenster mit eigener Farbwelt (z. B. Videoraum)
export default function SheetHandle({ onClose, onExpand, margin = '0 auto 14px', color = 'var(--color-sheet-handle)' }) {
  const ref = useRef(null)
  const handlers = useRef({})
  handlers.current = { onClose, onExpand }

  useEffect(() => attachSheetDrag(ref.current, () => handlers.current), [])

  return (
    <div ref={ref} aria-hidden="true" style={{ position: 'relative', width: 36, height: 4, margin, flexShrink: 0, touchAction: 'none', cursor: 'grab' }}>
      {/* Größere Greiffläche als der sichtbare Balken */}
      <div style={{ position: 'absolute', inset: '-16px -90px -12px' }} />
      <div style={{ height: '100%', borderRadius: 2, backgroundColor: color }} />
    </div>
  )
}
