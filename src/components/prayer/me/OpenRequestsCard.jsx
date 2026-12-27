import { useState } from 'react'
import { Check, ChevronDown, Plus } from 'lucide-react'
import { sinceLabel } from './PeopleCard'
import { categoryEmoji } from '../../../lib/prayerModel'
import { useT } from '../../../i18n'

const PREVIEW = 4

// Offene Anliegen: eigene und die für Menschen aus der Oikos-Map. Haken = erhört.
export default function OpenRequestsCard({ open, today, onOpen, onAnswered, onAdd }) {
  const { t } = useT()
  const [filter, setFilter] = useState('all')
  const [all, setAll] = useState(false)
  const [done, setDone] = useState(() => new Set())
  const mine = open.filter(r => r.kind === 'personal')
  const others = open.filter(r => r.kind === 'oikos')
  const list = filter === 'mine' ? mine : filter === 'others' ? others : open
  const shown = all ? list : list.slice(0, PREVIEW)

  // Haken = erhört; noch einmal tippen nimmt es zurück
  function finish(r) {
    const undo = done.has(r.id)
    setDone(prev => { const next = new Set(prev); if (undo) next.delete(r.id); else next.add(r.id); return next })
    onAnswered(r, !undo)
  }

  const chip = (key, label, n) => (
    <button
      key={key} onClick={() => setFilter(key)} aria-pressed={filter === key}
      style={{
        padding: '6px 12px', borderRadius: 999, border: 'none', cursor: 'pointer', fontFamily: 'var(--font-ui)', fontSize: 13, fontWeight: 600,
        backgroundColor: filter === key ? 'var(--color-accent-light)' : 'var(--color-fill)',
        color: filter === key ? 'var(--color-accent-dark)' : 'var(--color-text-secondary)',
      }}
    >{label} {n}</button>
  )

  return (
    <section className="me-card">
      <div className="me-head">
        <h3 className="me-title">{t('Offene Anliegen')}</h3>
        <button className="me-link" onClick={onAdd}><Plus size={16} /> {t('Hinzufügen')}</button>
      </div>
      {mine.length > 0 && others.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 6 }}>
          {chip('all', t('Alle'), open.length)}
          {chip('mine', t('Meine'), mine.length)}
          {chip('others', t('Für andere'), others.length)}
        </div>
      )}
      {open.length === 0 && <p className="me-sub">{t('Gerade ist kein Anliegen offen. Wofür dürfen wir beten?')}</p>}
      <div className="me-rows">
        {shown.map(r => {
          const isDone = done.has(r.id)
          const meta = [
            r.person_name ? t('für {name}', { name: r.person_name }) : null,
            r.prayed_people > 0 ? (r.prayed_people === 1 ? t('1 betet mit') : t('{n} beten mit', { n: r.prayed_people })) : null,
            r.last_prayed_at ? t('zuletzt {when}', { when: sinceLabel(r.last_prayed_at, today) }) : t('noch nicht gebetet'),
          ].filter(Boolean).join(' · ')
          return (
            <div key={r.id} className="me-row" style={{ opacity: isDone ? 0.6 : 1, transition: 'opacity .3s' }}>
              <span className="me-emoji">{categoryEmoji(r.category) || (r.kind === 'oikos' ? '🧡' : '🙏')}</span>
              <button className="me-row-main" onClick={() => onOpen(r)}>
                <span className="me-row-title">{r.title}</span>
                <span className="me-row-meta">{isDone ? t('Erhört. Gott sei Dank!') : meta}</span>
              </button>
              <button className={`me-check${isDone ? ' done' : ''}`} onClick={() => finish(r)} aria-pressed={isDone} aria-label={t('Als erhört markieren')} title={t('Als erhört markieren')}>
                <Check size={18} strokeWidth={2.6} />
              </button>
            </div>
          )
        })}
      </div>
      {list.length > PREVIEW && (
        <button className="me-link" style={{ marginTop: 12 }} onClick={() => setAll(v => !v)}>
          {all ? t('Weniger anzeigen') : t('Alle {n} anzeigen', { n: list.length })}
          <ChevronDown size={16} style={{ transform: all ? 'rotate(180deg)' : 'none', transition: 'transform .2s' }} />
        </button>
      )}
    </section>
  )
}
