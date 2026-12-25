import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { CheckCircle2, Circle, ChevronDown, ChevronUp } from 'lucide-react'
import { useProfileCompletion } from '../../hooks/useProfileCompletion'
import { useT, tr } from '../../i18n'

// Zeigt den Fortschritt der Profil-Vervollständigung auf der Home-Startseite –
// verschwindet automatisch, sobald alle Schritte erledigt sind.
export default function ProfileCompletionCard() {
  const { t } = useT()
  const navigate = useNavigate()
  const { percent, steps, loading, isComplete } = useProfileCompletion()
  const [expanded, setExpanded] = useState(false)

  if (loading) {
    return (
      <div style={{ height: 96, borderRadius: 18, backgroundColor: 'var(--color-warm-4)', animation: 'pulse 1.5s ease-in-out infinite' }} />
    )
  }

  if (isComplete) return null

  const openSteps = steps.filter(s => !s.isDone)
  const visibleSteps = expanded ? steps : openSteps.slice(0, 2)

  return (
    <div
      style={{
        borderRadius: 20,
        padding: 18,
        backgroundColor: 'var(--color-surface)',
        border: '1px solid var(--color-border)',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 16 }}>
        <ProgressRing percent={percent} />
        <div style={{ minWidth: 0 }}>
          <p style={{ fontFamily: 'var(--font-ui)', fontSize: 17, fontWeight: 700, letterSpacing: '-0.2px', color: 'var(--color-text)', margin: '0 0 2px' }}>{t('Profil vervollständigen')}</p>
          <p style={{ fontFamily: 'var(--font-ui)', fontSize: 13, color: 'var(--color-text-secondary)', lineHeight: 1.45, margin: 0 }}>{t('Nur noch ein paar Schritte, bis dein Profil vollständig ist.')}</p>
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {visibleSteps.map(step => (
          <button
            key={step.key}
            onClick={() => !step.isDone && navigate(step.target)}
            disabled={step.isDone}
            aria-label={`${step.title}${step.isDone ? tr(' (erledigt)') : tr(' öffnen')}`}
            style={{
              display: 'flex', alignItems: 'center', gap: 10, width: '100%', textAlign: 'left',
              padding: 6, margin: -6, borderRadius: 12, border: 'none', background: 'none',
              cursor: step.isDone ? 'default' : 'pointer',
            }}
          >
            {step.isDone ? (
              <CheckCircle2 size={20} strokeWidth={2} color="var(--color-accent)" style={{ flexShrink: 0 }} />
            ) : (
              <Circle size={20} strokeWidth={2} color="var(--color-text-tertiary)" style={{ flexShrink: 0 }} />
            )}
            <div style={{ flex: 1, minWidth: 0 }}>
              <p style={{
                fontFamily: 'var(--font-ui)', fontSize: 13, fontWeight: 700, margin: '0 0 1px',
                color: step.isDone ? 'var(--color-text-muted)' : 'var(--color-text)',
                textDecoration: step.isDone ? 'line-through' : 'none',
              }}>
                {step.title}
              </p>
              {!step.isDone && (
                <p style={{ fontFamily: 'var(--font-ui)', fontSize: 12, color: 'var(--color-text-muted)', lineHeight: 1.45, margin: 0 }}>
                  {step.text}
                </p>
              )}
            </div>
          </button>
        ))}
      </div>

      {openSteps.length > 2 && (
        <button
          onClick={() => setExpanded(v => !v)}
          style={{
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4,
            width: '100%', marginTop: 12, padding: '8px 0', borderRadius: 10,
            border: 'none', background: 'none', cursor: 'pointer',
            fontFamily: 'var(--font-ui)', fontSize: 13, fontWeight: 600, color: 'var(--color-accent-dark)',
          }}
        >
          {expanded ? <>{t('Weniger anzeigen')}{' '}<ChevronUp size={15} /></> : <>{t('Alle Schritte anzeigen')}{' '}<ChevronDown size={15} /></>}
        </button>
      )}
    </div>
  )
}

function ProgressRing({ percent }) {
  const r = 23, len = 2 * Math.PI * r
  return (
    <div style={{ position: 'relative', width: 54, height: 54, flexShrink: 0 }}>
      <svg width="54" height="54" viewBox="0 0 54 54" style={{ transform: 'rotate(-90deg)', display: 'block' }} aria-hidden>
        <circle cx="27" cy="27" r={r} fill="none" stroke="var(--color-border)" strokeWidth="5" />
        <circle cx="27" cy="27" r={r} fill="none" stroke="var(--color-accent)" strokeWidth="5" strokeLinecap="round" strokeDasharray={`${(len * percent) / 100} ${len}`} style={{ transition: 'stroke-dasharray 0.6s ease' }} />
      </svg>
      <span style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: 'var(--font-ui)', fontSize: 12.5, fontWeight: 700, color: 'var(--color-text)' }}>{percent}%</span>
    </div>
  )
}
