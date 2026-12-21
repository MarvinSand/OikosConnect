import BibleReader from './BibleReader'
import ResizeHandle from '../common/ResizeHandle'

// Bibel als Fenster im unteren Teil des Raums: derselbe Reader wie im Bibel-Tab,
// das Meeting bleibt oben sichtbar. Höhe per Ziehgriff frei einstellbar.
export default function StudyPassagePanel({ passage, onExpand, onClose, height, onHeight, maxBottom }) {
  return (
    <div data-no-swipe-back style={{
      flex: `0 0 ${Math.round(height * 100)}%`, minHeight: 0, maxHeight: maxBottom ? `calc(100% - ${maxBottom}px)` : undefined, // Rest bleibt für die Kacheln (Kopf + Leiste ≈ 140 px + Kachelstreifen)
      display: 'flex', flexDirection: 'column', position: 'relative', background: 'var(--color-bg)',
      borderTop: '1px solid #26323f', borderRadius: '16px 16px 0 0', boxShadow: '0 -8px 24px rgba(0,0,0,.35)', overflow: 'hidden',
      color: 'var(--color-text)',
    }}>
      <ResizeHandle onHeight={onHeight} />
      <BibleReader embedded initial={passage} onExpand={onExpand} onClose={onClose} />
    </div>
  )
}
