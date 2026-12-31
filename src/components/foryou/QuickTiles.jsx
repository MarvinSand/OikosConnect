import { Bookmark, ListChecks, Play, Radio } from 'lucide-react'
import { tr, useT } from '../../i18n'

// Schnellzugriff über dem Feed. Jede Kachel lässt sich in „Dein Feed“ ausblenden.
export const QUICK_TILES = [
  { key: 'mode',  icon: Play,       color: '#3FB6EE', get label() { return tr('Gebetsmodus') } },
  { key: 'live',  icon: Radio,      color: '#FF3B30', get label() { return tr('Live beten') } },
  { key: 'lists', icon: ListChecks, color: '#30B158', get label() { return tr('Meine Listen') } },
  { key: 'saved', icon: Bookmark,   color: '#FF9F0A', get label() { return tr('Gemerkt') } },
]

export default function QuickTiles({ off, live = 0, onOpen }) {
  useT()
  const tiles = QUICK_TILES.filter(q => !off.includes(q.key))
  if (!tiles.length) return null
  return (
    <div className="fy-quick" style={{ '--n': tiles.length }}>
      {tiles.map(({ key, icon: Icon, color, label }) => (
        <button key={key} className={`kind fy-tile is-${key}`} style={{ '--k': color }} onClick={() => onOpen(key)}>
          <span className="fy-tile-icon">
            <Icon size={20} strokeWidth={2.3} fill={key === 'mode' ? 'currentColor' : 'none'} aria-hidden />
            {key === 'live' && live > 0 && <i>{live}</i>}
          </span>
          {/* Weiches Trennzeichen: auf schmalen Handys „Gebets-modus“ */}
          <span className="fy-tile-label">{label.replace('Gebetsmodus', 'Gebets\u00ADmodus')}</span>
        </button>
      ))}
    </div>
  )
}
