import { useNavigate } from 'react-router-dom'
import { Church } from 'lucide-react'
import { useChurchCommunity } from '../../hooks/useChurchCommunity'
import { useT } from '../../i18n'

// Gemeinde einer Person: blau und antippbar, wenn sie mit einer Community verknüpft ist, sonst nur Text.
// `onOpen` läuft vor dem Wechsel zur Community (z. B. Fenster schließen).
export default function ChurchLabel({ userId, name, icon, size = 13, onOpen }) {
  const { t } = useT()
  const navigate = useNavigate()
  const community = useChurchCommunity(userId, name)
  const sign = icon || <Church size={size} style={{ flexShrink: 0 }} />
  const row = { display: 'inline-flex', alignItems: 'center', gap: 4, minWidth: 0 }

  if (!community) return <span style={row}>{sign} {name}</span>
  return (
    <button
      type="button"
      onClick={() => { onOpen?.(); navigate(`/community/${community.id}`) }}
      aria-label={t('Community „{name}“ öffnen', { name: community.name })}
      style={{ ...row, background: 'none', border: 'none', padding: 0, cursor: 'pointer', font: 'inherit', color: 'var(--color-accent-dark)', textAlign: 'left' }}
    >
      {sign} {community.name}
    </button>
  )
}
