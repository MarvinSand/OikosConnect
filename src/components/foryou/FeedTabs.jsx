import { useEffect, useRef } from 'react'
import { PRAYER_KIND } from '../../lib/feedKinds'
import { POSTS_VIEW } from '../../lib/prayerFeedRoute'
import { useT } from '../../i18n'

// Oberste Auswahl des Feeds: Alles | Gebete | Beiträge. Die einzelnen Arten von
// Beiträgen und die Kreise der Gebete stehen eine Ebene tiefer (ChipRow).
export default function FeedTabs({ view, onSelect }) {
  const { t } = useT()
  const active = view === 'all' || view === PRAYER_KIND ? view : POSTS_VIEW
  return (
    <div className="fy-tabs" role="tablist" aria-label={t('Was möchtest du sehen?')}>
      {[['all', t('Alles')], [PRAYER_KIND, t('Gebete')], [POSTS_VIEW, t('Beiträge')]].map(([key, label]) => (
        <button key={key} role="tab" aria-selected={active === key} onClick={() => onSelect(key)}>{label}</button>
      ))}
    </div>
  )
}

// Zweite Ebene: eine Zeile zum Wischen, genau eine Möglichkeit ist gewählt. items: [{ key, label, n? }]
export function ChipRow({ items, active, label, onSelect }) {
  const rowRef = useRef(null)

  // Gewähltes ganz ins Bild holen
  useEffect(() => {
    const row = rowRef.current
    const el = row?.querySelector('[aria-pressed="true"]')
    if (el) row.scrollTo({ left: el.offsetLeft - (row.clientWidth - el.offsetWidth) / 2, behavior: 'smooth' })
  }, [active])

  return (
    <div ref={rowRef} className="fy-chips hide-scrollbar" role="group" aria-label={label}>
      {items.map(x => (
        <button key={x.key} className="fy-chip" aria-pressed={active === x.key} onClick={() => onSelect(x.key)}>
          {x.label}{x.n != null && <small>{x.n}</small>}
        </button>
      ))}
    </div>
  )
}
