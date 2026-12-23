import { useEffect, useRef } from 'react'
import PageHeader from '../components/layout/PageHeader'
import { useNavigate } from 'react-router-dom'
import { ArrowLeft, Trash2, Check, X, User, Settings } from 'lucide-react'
import { useNotifications } from '../hooks/useNotifications'
import { useAuth } from '../hooks/useAuth'
import { useFriendships } from '../hooks/useFriendships'
import { resolveDestination } from '../lib/notificationTarget'
import { NOTIFICATION_TYPE_META } from '../lib/notificationTypeMeta'
import { useT, tr, getLang } from '../i18n'

// ─── Helpers ──────────────────────────────────────────────────

function formatTime(iso) {
  const d = new Date(iso)
  const now = new Date()
  const diffMs = now - d
  const diffMin = Math.floor(diffMs / 60000)
  if (diffMin < 1) return tr('Gerade eben')
  if (diffMin < 60) return tr('vor {n} Min.', { n: diffMin })
  const diffH = Math.floor(diffMin / 60)
  if (diffH < 24) return tr('vor {n} Std.', { n: diffH })
  return d.toLocaleDateString(getLang() === 'en' ? 'en-US' : 'de-DE', { day: 'numeric', month: 'short', year: 'numeric' })
}

// ─── NotificationItem ─────────────────────────────────────────

function NotificationItem({ n, onClick, onDelete, onViewProfile, onAccept, onDecline }) {
  const { t } = useT()
  const isFriendRequest = n.type === 'friend_request' && n.data?.friendship_id && n.data?.requester_id

  return (
    <div
      onClick={onClick}
      className={`group flex items-start gap-3.5 p-4 border-b border-warm-3 transition-all duration-200 cursor-pointer active:scale-[0.99] ${
        n.is_read ? 'bg-transparent hover:bg-surface' : 'bg-accent-light'
      }`}
    >
      {/* Icon bubble */}
      <div className="w-11 h-11 shrink-0 rounded-full bg-gradient-to-br from-warm-4 to-warm-3 shadow-sm border border-warm-2/20 flex items-center justify-center text-xl relative">
        {NOTIFICATION_TYPE_META[n.type]?.icon || '🔔'}
      </div>

      {/* Text */}
      <div className="flex-1 min-w-0 pt-0.5">
        <p className={`font-serif text-[15px] leading-snug mb-1 ${n.is_read ? 'font-medium text-dark' : 'font-bold text-dark'}`}>
          {n.title}
        </p>
        {n.body && (
          <p className="font-serif text-[13.5px] text-dark-muted leading-relaxed mb-1.5 opacity-90 line-clamp-2">
            {n.body}
          </p>
        )}
        <p className="font-sans text-[11px] font-medium text-warm-2/80 uppercase tracking-widest mt-0.5">
          {formatTime(n.created_at)}
        </p>

        {/* Freundschaftsanfrage: Profil ansehen / Annehmen / Ablehnen */}
        {isFriendRequest && (
          <div className="flex items-center gap-2 mt-2.5" onClick={(e) => e.stopPropagation()}>
            <button
              onClick={onViewProfile}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-warm-3 text-[12px] font-semibold text-dark hover:bg-surface active:scale-95 transition-all duration-150"
            >
              <User size={12} /> {t('Profil')}
            </button>
            <button
              onClick={onAccept}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-accent text-white text-[12px] font-semibold hover:opacity-90 active:scale-95 transition-all duration-150"
            >
              <Check size={12} /> {t('Annehmen')}
            </button>
            <button
              onClick={onDecline}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-warm-3 text-[12px] font-semibold text-warm-2/80 hover:bg-red-50 hover:text-red-600 hover:border-red-200 active:scale-95 transition-all duration-150"
            >
              <X size={12} /> {t('Ablehnen')}
            </button>
          </div>
        )}
      </div>

      {/* Unread dot */}
      {!n.is_read && (
        <div className="w-2.5 h-2.5 shrink-0 rounded-full bg-accent shadow-sm mt-2 ring-4 ring-bg" />
      )}

      {/* Delete box */}
      <button
        onClick={(e) => { e.stopPropagation(); onDelete() }}
        aria-label={t('Benachrichtigung löschen')}
        className="w-8 h-8 shrink-0 rounded-lg border border-warm-3 flex items-center justify-center text-warm-2/70 hover:text-red-600 hover:border-red-200 hover:bg-red-50 active:scale-95 transition-all duration-150 mt-1"
      >
        <Trash2 size={15} />
      </button>
    </div>
  )
}

// ─── LoadingSkeleton ──────────────────────────────────────────

function LoadingSkeleton() {
  return (
    <div style={{ padding: '8px 0' }}>
      {[1, 2, 3, 4, 5].map(i => (
        <div
          key={i}
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            gap: 12,
            padding: '14px 16px',
            borderBottom: '1px solid var(--color-warm-3)',
          }}
        >
          <div style={{
            width: 44,
            height: 44,
            borderRadius: '50%',
            backgroundColor: 'var(--color-warm-4)',
            flexShrink: 0,
            animation: 'pulse 1.5s ease-in-out infinite',
          }} />
          <div style={{ flex: 1 }}>
            <div style={{
              height: 14,
              width: '65%',
              borderRadius: 6,
              backgroundColor: 'var(--color-warm-4)',
              marginBottom: 8,
              animation: 'pulse 1.5s ease-in-out infinite',
            }} />
            <div style={{
              height: 12,
              width: '85%',
              borderRadius: 6,
              backgroundColor: 'var(--color-warm-4)',
              marginBottom: 6,
              animation: 'pulse 1.5s ease-in-out infinite',
            }} />
            <div style={{
              height: 10,
              width: '30%',
              borderRadius: 6,
              backgroundColor: 'var(--color-warm-4)',
              animation: 'pulse 1.5s ease-in-out infinite',
            }} />
          </div>
        </div>
      ))}
    </div>
  )
}

// ─── NotificationsPage ────────────────────────────────────────

export default function NotificationsPage() {
  const navigate = useNavigate()
  const { t } = useT()
  const { user } = useAuth()
  const { notifications, loading, markAllRead, markRead, deleteNotification } = useNotifications()
  const { acceptRequest, declineRequest } = useFriendships()
  const markedRef = useRef(false)

  // Erst als gelesen markieren, wenn die Liste geladen ist. Beim Mount ist
  // die Supabase-Session u. U. noch nicht da (markAllRead lief dann auf
  // `user.id` von `null`), und ein optimistisches Update vor dem Laden
  // wurde vom eintreffenden Ergebnis sofort wieder überschrieben.
  useEffect(() => {
    if (loading || markedRef.current) return
    markedRef.current = true
    markAllRead()
  }, [loading, markAllRead])

  function handleNotificationClick(n) {
    if (!n.is_read) markRead(n.id)
    const dest = resolveDestination(n, user?.id)
    if (dest) navigate(dest)
  }

  async function handleAcceptFriendRequest(n) {
    if (!n.is_read) markRead(n.id)
    await acceptRequest(n.data.friendship_id)
    deleteNotification(n.id)
  }

  async function handleDeclineFriendRequest(n) {
    if (!n.is_read) markRead(n.id)
    await declineRequest(n.data.friendship_id)
    deleteNotification(n.id)
  }

  return (
    <div style={{ backgroundColor: 'var(--color-bg)', minHeight: '100%' }} className="pb-24 md:pb-10 page-col">
      {/* Header */}
      <PageHeader
        title={t('Benachrichtigungen')}
        right={
          <button
            onClick={() => navigate('/notifications/settings')}
            style={backBtn}
            aria-label={t('Benachrichtigungs-Einstellungen')}
          >
            <Settings size={20} />
          </button>
        }
      />

      {/* Loading */}
      {loading && <LoadingSkeleton />}

      {/* Empty state */}
      {!loading && notifications.length === 0 && (
        <div style={{ textAlign: 'center', padding: '60px 24px' }}>
          <p style={{ fontSize: 40, margin: '0 0 14px' }}>🔔</p>
          <p style={{
            fontFamily: 'Lora, serif',
            fontSize: 15,
            color: 'var(--color-text-muted)',
            fontStyle: 'italic',
            margin: 0,
          }}>
            {t('Noch keine Benachrichtigungen.')}
          </p>
        </div>
      )}

      {/* Eine durchgehende Liste, neueste zuerst (die Query liefert bereits
          created_at absteigend sortiert). */}
      {!loading && notifications.length > 0 && (
        <div style={{ backgroundColor: 'var(--color-white)', borderTop: '1px solid var(--color-warm-3)', borderBottom: '1px solid var(--color-warm-3)' }}>
          {notifications.map(n => (
            <NotificationItem
              key={n.id}
              n={n}
              onClick={() => handleNotificationClick(n)}
              onDelete={() => deleteNotification(n.id)}
              onViewProfile={() => { if (!n.is_read) markRead(n.id); navigate(`/user/${n.data?.requester_id}`) }}
              onAccept={() => handleAcceptFriendRequest(n)}
              onDecline={() => handleDeclineFriendRequest(n)}
            />
          ))}
        </div>
      )}
    </div>
  )
}

// ─── Styles ───────────────────────────────────────────────────

const backBtn = {
  border: 'none',
  background: 'none',
  cursor: 'pointer',
  padding: 4,
  color: 'var(--color-text)',
  display: 'flex',
  alignItems: 'center',
}

