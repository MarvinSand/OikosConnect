import { useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import StreakFlame from './StreakFlame'
import { useStreak } from '../../../hooks/useStreak'
import { useT } from '../../../i18n'

// Kleine Flamme mit Zahl für die Kopfleiste. Öffnet „Mein Gebet“.
export default function StreakChip({ style }) {
  const { t } = useT()
  const navigate = useNavigate()
  const { current, prayed_today: lit, loaded } = useStreak()
  const first = useRef(null)
  if (loaded && first.current == null) first.current = current
  const grew = loaded && current > first.current // Zahl ist seit dem Öffnen gestiegen → Flamme springt
  const label = !loaded ? t('Mein Gebet') : `${current === 1 ? t('Gebetsserie: 1 Tag') : t('Gebetsserie: {n} Tage', { n: current })}, ${lit ? t('heute gebetet') : t('heute noch offen')}`
  return (
    <button className={`streak-chip${lit ? ' is-lit' : ''}`} onClick={() => navigate('/prayer/me')} aria-label={label} title={label} style={style}>
      <span key={current} className={grew ? 'flame-pop' : undefined} style={{ display: 'flex' }}><StreakFlame size={20} lit={lit} animate={false} /></span>
      {loaded ? current : '–'}
    </button>
  )
}
