import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import StreakFlame from '../prayer/me/StreakFlame'
import Confetti from '../ui/Confetti'
import { clearCelebration, useStreakCelebration } from '../../hooks/useStreak'
import { haptic } from '../../lib/haptics'
import { useT } from '../../i18n'
import './engage.css'

const MILESTONES = [3, 7, 14, 30, 50, 100, 150, 200, 365, 500, 730, 1000]

// Nach dem ersten Gebet des Tages: kurze Meldung, an besonderen Tagen eine kleine Feier.
export default function StreakCelebration() {
  const n = useStreakCelebration()
  if (!n) return null
  return createPortal(MILESTONES.includes(n) ? <Milestone key={n} n={n} /> : <Pill key={n} n={n} />, document.body)
}

function Pill({ n }) {
  const { t } = useT()
  const navigate = useNavigate()
  useEffect(() => {
    haptic('success')
    const id = setTimeout(clearCelebration, 4200)
    return () => clearTimeout(id)
  }, [])
  return (
    <div role="status" className="eg-float eg-streak" onClick={() => { clearCelebration(); navigate('/prayer/me') }}>
      <span className="flame-pop" style={{ display: 'flex', width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 14, background: 'rgba(255,255,255,.34)' }}><StreakFlame size={32} /></span>
      <span style={{ minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: 16, fontWeight: 800, letterSpacing: '-.01em' }}>{n === 1 ? t('Deine Serie beginnt') : t('{n} Tage in Folge', { n })}</span>
        <span style={{ display: 'block', fontSize: 13.5, fontWeight: 600, opacity: .86 }}>{n === 1 ? t('Bete morgen wieder, dann sind es zwei Tage.') : t('Schön, dass du heute gebetet hast.')}</span>
      </span>
    </div>
  )
}

function Milestone({ n }) {
  const { t } = useT()
  const navigate = useNavigate()
  useEffect(() => { haptic('heavy') }, [])
  return (
    <div className="eg-mile" role="dialog" aria-modal="true" aria-label={t('{n} Tage in Folge', { n })} onClick={e => { if (e.target === e.currentTarget) clearCelebration() }}>
      <div className="eg-mile-card">
        <div className="flame-pop" style={{ display: 'flex', justifyContent: 'center' }}><StreakFlame size={112} /></div>
        <p style={{ margin: '10px 0 0', fontSize: 62, fontWeight: 800, lineHeight: 1, letterSpacing: '-.05em', fontVariantNumeric: 'tabular-nums' }}>{n}</p>
        <p style={{ margin: '4px 0 0', fontSize: 18, fontWeight: 700 }}>{t('Tage in Folge gebetet')}</p>
        <p className="eg-text" style={{ margin: '8px 0 20px' }}>{t('„Betet ohne Unterlass.“ 1. Thessalonicher 5,17')}</p>
        <button type="button" className="eg-btn wide press-scale" autoFocus onClick={clearCelebration}>{t('Weiter so')}</button>
        <button type="button" className="eg-btn wide" style={{ background: 'none', color: 'var(--color-accent-dark)', minHeight: 44, marginTop: 4 }} onClick={() => { clearCelebration(); navigate('/prayer/me') }}>{t('Meine Übersicht')}</button>
      </div>
      <Confetti show />
    </div>
  )
}
