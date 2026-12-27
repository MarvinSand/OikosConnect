import { ChevronRight, Play } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import StreakFlame from './StreakFlame'
import { WeekDots } from './HeroStreak'
import { AvatarStack, firstName } from '../../common/Avatar'
import { usePrayerOverview } from '../../../hooks/usePrayerOverview'
import { useT } from '../../../i18n'

// Kompakte Fassung der Gebetsübersicht (Startseite, Profil). Tipp öffnet alles.
export default function PrayerMiniCard({ style }) {
  const { t } = useT()
  const navigate = useNavigate()
  const { data, error } = usePrayerOverview()
  if (!data && error) return null
  if (!data) return <div style={{ height: 176, borderRadius: 22, backgroundColor: 'var(--color-fill)', ...style }} />
  const { streak, for_people: people, open } = data
  const openAll = () => navigate('/prayer/me')
  const n = streak.current
  return (
    <section className="me-card me-mini" onClick={openAll} style={style}>
      <div className="me-mini-top">
        <StreakFlame size={46} lit={streak.prayed_today} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <h2 className="me-title" style={{ fontSize: 18, fontWeight: 800 }}>{n === 0 ? t('Starte deine Gebetsserie') : n === 1 ? t('1 Tag in Folge') : t('{n} Tage in Folge', { n })}</h2>
          <p className="me-sub">{streak.prayed_today ? t('Heute schon gebetet. Weiter so!') : n === 0 ? t('Ein Gebet am Tag genügt.') : t('Bete heute, dann geht deine Serie weiter.')}</p>
        </div>
        <button type="button" className="me-open" onClick={openAll} aria-label={t('Gebetsübersicht öffnen')}><ChevronRight size={20} /></button>
      </div>
      <div style={{ marginTop: -8 }}><WeekDots today={data.today} days={data.days} bridged={streak.bridged} /></div>
      {people.length > 0 && (
        <div className="me-mini-top" style={{ gap: 10 }}>
          <AvatarStack people={people} max={4} size={30} />
          <p className="me-sub" style={{ flex: 1, minWidth: 0 }}>
            {people.length > 2 ? t('Du betest für {a}, {b} und {n} weitere', { a: firstName(people[0]), b: firstName(people[1]), n: people.length - 2 }) : t('Du betest für {a}', { a: people.map(firstName).join(', ') })}
            {open.length > 0 && ` · ${open.length === 1 ? t('1 offenes Anliegen') : t('{n} offene Anliegen', { n: open.length })}`}
          </p>
        </div>
      )}
      {!streak.prayed_today && (
        <button type="button" className="me-btn" onClick={e => { e.stopPropagation(); navigate('/prayers?open=mode') }}><Play size={16} fill="currentColor" /> {t('Jetzt beten')}</button>
      )}
    </section>
  )
}
