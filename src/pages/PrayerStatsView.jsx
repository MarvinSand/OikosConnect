import { useNavigate } from 'react-router-dom'
import PageHeader from '../components/layout/PageHeader'
import { ChevronLeft } from 'lucide-react'
import { usePrayerStats } from '../hooks/usePrayerStats'
import { useT, tr } from '../i18n'

// ─── Helpers ──────────────────────────────────────────────────
function formatSeconds(secs) {
  if (!secs || secs < 60) return tr('{n} Sek.', { n: secs || 0 })
  const h = Math.floor(secs / 3600)
  const m = Math.floor((secs % 3600) / 60)
  if (h > 0) return `${h}h ${m > 0 ? m + 'min' : ''}`.trim()
  return tr('{n} Minuten', { n: m })
}

function formatAvgSecs(secs) {
  if (!secs || secs < 60) return tr('{n} Sek.', { n: secs || 0 })
  return tr('{n} Minuten', { n: Math.floor(secs / 60) })
}

// ─── Skeleton ─────────────────────────────────────────────────
function Skeleton({ h = 16, w = '100%', mb = 0 }) {
  return (
    <div style={{
      height: h, width: w, borderRadius: 8,
      backgroundColor: 'var(--color-warm-4)',
      animation: 'pulse 1.5s ease-in-out infinite',
      marginBottom: mb,
    }} />
  )
}

// ─── Stat Tile ────────────────────────────────────────────────
function StatTile({ icon, value, label }) {
  return (
    <div style={{
      backgroundColor: 'var(--color-white)',
      borderRadius: 16, padding: '16px 14px',
      boxShadow: '0 2px 8px rgba(0,0,0,0.06)',
      border: '1px solid var(--color-warm-3)',
      textAlign: 'center',
    }}>
      <div style={{ fontSize: 24, marginBottom: 6 }}>{icon}</div>
      <p style={{ fontFamily: 'var(--font-ui)', fontSize: 28, fontWeight: 700, color: 'var(--color-text)', margin: '0 0 4px', lineHeight: 1 }}>
        {value}
      </p>
      <p style={{ fontFamily: 'var(--font-ui)', fontSize: 11, color: 'var(--color-text-muted)', margin: 0, lineHeight: 1.4 }}>
        {label}
      </p>
    </div>
  )
}

// ─── Weekly Bar Chart ─────────────────────────────────────────
function WeeklyBarChart({ data }) {
  if (!data || data.length === 0) return null
  const max = Math.max(...data.map(d => d.count), 1)

  return (
    <div style={{ display: 'flex', alignItems: 'flex-end', gap: 6, height: 90 }}>
      {data.map(({ date, day, count, isToday }) => (
        <div key={date} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 5 }}>
          <div style={{
            width: '100%',
            height: Math.max((count / max) * 68, count > 0 ? 5 : 2),
            backgroundColor: isToday ? 'var(--color-accent-dark)' : count > 0 ? 'var(--color-accent)' : 'var(--color-warm-3)',
            borderRadius: '4px 4px 0 0',
            transition: 'height 0.4s ease',
          }} />
          <span style={{
            fontFamily: 'var(--font-ui)', fontSize: 10,
            color: isToday ? 'var(--color-accent-dark)' : 'var(--color-text-muted)',
            fontWeight: isToday ? 700 : 400,
          }}>
            {day}
          </span>
        </div>
      ))}
    </div>
  )
}

// ─── Donut Chart ──────────────────────────────────────────────
function CategoryChart({ data }) {
  const { t } = useT()
  if (!data || data.length === 0) {
    return (
      <p style={{ fontFamily: 'var(--font-ui)', fontSize: 13, color: 'var(--color-text-muted)', textAlign: 'center', padding: '12px 0' }}>{t('Noch keine Kategorien zugewiesen')}</p>
    )
  }

  if (data.length === 1) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 0' }}>
        <span style={{ fontSize: 20 }}>{data[0].emoji}</span>
        <span style={{ fontFamily: 'var(--font-ui)', fontSize: 14, color: 'var(--color-text)', fontWeight: 600 }}>
          {data[0].name} ({data[0].count})
        </span>
      </div>
    )
  }

  const total = data.reduce((s, d) => s + d.count, 0)

  // Build conic gradient
  let parts = []
  let cumulative = 0
  for (const d of data) {
    const pct = (d.count / total) * 100
    parts.push(`${d.color} ${cumulative.toFixed(1)}% ${(cumulative + pct).toFixed(1)}%`)
    cumulative += pct
  }

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
      {/* Donut */}
      <div style={{ position: 'relative', flexShrink: 0 }}>
        <div style={{
          width: 110, height: 110, borderRadius: '50%',
          background: `conic-gradient(${parts.join(', ')})`,
        }} />
        <div style={{
          position: 'absolute', top: '50%', left: '50%',
          transform: 'translate(-50%, -50%)',
          width: 64, height: 64, borderRadius: '50%',
          backgroundColor: 'var(--color-bg)',
        }} />
      </div>

      {/* Legend */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 5 }}>
        {data.slice(0, 5).map(d => (
          <div key={d.name} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <div style={{ width: 10, height: 10, borderRadius: 2, backgroundColor: d.color, flexShrink: 0 }} />
            <span style={{ fontFamily: 'var(--font-ui)', fontSize: 12, color: 'var(--color-text)', flex: 1 }}>
              {d.emoji} {d.name}
            </span>
            <span style={{ fontFamily: 'var(--font-ui)', fontSize: 11, color: 'var(--color-text-muted)' }}>
              {d.count}
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}

// ─── Monthly Answered Bars ────────────────────────────────────
function MonthlyAnsweredChart({ data }) {
  const { t } = useT()
  if (!data || data.length === 0) {
    return (
      <p style={{ fontFamily: 'var(--font-ui)', fontSize: 13, color: 'var(--color-text-muted)', textAlign: 'center', padding: '12px 0' }}>{t('Noch keine erhörten Gebete eingetragen')}</p>
    )
  }

  const max = Math.max(...data.map(d => d.count))

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {data.map(({ key, label, count }) => (
        <div key={key}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
            <span style={{ fontFamily: 'var(--font-ui)', fontSize: 12, color: 'var(--color-text-muted)' }}>
              {label}
            </span>
            <span style={{ fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: 600, color: 'var(--color-success-text)' }}>
              {t('{count} erhört', { count })}</span>
          </div>
          <div style={{ height: 8, borderRadius: 4, backgroundColor: 'var(--color-warm-3)', overflow: 'hidden' }}>
            <div style={{
              height: '100%', borderRadius: 4,
              width: `${(count / max) * 100}%`,
              backgroundColor: 'var(--color-success)',
              transition: 'width 0.4s ease',
            }} />
          </div>
        </div>
      ))}
    </div>
  )
}

// ─── Section Card ─────────────────────────────────────────────
function SectionCard({ title, children }) {
  return (
    <div style={{
      backgroundColor: 'var(--color-white)',
      borderRadius: 16, padding: '18px 16px',
      marginBottom: 12,
      boxShadow: '0 2px 8px rgba(0,0,0,0.06)',
      border: '1px solid var(--color-warm-3)',
    }}>
      {title && (
        <h3 style={{
          fontFamily: 'var(--font-ui)', fontSize: 14, fontWeight: 700,
          color: 'var(--color-text)', margin: '0 0 14px',
        }}>
          {title}
        </h3>
      )}
      {children}
    </div>
  )
}

// ─── PrayerStatsView ──────────────────────────────────────────
export default function PrayerStatsView() {
  const { t } = useT()
  const navigate = useNavigate()
  const {
    stats,
    weeklyActivity,
    categoryBreakdown,
    monthlyAnswered,
    totalPrayerTime,
    weekPrayerTime,
    monthPrayerTime,
    peopleCount,
    answeredCount,
    encouragement,
    loading,
  } = usePrayerStats()

  const avgSessionTime = stats && totalPrayerTime > 0
    ? Math.round(totalPrayerTime / Math.max(weeklyActivity.filter(d => d.count > 0).length, 1))
    : 0

  const hasEnoughData = stats?.last_prayer_date != null

  return (
    <div style={{
      backgroundColor: 'var(--color-bg)',
      minHeight: '100%',
      paddingBottom: 'calc(88px + env(safe-area-inset-bottom, 0px))',
      maxWidth: 640,
      margin: '0 auto',
    }}>
      {/* Header */}
      <PageHeader title={t('Meine Gebetsreise')} subtitle={t('Deine persönliche Geschichte mit Gott')} />

      <div style={{ padding: '16px 16px 0' }}>
        {loading ? (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 12 }}>
              {[1, 2, 3, 4].map(i => (
                <div key={i} style={{ backgroundColor: 'var(--color-white)', borderRadius: 16, padding: 16, border: '1px solid var(--color-warm-3)' }}>
                  <Skeleton h={20} w={30} mb={8} />
                  <Skeleton h={32} w={50} mb={6} />
                  <Skeleton h={12} w="70%" />
                </div>
              ))}
            </div>
            {[1, 2].map(i => (
              <div key={i} style={{ backgroundColor: 'var(--color-white)', borderRadius: 16, padding: 18, marginBottom: 12, border: '1px solid var(--color-warm-3)' }}>
                <Skeleton h={16} w={120} mb={12} />
                <Skeleton h={80} />
              </div>
            ))}
          </>
        ) : !hasEnoughData ? (
          <div style={{ textAlign: 'center', padding: '60px 20px' }}>
            <span style={{ fontSize: 48, display: 'block', marginBottom: 16 }}>🌱</span>
            <p style={{ fontFamily: 'var(--font-ui)', fontSize: 16, fontWeight: 600, color: 'var(--color-text)', marginBottom: 8 }}>{t('Noch keine Statistik')}</p>
            <p style={{ fontFamily: 'var(--font-ui)', fontSize: 13, color: 'var(--color-text-muted)', lineHeight: 1.65 }}>{t('Deine Statistiken erscheinen sobald du deine ersten Gebete eingetragen hast.')}</p>
          </div>
        ) : (
          <>
            {/* Abschnitt 1: Übersicht */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 12 }}>
              <StatTile icon="🔥" value={stats?.current_streak || 0} label={t('Tage Streak')} />
              <StatTile icon="🙏" value={stats?.total_prayers || weeklyActivity.reduce((s, d) => s + d.count, 0)} label={t('Gebete gesamt')} />
              <StatTile icon="👥" value={peopleCount} label={t('Menschen gebetet')} />
              <StatTile icon="🎉" value={answeredCount} label={t('Erhörte Gebete')} />
            </div>

            {/* Abschnitt 2: Aktivitäts-Diagramm */}
            <SectionCard title={t('📅 Letzte 7 Tage')}>
              <WeeklyBarChart data={weeklyActivity} />
            </SectionCard>

            {/* Abschnitt 3: Gebetszeit */}
            {totalPrayerTime > 0 && (
              <SectionCard title={t('⏱ Gebetszeit')}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {[
                    [tr('Diese Woche'), weekPrayerTime],
                    [tr('Diesen Monat'), monthPrayerTime],
                    [tr('Gesamt'), totalPrayerTime],
                  ].map(([label, val]) => (
                    <div key={label} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingBottom: 10, borderBottom: '1px solid var(--color-warm-3)' }}>
                      <span style={{ fontFamily: 'var(--font-ui)', fontSize: 13, color: 'var(--color-text-muted)' }}>{label}</span>
                      <span style={{ fontFamily: 'var(--font-ui)', fontSize: 14, fontWeight: 600, color: 'var(--color-text)' }}>{formatSeconds(val)}</span>
                    </div>
                  ))}
                  {avgSessionTime > 0 && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontFamily: 'var(--font-ui)', fontSize: 13, color: 'var(--color-text-muted)' }}>{t('⌀ Pro Gebetszeit')}</span>
                      <span style={{ fontFamily: 'var(--font-ui)', fontSize: 14, fontWeight: 600, color: 'var(--color-text)' }}>{formatAvgSecs(avgSessionTime)}</span>
                    </div>
                  )}
                </div>
              </SectionCard>
            )}

            {/* Abschnitt 4: Kategorien */}
            {categoryBreakdown.length > 0 && (
              <SectionCard title={t('🏷 Kategorien')}>
                <CategoryChart data={categoryBreakdown} />
              </SectionCard>
            )}

            {/* Abschnitt 5: Erhörte Gebete pro Monat */}
            {monthlyAnswered.length > 0 && (
              <SectionCard title={t('🎉 Erhörte Gebete')}>
                <MonthlyAnsweredChart data={monthlyAnswered} />
              </SectionCard>
            )}

            {/* Abschnitt 6: Ermutigungs-Karte */}
            <div style={{
              backgroundColor: 'var(--color-gold-light)',
              border: '1px solid var(--color-gold)',
              borderRadius: 16, padding: '18px 16px',
              marginBottom: 12,
            }}>
              <p style={{ fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: 700, color: 'var(--color-gold-text)', margin: '0 0 8px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>{t('💛 Für dich')}</p>
              <p style={{ fontFamily: 'var(--font-ui)', fontSize: 14, color: 'var(--color-gold-text)', lineHeight: 1.7, margin: 0, fontStyle: 'italic' }}>
                „{encouragement}"
              </p>
            </div>
          </>
        )}
      </div>

      <style>{'@keyframes pulse { 0%,100%{opacity:1} 50%{opacity:.5} }'}</style>
    </div>
  )
}
