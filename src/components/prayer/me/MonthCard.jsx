import { useMemo, useState } from 'react'
import { ChevronRight, Sparkles } from 'lucide-react'
import { heatLevel, monthCells, toDate, weekdayNames } from '../../../lib/prayerDays'
import { getLocale, useT, tr } from '../../../i18n'

export function minutesLabel(seconds) {
  const m = Math.round((seconds || 0) / 60)
  return m < 60 ? tr('{n} Min.', { n: m }) : tr('{n} Std.', { n: (m / 60).toLocaleString(getLocale(), { maximumFractionDigits: 1 }) })
}

// Monat als Kalender (dunkler = mehr Gebete). Tippen zeigt den Tag, darunter die Summen.
export default function MonthCard({ data, onReview, onStats }) {
  const { t } = useT()
  const { today, days, month } = data
  const key = today.slice(0, 7)
  const cells = useMemo(() => monthCells({ month: key, today, days }), [key, today, days])
  const [sel, setSel] = useState(null)
  const picked = cells.find(c => c.key === sel)
  const title = toDate(today).toLocaleDateString(getLocale(), { month: 'long' })

  return (
    <section className="me-card">
      <div className="me-head">
        <h3 className="me-title">{t('Dein {monat}', { monat: title })}</h3>
        <button className="me-link" onClick={onStats}>{t('Statistik')} <ChevronRight size={16} /></button>
      </div>
      <div className="me-cal">
        {weekdayNames().map(n => <span key={n} className="me-cal-head">{n}</span>)}
        {cells.map(c => c.empty ? <span key={c.key} /> : (
          <button
            key={c.key} disabled={c.future} onClick={() => setSel(s => (s === c.key ? null : c.key))}
            className={`me-cell h${heatLevel(c.prayers)}${c.future ? ' future' : ''}${c.isToday ? ' today' : ''}${sel === c.key ? ' sel' : ''}`}
            aria-label={`${toDate(c.day).toLocaleDateString(getLocale(), { day: 'numeric', month: 'long' })}: ${c.prayers === 1 ? t('1 Gebet') : t('{n} Gebete', { n: c.prayers })}`}
          >{c.num}</button>
        ))}
      </div>
      <p className="me-sub" style={{ marginTop: 10, minHeight: 19 }}>
        {picked
          ? <><strong style={{ color: 'var(--color-text)' }}>{toDate(picked.day).toLocaleDateString(getLocale(), { weekday: 'long', day: 'numeric', month: 'long' })}</strong>{': '}
            {picked.prayers === 1 ? t('1 Gebet') : t('{n} Gebete', { n: picked.prayers })}{picked.seconds >= 60 && ` · ${minutesLabel(picked.seconds)}`}</>
          : <span className="me-legend">{t('weniger')} <i className="me-cell h0" /><i className="me-cell h1" /><i className="me-cell h2" /><i className="me-cell h3" /> {t('mehr Gebete')}</span>}
      </p>
      <div className="me-nums">
        <div className="me-num"><b>{month.prayers}</b><span>{t('Gebete')}</span></div>
        <div className="me-num"><b>{Math.round(month.seconds / 60)}</b><span>{t('Minuten')}</span></div>
        <div className="me-num"><b>{month.people}</b><span>{t('Menschen')}</span></div>
        <div className="me-num"><b>{month.answered}</b><span>{t('erhört')}</span></div>
      </div>
      <button className="me-btn review" onClick={onReview}><Sparkles size={17} /> {t('Monatsrückblick ansehen')}</button>
    </section>
  )
}
