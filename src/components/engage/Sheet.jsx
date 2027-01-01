import BodyPortal from '../common/BodyPortal'
import SheetHandle from '../common/SheetHandle'

// Einheitliches Bottom-Fenster für die Interaktions-Funktionen
// night: Farben des Gebetsmodus (Nachtblau/Gold), siehe prayer/mode/mode.css
// locked: schließt nur über eigene Knöpfe (z. B. während einer Aufnahme)
export default function Sheet({ onClose, label, layer = 10000, maxWidth = 480, padding = '14px 20px', style, night = false, locked = false, children }) {
  return (
    <BodyPortal>
      <div onClick={e => e.stopPropagation()} className={night ? 'pm-night' : undefined} data-theme={night ? 'dark' : undefined} style={{ display: 'contents' }}>
        <div onClick={locked ? undefined : onClose} style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,.5)', zIndex: layer }} />
        <div role="dialog" aria-modal="true" aria-label={label} className="hide-scrollbar" style={{
          position: 'fixed', bottom: 0, left: '50%', transform: 'translateX(-50%)', width: '100%', maxWidth, boxSizing: 'border-box',
          maxHeight: '92dvh', overflowY: 'auto', overscrollBehavior: 'contain', zIndex: layer + 1, padding,
          paddingBottom: 'calc(20px + env(safe-area-inset-bottom, 0px) + var(--keyboard-inset, 0px))',
          backgroundColor: 'var(--color-bg)', color: 'var(--color-text)', borderRadius: '24px 24px 0 0', fontFamily: 'var(--font-ui)',
          animation: 'sheetSlideUp .3s cubic-bezier(.2,.9,.3,1)', ...style,
        }}>
          {locked ? <div style={{ height: 14 }} /> : <SheetHandle onClose={onClose} />}
          {children}
        </div>
      </div>
    </BodyPortal>
  )
}
