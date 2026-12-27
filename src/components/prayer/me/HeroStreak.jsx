import { Check, Play, Shield, Trophy } from 'lucide-react'
import StreakFlame from './StreakFlame'
import { weekStates, weekdayNames } from '../../../lib/prayerDays'
import { useT } from '../../../i18n'

const EMBERS = [['-10px', '0s'], ['9px', '.7s'], ['-3px', '1.4s'], ['14px', '2.1s']]

export function WeekDots({ today, days, bridged }) {
  const { t } = useT()
  const names = weekdayNames()
  const week = weekStates({ today, days, bridged })
  const solid = s => s === 'done' || s === 'bridged'
  const label = { done: t('gebetet'), bridged: t('Schutztag'), open: t('heute noch offen'), missed: t('nicht gebetet'), future: '' }
  return (
    <div className="me-week">
      {week.map((d, i) => {
        const l = i > 0 && solid(d.state) && solid(week[i - 1].state)
        const r = i < 6 && solid(d.state) && solid(week[i + 1].state)
        return (
          <div key={d.day} className={`me-day${d.isToday ? ' is-today' : ''}${l ? ' link-l' : ''}${r ? ' link-r' : ''}`} aria-label={`${names[i]}: ${label[d.state]}`}>
            <span className="me-day-name">{names[i]}</span>
            <span className="me-day-band">
              <span className={`me-dot ${d.state}`}>
                {d.state === 'done' && <Check size={17} strokeWidth={3.2} />}
                {d.state === 'bridged' && <Shield size={15} strokeWidth={2.4} />}
              </span>
            </span>
          </div>
        )
      })}
    </div>
  )
}

// Oberste Karte: Flamme, Tage in Folge, Woche, „Jetzt beten“ und Live-Gebet
export default function HeroStreak({ data, live = 0, onPray, onLive }) {
  const { t } = useT()
  const { streak, today, days } = data
  const n = streak.current
  const hint = streak.prayed_today
    ? t('Heute schon gebetet. Weiter so!')
    : n > 0 ? t('Bete heute, dann geht deine Serie weiter.') : t('Bete heute und starte deine Serie.')

  return (
    <section className="me-card me-hero">
      <div className="me-hero-top">
        <div className="me-flame">
          <StreakFlame size="100%" lit={streak.prayed_today} />
          {streak.prayed_today && EMBERS.map(([dx, delay]) => <i key={dx} className="me-ember" style={{ '--dx': dx, animationDelay: delay }} />)}
        </div>
        <div style={{ minWidth: 0 }}>
          <p className="me-days">{n}</p>
          <p className="me-days-label">{n === 1 ? t('Tag in Folge') : t('Tage in Folge')}</p>
          <p className="me-hero-hint">{hint}</p>
        </div>
      </div>

      <WeekDots today={today} days={days} bridged={streak.bridged} />

      <div className="me-facts">
        <span><Trophy size={15} color="var(--me-gold)" /> {t('Längste Serie')} <strong>{streak.longest}</strong></span>
        <span title={t('Ein verpasster Tag pro Woche beendet deine Serie nicht.')}>
          <Shield size={15} color="var(--color-accent-dark)" />
          {streak.freeze_left > 0 ? t('Schutztag diese Woche frei') : t('Schutztag diese Woche genutzt')}
        </span>
      </div>

      <div className="me-actions">
        <button className="me-btn" onClick={onPray}><Play size={17} fill="currentColor" /> {t('Jetzt beten')}</button>
        <button className="me-btn night" onClick={onLive}>
          <span className="live-dot" />
          <span style={{ minWidth: 0, textAlign: 'left', lineHeight: 1.2 }}>
            {t('Live-Gebet')}
            {live > 0 && <small>{live === 1 ? t('1 betet gerade') : t('{n} beten gerade', { n: live })}</small>}
          </span>
        </button>
      </div>
    </section>
  )
}
