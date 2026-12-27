import { ChevronRight } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import StreakFlame from './StreakFlame'
import { useStreak } from '../../../hooks/useStreak'
import { useT } from '../../../i18n'
import './me.css'

// Gebetsserie als Zeile (Seitenleiste am PC, eigenes Profil). Öffnet „Mein Gebet“.
// `compact`: ohne Pfeil, damit der Text in der schmalen Seitenleiste in eine Zeile passt.
export default function StreakRow({ style, compact = false }) {
  const { t } = useT()
  const navigate = useNavigate()
  const { current: n, prayed_today: lit, loaded } = useStreak()
  return (
    <button type="button" className={`streak-row${lit ? ' is-lit' : ''}`} onClick={() => navigate('/prayer/me')} style={style}>
      <StreakFlame size={30} lit={lit} animate={false} />
      <span style={{ flex: 1, minWidth: 0 }}>
        <b>{!loaded ? t('Mein Gebet') : n === 0 ? t('Starte deine Serie') : n === 1 ? t('1 Tag in Folge') : t('{n} Tage in Folge', { n })}</b>
        <span>{!loaded ? t('Gebetsübersicht öffnen') : lit ? t('Heute gebetet') : t('Heute noch offen')}</span>
      </span>
      {!compact && <ChevronRight size={18} />}
    </button>
  )
}
