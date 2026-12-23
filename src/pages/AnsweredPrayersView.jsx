import { useNavigate } from 'react-router-dom'
import PageHeader from '../components/layout/PageHeader'
import { ArrowLeft } from 'lucide-react'
import { useAnsweredPrayers } from '../hooks/useAnsweredPrayers'
import PrayerCardList from '../components/prayer/PrayerCardList'
import { normalizePrayer, KIND_OIKOS, KIND_PERSONAL } from '../lib/prayerModel'
import { useT, getLang } from '../i18n'

function formatAnsweredDate(dateStr) {
  if (!dateStr) return ''
  return new Date(dateStr).toLocaleDateString((getLang() === 'en' ? 'en-US' : 'de-DE'), { day: 'numeric', month: 'long', year: 'numeric' })
}

// ─── Skeleton ─────────────────────────────────────────────────
function Skeleton() {
  return (
    <div style={{ padding: '0 16px' }}>
      {[1, 2, 3].map(i => (
        <div key={i} style={{ height: 90, borderRadius: 14, backgroundColor: 'var(--color-warm-4)', marginBottom: 10, animation: 'pulse 1.5s ease-in-out infinite' }} />
      ))}
    </div>
  )
}

// ─── Month Group ──────────────────────────────────────────────
function MonthGroup({ monthLabel, requests, onChanged }) {
  const { t } = useT()
  return (
    <div style={{ marginBottom: 24 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '0 16px', marginBottom: 10 }}>
        <span style={{ fontSize: 14 }}>📅</span>
        <p style={{
          fontFamily: 'Lora, serif', fontSize: 11, fontWeight: 600,
          color: 'var(--color-text-muted)', textTransform: 'uppercase',
          letterSpacing: '0.6px', margin: 0,
        }}>
          {monthLabel}
        </p>
        <div style={{ flex: 1, height: 1, backgroundColor: 'var(--color-warm-3)' }} />
        <span style={{
          fontFamily: 'Lora, serif', fontSize: 11, color: 'var(--color-text-muted)',
        }}>
          {requests.length}
        </span>
      </div>
      <div style={{ padding: '0 16px' }}>
        <PrayerCardList
          prayers={requests.map(r => normalizePrayer(r, { kind: r._type === 'oikos' ? KIND_OIKOS : KIND_PERSONAL }))}
          extraBadge={p => p.raw?.answered_at ? { label: t('Erhört am {v1}', { v1: formatAnsweredDate(p.raw.answered_at) }) } : null}
          onChanged={onChanged}
        />
      </div>
    </div>
  )
}

// ─── Main ─────────────────────────────────────────────────────
export default function AnsweredPrayersView() {
  const { t } = useT()
  const navigate = useNavigate()
  const { byMonth, totalCount, loading, reload } = useAnsweredPrayers()

  const monthKeys = Object.keys(byMonth).sort((a, b) => b.localeCompare(a))

  return (
    <div className="bg-bg min-h-full pb-24 page-col">
      {/* Header */}
      <PageHeader
        title={t('Erhörte Gebete')}
        onBack={() => navigate('/prayers')}
        right={totalCount > 0 ? (
          <span style={{
            fontSize: 13, fontWeight: 700,
            color: 'var(--color-success)', backgroundColor: 'var(--color-bg-secondary)',
            padding: '3px 10px', borderRadius: 20,
          }}>
            {totalCount} ✓
          </span>
        ) : null}
      />

      {/* Summary banner */}
      {!loading && totalCount > 0 && (
        <div style={{
          margin: '16px 16px 8px',
          backgroundColor: 'var(--color-bg-secondary)',
          borderRadius: 16, padding: '16px 20px', textAlign: 'center',
          border: '1px solid var(--color-border)',
        }}>
          <p style={{ fontFamily: 'Lora, serif', fontSize: 22, fontWeight: 700, color: 'var(--color-success)', margin: '0 0 4px' }}>
            {totalCount}
          </p>
          <p style={{ fontFamily: 'Lora, serif', fontSize: 13, color: 'var(--color-text-secondary)', margin: 0 }}>{t('erhörte Gebete insgesamt 🙏')}</p>
        </div>
      )}

      {/* Loading */}
      {loading && <Skeleton />}

      {/* Empty state */}
      {!loading && totalCount === 0 && (
        <div style={{ textAlign: 'center', padding: '60px 24px' }}>
          <span style={{ fontSize: 56, display: 'block', marginBottom: 16 }}>🙏</span>
          <p style={{
            fontFamily: 'Lora, serif', fontSize: 15, color: 'var(--color-text-muted)',
            fontStyle: 'italic', lineHeight: 1.7,
          }}>{t('Noch keine erhörten Gebete.')}{'\n'}{t('Wenn Gott antwortet, kannst du ein Anliegen als erhört markieren.')}</p>
        </div>
      )}

      {/* Month groups */}
      {!loading && monthKeys.length > 0 && (
        <div style={{ marginTop: 16 }}>
          {monthKeys.map(key => (
            <MonthGroup
              key={key}
              monthLabel={byMonth[key].label}
              requests={byMonth[key].requests}
              onChanged={reload}
            />
          ))}
        </div>
      )}
    </div>
  )
}
