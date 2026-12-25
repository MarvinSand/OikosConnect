import { useEffect, useRef } from 'react'
import PageHeader from '../components/layout/PageHeader'
import { useNavigate } from 'react-router-dom'
import { Check, X, User, Settings } from 'lucide-react'
import { useNotifications } from '../hooks/useNotifications'
import { useAuth } from '../hooks/useAuth'
import { useFriendships } from '../hooks/useFriendships'
import { resolveDestination } from '../lib/notificationTarget'
import { NOTIFICATION_TYPE_META } from '../lib/notificationTypeMeta'
import { useT, tr, getLang, getLocale } from '../i18n'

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
  return d.toLocaleDateString(getLocale(), { day: 'numeric', month: 'short', year: 'numeric' })
}

// ─── NotificationItem ─────────────────────────────────────────

function NotificationItem({ n, onClick, onDelete, onViewProfile, onAccept, onDecline }) {
  const { t } = useT()
  const isFriendRequest = n.type === 'friend_request' && n.data?.friendship_id && n.data?.requester_id

  return (
    <div
      onClick={onClick}
      className={`group relative flex items-start gap-3.5 px-4 py-3.5 transition-colors duration-200 cursor-pointer hover:bg-[var(--color-bg-secondary)]`}
      style={{ background: n.is_read ? undefined : 'linear-gradient(90deg, color-mix(in srgb, var(--color-accent) 13%, transparent), transparent 85%)' }}
    >
      {/* Icon bubble */}
      <div className="w-11 h-11 shrink-0 rounded-full bg-warm-4 flex items-center justify-center text-xl">
        {NOTIFICATION_TYPE_META[n.type]?.icon || '🔔'}
      </div>

      {/* Text */}
      <div className="flex-1 min-w-0 pt-0.5">
        <p className={`text-[15px] leading-snug mb-0.5 ${n.is_read ? 'font-medium text-dark' : 'font-semibold text-dark'}`}>
          {n.title}
        </p>
        {n.body && (
          <p className="text-[13.5px] text-dark-muted leading-snug mb-1 line-clamp-2">
            {n.body}
          </p>
        )}
        <p className={`text-[12px] font-medium mt-0.5 ${n.is_read ? 'text-dark-muted' : 'text-accent-dark'}`}>
          {formatTime(n.created_at)}
        </p>

        {/* Freundschaftsanfrage: Profil ansehen / Annehmen / Ablehnen */}
        {isFriendRequest && (
          <div className="flex items-center gap-2 mt-2.5" onClick={(e) => e.stopPropagation()}>
            <button
              onClick={onViewProfile}
              className="flex items-center gap-1 px-3.5 py-2 rounded-full border border-warm-3 text-[12px] font-semibold text-dark hover:bg-surface active:scale-95 transition-all duration-150"
            >
              <User size={12} /> {t('Profil')}
            </button>
            <button
              onClick={onAccept}
              className="flex items-center gap-1 px-3.5 py-2 rounded-full bg-accent text-[var(--color-on-accent)] text-[12px] font-semibold hover:opacity-90 active:scale-95 transition-all duration-150"
            >
              <Check size={12} /> {t('Annehmen')}
            </button>
            <button
              onClick={onDecline}
              className="flex items-center gap-1 px-3.5 py-2 rounded-full border border-warm-3 text-[12px] font-semibold text-dark-muted hover:bg-red-50 hover:text-red-600 hover:border-red-200 active:scale-95 transition-all duration-150"
            >
              <X size={12} /> {t('Ablehnen')}
            </button>
          </div>
        )}
      </div>

      {/* Löschen */}
      <button
        onClick={(e) => { e.stopPropagation(); onDelete() }}
        aria-label={t('Benachrichtigung löschen')}
        className="w-9 h-9 -mr-2 shrink-0 rounded-full border-none bg-transparent flex items-center justify-center text-[var(--color-text-tertiary)] hover:text-red-600 transition-colors duration-150"
      >
        <X size={16} />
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
            fontFamily: 'var(--font-ui)',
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
        <div style={{ paddingTop: 4 }}>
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

