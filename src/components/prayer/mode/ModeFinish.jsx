import { useState } from 'react'
import { ChevronRight, Globe, MapPin, Users } from 'lucide-react'
import { useT } from '../../../i18n'
import { fetchPrayerModeItems } from '../../../hooks/usePrayerModeSource'
import { useStreak } from '../../../hooks/useStreak'
import WorshipButton from '../../common/WorshipButton'
import LiveInvite from './LiveInvite'

const MORE = [
  { key: 'siblings', icon: Users, title: 'Deine Geschwister', sub: 'Anliegen, die sie mit dir teilen' },
  { key: 'all', icon: Globe, title: 'Alle Geschwister', sub: 'Öffentliche Anliegen aus der Community' },
  { key: 'oikos', icon: MapPin, title: 'Deine Oikos Map', sub: 'Menschen, die du auf dem Herzen hast' },
]

// Nach dem Beten: was war, und wie es weitergehen kann
// total: { count, duration, goalMinutes } über alle Runden; seen: schon gezeigte Gebets-IDs
export default function ModeFinish({ total, seen, userId, onMore, onClose }) {
  const { t } = useT()
  const { current, loaded } = useStreak()
  const [loading, setLoading] = useState(null)
  const [notice, setNotice] = useState(null)
  const minutes = Math.max(1, Math.round(total.duration / 60))

  async function more(source, label) {
    if (loading) return
    setLoading(source); setNotice(null)
    try {
      const items = (await fetchPrayerModeItems({ source, userId })).filter(i => !seen.has(i.request?.id)).slice(0, 10)
      if (items.length) { onMore(items); return }
      setNotice(t('Bei „{label}“ gibt es gerade keine weiteren Anliegen.', { label }))
    } catch { setNotice(t('Anliegen konnten nicht geladen werden.')) }
    setLoading(null)
  }

  return (
    <>
      <header className="pm-top"><span style={{ flex: 1, height: 44 }} /><WorshipButton className="pm-round" /></header>
      <div className="pm-scroll hide-scrollbar">
        <div className="pm-col pm-pad pm-end">
          <div className="pm-glow" aria-hidden="true">🙏</div>
          <h1 className="pm-h1">{t('Amen')}</h1>
          <p className="pm-lead">
            {total.count === 1 ? t('Du hast für 1 Anliegen gebetet.') : t('Du hast für {n} Anliegen gebetet.', { n: total.count })}{' '}
            {minutes === 1 ? t('1 Minute mit Gott.') : t('{n} Minuten mit Gott.', { n: minutes })}
          </p>
          {total.goalMinutes > 0 && <p className="pm-lead">{t('{n} Min zählen für das gemeinsame Gebetsziel.', { n: total.goalMinutes })}</p>}
          {loaded && current > 0 && <span className="pm-streak">🔥 {current === 1 ? t('1 Tag in Folge') : t('{n} Tage in Folge', { n: current })}</span>}

          <h2 className="pm-h2">{t('Weiterbeten')}</h2>
          <LiveInvite after onClose={onClose} />
          <div className="pm-list">
            {MORE.map(({ key, icon: Icon, title, sub }) => (
              <button key={key} type="button" className="pm-row" disabled={!!loading} onClick={() => more(key, t(title))}>
                <span className="pm-icon"><Icon size={20} /></span>
                <span className="pm-main"><b>{t(title)}</b><small>{t(sub)}</small></span>
                {loading === key ? <span className="pm-spin" /> : <ChevronRight size={19} style={{ flexShrink: 0, opacity: .6 }} />}
              </button>
            ))}
          </div>
          {notice && <p className="pm-lead" role="status">{notice}</p>}
        </div>
      </div>
      <footer className="pm-foot"><button type="button" className="pm-gold" style={{ marginTop: 12 }} onClick={onClose}>{t('Fertig')}</button></footer>
    </>
  )
}
