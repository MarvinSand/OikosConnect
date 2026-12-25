import { usePersonPrayerTimeline } from '../../hooks/usePrayerLogs'
import { useT, tr, getLang, getLocale } from '../../i18n'

function formatDayLabel(dateStr) {
  const today = new Date().toISOString().split('T')[0]
  const yesterday = new Date(Date.now() - 86400000).toISOString().split('T')[0]
  if (dateStr === today) return tr('Heute')
  if (dateStr === yesterday) return tr('Gestern')
  const [year, month, day] = dateStr.split('-')
  if (getLang() === 'en') return new Date(Number(year), parseInt(month) - 1, parseInt(day)).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
  return `${parseInt(day)}. ${['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'][parseInt(month) - 1]}`
}

export default function PrayerTimeline({ personId, personName }) {
  const { t, lang } = useT()
  const { grouped, loading, userId, loadMore } = usePersonPrayerTimeline(personId)
  const days = Object.keys(grouped).sort().reverse()
  const totalLogs = Object.values(grouped).flat().length

  return (
    <div style={{ marginBottom: 32 }}>
      <h4 style={{ fontFamily: 'var(--font-ui)', fontSize: 15, fontWeight: 600, color: 'var(--color-text)', marginBottom: 14 }}>
        {t('Gebetsgeschichte')}
      </h4>

      {loading ? (
        <div style={{ height: 60, borderRadius: 12, backgroundColor: 'var(--color-warm-4)', animation: 'pulse 1.5s ease-in-out infinite' }} />
      ) : totalLogs === 0 ? (
        <div style={{ textAlign: 'center', padding: '16px 0' }}>
          <p style={{ fontFamily: 'var(--font-ui)', fontSize: 13, color: 'var(--color-text-light)', fontStyle: 'italic', lineHeight: 1.5 }}>
            {t('Noch niemand hat für {name} gebetet.', { name: personName })}
          </p>
        </div>
      ) : (
        <div style={{ position: 'relative' }}>
          {/* Vertikale Linie */}
          <div style={{ position: 'absolute', left: 7, top: 8, bottom: 0, width: 1, backgroundColor: 'var(--color-warm-3)' }} />

          {days.map(day => (
            <div key={day} style={{ marginBottom: 16 }}>
              {/* Tages-Header */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                <div style={{ width: 15, height: 15, borderRadius: '50%', backgroundColor: 'var(--color-gold)', flexShrink: 0, zIndex: 1 }} />
                <span style={{ fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: 600, color: 'var(--color-text-muted)' }}>
                  {formatDayLabel(day)} ({grouped[day].length})
                </span>
              </div>

              {/* Log-Einträge des Tages */}
              <div style={{ marginLeft: 25, display: 'flex', flexDirection: 'column', gap: 4 }}>
                {grouped[day].map(log => (
                  <div key={log.id} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ fontSize: 14 }}>🙏</span>
                    <span style={{ fontFamily: 'var(--font-ui)', fontSize: 13, color: 'var(--color-text-muted)' }}>
                      {log.prayer_requests?.title
                        ? (log.user_id === userId ? t('Du hast für „{title}" gebetet', { title: log.prayer_requests.title }) : t('Jemand hat für „{title}" gebetet', { title: log.prayer_requests.title }))
                        : (log.user_id === userId ? t('Du hast für ein Anliegen gebetet') : t('Jemand hat für ein Anliegen gebetet'))}
                    </span>
                    <span style={{ fontFamily: 'var(--font-ui)', fontSize: 11, color: 'var(--color-text-light)', marginLeft: 'auto', flexShrink: 0 }}>
                      {new Date(log.created_at).toLocaleTimeString(getLocale(lang), { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ))}

          {totalLogs >= 30 && (
            <button
              onClick={loadMore}
              style={{ width: '100%', padding: '8px 0', marginTop: 4, border: 'none', background: 'none', fontFamily: 'var(--font-ui)', fontSize: 13, color: 'var(--color-warm-1)', cursor: 'pointer', fontStyle: 'italic' }}
            >
              {t('Mehr anzeigen')}
            </button>
          )}
        </div>
      )}
    </div>
  )
}
