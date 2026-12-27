import { useNavigate } from 'react-router-dom'
import { SearchX } from 'lucide-react'
import PageHeader from '../layout/PageHeader'
import { useT } from '../../i18n'

// Ganze Seite für gelöschte oder nicht (mehr) sichtbare Inhalte, z. B. wenn
// eine alte Benachrichtigung auf einen gelöschten Beitrag zeigt. Immer mit
// Zurück-Pfeil und Ausweg zur Startseite, nie nur ein Satz im Leeren.
export default function NotFoundState({ title, text }) {
  const { t } = useT()
  const navigate = useNavigate()
  return (
    <div className="min-h-full bg-bg page-col">
      <PageHeader title={title} />
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', padding: '72px 32px 32px' }}>
        <div style={{ width: 64, height: 64, borderRadius: '50%', backgroundColor: 'var(--color-fill)', color: 'var(--color-text-secondary)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <SearchX size={28} />
        </div>
        <p style={{ fontSize: 17, fontWeight: 700, color: 'var(--color-text)', margin: '16px 0 6px' }}>{text}</p>
        <p style={{ fontSize: 14, color: 'var(--color-text-secondary)', lineHeight: 1.5, margin: '0 0 20px', maxWidth: 300 }}>
          {t('Vielleicht wurde der Inhalt gelöscht oder ist nicht mehr für dich sichtbar.')}
        </p>
        <button onClick={() => navigate('/')} style={{ padding: '11px 22px', borderRadius: 999, border: 'none', background: 'var(--color-accent)', color: 'var(--color-on-accent)', fontSize: 15, fontWeight: 700, cursor: 'pointer' }}>
          {t('Zur Startseite')}
        </button>
      </div>
    </div>
  )
}
