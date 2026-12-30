import { useState, lazy, Suspense } from 'react'
import { useNavigate } from 'react-router-dom'
import { MessageCircle, Bell, QrCode } from 'lucide-react'
import { useNavCounts } from '../../hooks/useNavCounts'
import { useNotifications } from '../../hooks/useNotifications'
import CountBadge from '../common/CountBadge'
import StreakChip from '../prayer/me/StreakChip'
import { useT } from '../../i18n'

const QrHubSheet = lazy(() => import('../common/QrHubSheet'))

// Rote Zahl auf den Icons (persönlich an dich gerichtet; „Neues“ allgemein ist blau)
function HeaderCount({ n }) {
  return (
    <CountBadge
      count={n} ring size={16}
      style={{ position: 'absolute', top: 3, left: 19, backgroundColor: 'var(--color-error)', color: 'white' }}
    />
  )
}

// Obere Leiste der Haupt-Tabs: App-Name, Chats, Benachrichtigungen.
export default function AppHeader() {
  const { t } = useT()
  const navigate = useNavigate()
  const [scanning, setScanning] = useState(false)
  const { chats: unreadChats } = useNavCounts()
  const { unreadCount } = useNotifications()

  const iconBtn = {
    position: 'relative', width: 36, height: 36, borderRadius: 8,
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    background: 'none', border: 'none', cursor: 'pointer',
    color: 'var(--color-text)',
  }

  return (
    <header
      className="flex items-center justify-between px-4"
      style={{
        height: 52,
        borderBottom: '1px solid var(--color-border)',
        backgroundColor: 'var(--color-bg)',
        flexShrink: 0,
        position: 'relative',
        zIndex: 30,
      }}
    >
      <h1 style={{ fontSize: 'clamp(14px, 7vw - 7.6px, 20px)', whiteSpace: 'nowrap', fontWeight: 800, letterSpacing: '-0.02em', color: 'var(--color-text)' }}>
        Oikos Connect
      </h1>

      <div className="flex items-center gap-1">
        <StreakChip style={{ marginRight: 2 }} />
        <button onClick={() => setScanning(true)} aria-label={t('QR-Code')} style={iconBtn}>
          <QrCode size={22} strokeWidth={2} />
        </button>

        <button data-tour="chats" onClick={() => navigate('/chats')} aria-label={unreadChats > 0 ? t('{label}, {n} neu', { label: t('Nachrichten'), n: unreadChats }) : t('Nachrichten')} style={iconBtn}>
          <MessageCircle size={22} strokeWidth={2} />
          <HeaderCount n={unreadChats} />
        </button>

        <button onClick={() => navigate('/notifications')} aria-label={unreadCount > 0 ? t('{label}, {n} neu', { label: t('Benachrichtigungen'), n: unreadCount }) : t('Benachrichtigungen')} style={iconBtn}>
          <Bell size={22} strokeWidth={2} />
          <HeaderCount n={unreadCount} />
        </button>
      </div>
      {scanning && (
        <Suspense fallback={null}>
          <QrHubSheet onClose={() => setScanning(false)} />
        </Suspense>
      )}
    </header>
  )
}
