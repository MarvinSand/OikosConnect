import { useEffect, useRef } from 'react'
import { Layers } from 'lucide-react'
import { FEED_KINDS } from '../../lib/feedKinds'
import { useT } from '../../i18n'

// Leiste oben im Feed: „Für dich“ (alles) und je Art eine farbige Pille.
// Ausgeblendete Arten fehlen, die gerade offene bleibt immer stehen.
export default function KindPills({ active, off, onSelect }) {
  const { t } = useT()
  const rowRef = useRef(null)
  const kinds = FEED_KINDS.filter(k => !off.includes(k.key) || k.key === active)

  // Gewählte Pille ganz ins Bild holen
  useEffect(() => {
    const row = rowRef.current
    const el = row?.querySelector('[aria-selected="true"]')
    if (el) row.scrollTo({ left: el.offsetLeft - (row.clientWidth - el.offsetWidth) / 2, behavior: 'smooth' })
  }, [active])

  const pill = (key, Icon, label, color) => (
    <button
      key={key} role="tab" aria-selected={active === key} onClick={() => onSelect(key)}
      className={'kind fy-pill' + (key === 'all' ? ' is-all' : '')} style={{ '--k': color }}
    >
      <Icon size={16} strokeWidth={2.3} aria-hidden />{label}
    </button>
  )

  return (
    <div ref={rowRef} role="tablist" aria-label={t('Was möchtest du sehen?')} className="fy-pills hide-scrollbar">
      {pill('all', Layers, t('Für dich'), 'var(--color-accent)')}
      {kinds.map(k => pill(k.key, k.icon, k.label, k.color))}
    </div>
  )
}
