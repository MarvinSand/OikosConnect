import { ChevronRight } from 'lucide-react'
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
  const { data } = usePrayerOverview()
  if (!data) return <div style={{ height: 176, borderRadius: 22, backgroundColor: 'var(--color-fill)', ...style }} />
  const { streak, for_people: people, open } = data
  return (
    <button className="me-card me-mini" onClick={() => navigate('/prayer/me')} style={style}>
      <span className="me-mini-top">
        <StreakFlame size={46} lit={streak.prayed_today} />
        <span style={{ flex: 1, minWidth: 0 }}>
          <span className="me-title" style={{ display: 'block', fontSize: 18, fontWeight: 800 }}>{streak.current === 1 ? t('1 Tag in Folge') : t('{n} Tage in Folge', { n: streak.current })}</span>
          <span className="me-sub" style={{ display: 'block' }}>{streak.prayed_today ? t('Heute schon gebetet. Weiter so!') : t('Bete heute, dann geht deine Serie weiter.')}</span>
        </span>
        <ChevronRight size={20} color="var(--color-text-secondary)" style={{ flexShrink: 0 }} />
      </span>
      <span style={{ display: 'block', marginTop: -8 }}><WeekDots today={data.today} days={data.days} bridged={streak.bridged} /></span>
      {people.length > 0 && (
        <span className="me-mini-top" style={{ gap: 10 }}>
          <AvatarStack people={people} max={4} size={30} />
          <span className="me-sub" style={{ flex: 1, minWidth: 0 }}>
            {people.length > 2 ? t('Du betest für {a}, {b} und {n} weitere', { a: firstName(people[0]), b: firstName(people[1]), n: people.length - 2 }) : t('Du betest für {a}', { a: people.map(firstName).join(', ') })}
            {open.length > 0 && ` · ${open.length === 1 ? t('1 offenes Anliegen') : t('{n} offene Anliegen', { n: open.length })}`}
          </span>
        </span>
      )}
    </button>
  )
}
