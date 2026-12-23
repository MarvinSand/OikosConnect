import { useNavigate } from 'react-router-dom'
import PageHeader from '../components/layout/PageHeader'
import { Bell } from 'lucide-react'
import { useStudyReminderMinutes } from '../hooks/useStudyReminderMinutes'
import { useFriendships } from '../hooks/useFriendships'
import { useAllNotificationPrefs } from '../hooks/useAllNotificationPrefs'
import { usePushNotificationPrefs } from '../hooks/usePushNotificationPrefs'
import { NOTIFICATION_PREF_FIELDS } from '../lib/notificationPrefFields'
import { NOTIFICATION_TYPE_META } from '../lib/notificationTypeMeta'
import { useT } from '../i18n'

function getInitials(name) {
  if (!name) return '?'
  const letters = name.trim().split(/\s+/)
    .map(w => Array.from(w).find(ch => /[\p{L}\p{N}]/u.test(ch)) || '')
    .join('')
  return Array.from(letters).slice(0, 2).join('').toUpperCase() || '?'
}

function Avatar({ name, size = 44 }) {
  return (
    <div
      style={{
        width: size, height: size, borderRadius: '50%', flexShrink: 0,
        backgroundColor: 'var(--color-bg-secondary)', color: 'var(--color-text-secondary)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontSize: size * 0.36, fontWeight: 700, border: '1px solid var(--color-border)',
      }}
    >
      {getInitials(name)}
    </div>
  )
}

// Wird für die Push-Sektion angeboten: alle Typen, die tatsächlich beim
// Empfänger landen (Freundschaftsanfragen, Gebete, Erinnerungen, …).
const PUSH_TYPES = Object.keys(NOTIFICATION_TYPE_META)

export default function NotificationSettingsView() {
  const navigate = useNavigate()
  const { t } = useT()
  const { friends, loading: friendsLoading } = useFriendships()
  const { getPrefs, loading: prefsLoading } = useAllNotificationPrefs()
  const { disabledTypes, loading: pushLoading, setTypeEnabled } = usePushNotificationPrefs()

  const loading = friendsLoading || prefsLoading
  const { minutes, setMinutes } = useStudyReminderMinutes()

  return (
    <div className="bg-bg min-h-full pb-24 md:pb-10 page-col">
      {/* Header */}
      <PageHeader title={t('Benachrichtigungs-Einstellungen')} />

      {/* Push-Benachrichtigungen */}
      <div className="px-4 pt-5">
        <div className="flex items-center gap-2 mb-1">
          <Bell size={15} color="var(--color-accent)" />
          <p style={{ fontSize: 13, fontWeight: 700, color: 'var(--color-text)', margin: 0 }}>
            {t('Push-Benachrichtigungen')}
          </p>
        </div>
        <p style={{ fontSize: 12, color: 'var(--color-text-secondary)', margin: '0 0 10px' }}>
          {t('Standardmäßig sind alle an. Schalte ab, was dich nicht aufs Handy erreichen soll.')}
        </p>
        <div style={{ backgroundColor: 'var(--color-bg-secondary)', borderRadius: 12, padding: '2px 14px' }}>
          {PUSH_TYPES.map(type => {
            const meta = NOTIFICATION_TYPE_META[type]
            const enabled = !disabledTypes.includes(type)
            return (
              <div key={type} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '11px 0', borderBottom: '1px solid var(--color-border)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                  <span style={{ fontSize: 15 }}>{meta.icon}</span>
                  <span style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--color-text)' }}>{meta.label}</span>
                </div>
                <button
                  disabled={pushLoading}
                  onClick={() => setTypeEnabled(type, !enabled)}
                  style={{ width: 40, height: 24, borderRadius: 12, border: 'none', backgroundColor: enabled ? 'var(--color-accent)' : 'var(--color-border)', cursor: 'pointer', position: 'relative', transition: 'background-color 0.2s', flexShrink: 0 }}
                >
                  <div style={{ width: 18, height: 18, borderRadius: '50%', backgroundColor: 'white', position: 'absolute', top: 3, left: enabled ? 19 : 3, transition: 'left 0.2s', boxShadow: '0 1px 3px rgba(0,0,0,0.2)' }} />
                </button>
              </div>
            )
          })}
        </div>
      </div>

      {/* Bibelstudium-Erinnerung */}
      <div className="px-4 pt-6">
        <p style={{ fontSize: 13, fontWeight: 700, color: 'var(--color-text)', margin: '0 0 2px' }}>📖 {t('Bibelstudium-Erinnerung')}</p>
        <p style={{ fontSize: 12, color: 'var(--color-text-secondary)', margin: '0 0 10px' }}>
          {t('Wenn du bei einem Bibelstudium zugesagt hast, erinnern wir dich so früh vorher.')}
        </p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {[0, 5, 10, 15, 30, 60].map(m => (
            <button key={m} onClick={() => setMinutes(m)} style={{
              padding: '8px 14px', borderRadius: 999, cursor: 'pointer', fontSize: 13, fontWeight: minutes === m ? 700 : 500,
              border: `1.5px solid ${minutes === m ? 'var(--color-accent)' : 'var(--color-border)'}`,
              background: minutes === m ? 'var(--color-accent-light)' : 'var(--color-bg)', color: 'var(--color-text)',
            }}>{m === 0 ? t('Aus') : t('{n} Min.', { n: m })}</button>
          ))}
        </div>
      </div>

      {/* Von wem bekomme ich was */}
      <div className="px-4 pt-6">
        <p style={{ fontSize: 13, fontWeight: 700, color: 'var(--color-text)', margin: '0 0 2px' }}>
          {t('Von wem bekomme ich was')}
        </p>
        <p style={{ fontSize: 12, color: 'var(--color-text-secondary)', margin: '0 0 10px' }}>
          {t('Tippe auf eine Person, um die Einstellungen für sie anzupassen.')}
        </p>

        {loading && (
          <p style={{ padding: 24, textAlign: 'center', color: 'var(--color-text-tertiary)', fontSize: 13 }}>{t('Lade…')}</p>
        )}
        {!loading && friends.length === 0 && (
          <p style={{ padding: 24, textAlign: 'center', color: 'var(--color-text-tertiary)', fontSize: 13 }}>
            {t('Noch keine Geschwister verbunden.')}
          </p>
        )}
        {!loading && friends.map(f => {
          const prefs = getPrefs(f.otherUser?.id)
          const activeCount = NOTIFICATION_PREF_FIELDS.filter(({ field }) => prefs[field]).length
          return (
            <button
              key={f.id}
              onClick={() => navigate(`/user/${f.otherUser?.id}?openNotifPrefs=1`)}
              style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%', padding: '10px 8px', border: 'none', background: 'none', cursor: 'pointer', borderRadius: 10, textAlign: 'left' }}
            >
              <Avatar name={f.otherUser?.full_name || f.otherUser?.username} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <p style={{ fontSize: 15, fontWeight: 600, color: 'var(--color-text)', margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {f.otherUser?.full_name || f.otherUser?.username || '—'}
                </p>
                {f.otherUser?.username && (
                  <p style={{ fontSize: 13, color: 'var(--color-text-secondary)', margin: 0 }}>@{f.otherUser.username}</p>
                )}
              </div>
              <span
                style={{
                  fontSize: 11.5, fontWeight: 700, padding: '4px 9px', borderRadius: 20, flexShrink: 0,
                  backgroundColor: activeCount > 0 ? 'rgba(122,158,126,0.12)' : 'var(--color-bg-secondary)',
                  color: activeCount > 0 ? 'var(--color-accent-dark)' : 'var(--color-text-tertiary)',
                }}
              >
                {t('{a}/{n} aktiv', { a: activeCount, n: NOTIFICATION_PREF_FIELDS.length })}
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
