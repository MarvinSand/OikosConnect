import { useState, lazy, Suspense } from 'react'
import { Check, ChevronRight, Lock } from 'lucide-react'
import { DISCOVER_PATHS, UNITS_BY_PATH } from '../../lib/discoverContent'
import { useDiscoverProgress } from '../../hooks/useDiscoverProgress'
import { useT } from '../../i18n'

const DiscoverUnitSheet = lazy(() => import('./DiscoverUnitSheet'))

const label = { fontFamily: 'Lora, serif', fontSize: 11, fontWeight: 700, letterSpacing: '0.5px', textTransform: 'uppercase', color: 'var(--color-text-muted)', margin: 0 }

function PathCard({ path, onOpen }) {
  const { t } = useT()
  const disabled = !path.available
  return (
    <button
      onClick={() => !disabled && onOpen(path.id)}
      disabled={disabled}
      style={{
        display: 'flex', alignItems: 'center', gap: 14, width: '100%', textAlign: 'left', padding: 16, borderRadius: 18,
        border: '1px solid var(--color-bg-secondary)', backgroundColor: 'var(--color-bg-secondary)',
        cursor: disabled ? 'default' : 'pointer', opacity: disabled ? 0.65 : 1,
      }}
    >
      <span style={{ fontSize: 30, lineHeight: 1 }}>{path.emoji}</span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontFamily: 'Lora, serif', fontSize: 17, fontWeight: 700, color: 'var(--color-text)' }}>{t(path.title)}</span>
        <span style={{ display: 'block', fontFamily: 'Lora, serif', fontSize: 13.5, lineHeight: 1.45, color: 'var(--color-text-secondary)', marginTop: 3 }}>{t(path.subtitle)}</span>
      </span>
      {disabled
        ? <span style={{ fontFamily: 'Lora, serif', fontSize: 11, fontWeight: 700, color: 'var(--color-text-muted)', whiteSpace: 'nowrap' }}>{t('Bald')}</span>
        : <ChevronRight size={20} style={{ color: 'var(--color-text-tertiary)', flexShrink: 0 }} />}
    </button>
  )
}

function UnitList({ pathId, onBack }) {
  const { t } = useT()
  const path = DISCOVER_PATHS.find(p => p.id === pathId)
  const units = UNITS_BY_PATH[pathId] || []
  const { progress, loading, saveUnit } = useDiscoverProgress(pathId)
  const [openIdx, setOpenIdx] = useState(null)

  const doneCount = units.filter(u => progress[u.id]).length
  // Nächste offene Einheit hervorheben
  const nextIdx = units.findIndex(u => !progress[u.id])

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <button onClick={onBack} style={{ alignSelf: 'flex-start', background: 'none', border: 'none', padding: 0, cursor: 'pointer', fontFamily: 'Lora, serif', fontSize: 13, color: 'var(--color-accent)', fontWeight: 600 }}>
        ← {t('Andere Wege')}
      </button>

      <div>
        <h2 style={{ fontFamily: 'Lora, serif', fontSize: 24, fontWeight: 700, color: 'var(--color-text)', margin: '0 0 6px' }}>{path.emoji} {t(path.title)}</h2>
        <p style={{ fontFamily: 'Lora, serif', fontSize: 14, color: 'var(--color-text-secondary)', lineHeight: 1.5, margin: 0 }}>
          {t('{n} kurze Einheiten, jederzeit allein machbar. Ehrliche Antworten, ohne Druck.', { n: units.length })}
        </p>
      </div>

      {/* Fortschritt */}
      <div>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
          <p style={label}>{t('Dein Fortschritt')}</p>
          <p style={label}>{doneCount} / {units.length}</p>
        </div>
        <div style={{ height: 8, borderRadius: 4, backgroundColor: 'var(--color-bg-secondary)', overflow: 'hidden' }}>
          <div style={{ height: '100%', width: `${units.length ? (doneCount / units.length) * 100 : 0}%`, backgroundColor: 'var(--color-accent)', transition: 'width 0.4s' }} />
        </div>
      </div>

      {loading && doneCount === 0 && <div style={{ height: 80, borderRadius: 16, backgroundColor: 'var(--color-warm-4)', animation: 'pulse 1.5s ease-in-out infinite' }} />}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {units.map((u, i) => {
          const done = !!progress[u.id]
          const isNext = i === nextIdx
          return (
            <button
              key={u.id}
              onClick={() => setOpenIdx(i)}
              style={{
                display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left', padding: '14px 14px', borderRadius: 16, cursor: 'pointer',
                border: `1.5px solid ${isNext ? 'var(--color-accent)' : 'var(--color-bg-secondary)'}`,
                backgroundColor: 'var(--color-bg-secondary)',
              }}
            >
              <span style={{
                width: 32, height: 32, borderRadius: 16, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
                backgroundColor: done ? 'var(--color-accent)' : 'var(--color-bg)', color: done ? '#000' : 'var(--color-text-secondary)',
                fontFamily: 'Lora, serif', fontSize: 14, fontWeight: 700,
              }}>
                {done ? <Check size={17} strokeWidth={3} /> : i + 1}
              </span>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: 'block', fontFamily: 'Lora, serif', fontSize: 15.5, fontWeight: 700, color: 'var(--color-text)' }}>{t(u.title)}</span>
                <span style={{ display: 'block', fontFamily: 'Lora, serif', fontSize: 13, color: 'var(--color-text-secondary)', marginTop: 2 }}>{t(u.teaser)} · {t('{n} Min.', { n: u.minutes })}</span>
              </span>
              <ChevronRight size={18} style={{ color: 'var(--color-text-tertiary)', flexShrink: 0 }} />
            </button>
          )
        })}
      </div>

      {openIdx !== null && units[openIdx] && (
        <Suspense fallback={null}>
          <DiscoverUnitSheet
            key={units[openIdx].id}
            unit={units[openIdx]}
            index={openIdx}
            total={units.length}
            done={!!progress[units[openIdx].id]}
            saved={progress[units[openIdx].id]}
            onSave={saveUnit}
            onClose={() => setOpenIdx(null)}
            onNext={openIdx < units.length - 1 ? () => setOpenIdx(openIdx + 1) : null}
          />
        </Suspense>
      )}
    </div>
  )
}

// Dritter Home-Tab: Einstieg für Suchende und Christen ohne Missionsbewusstsein –
// Vorstufe vor Mentoring, 1:1-Begleitung und Identitätskurs.
export default function DiscoverTab() {
  const { t } = useT()
  const [pathId, setPathId] = useState(null)

  if (pathId) return <UnitList pathId={pathId} onBack={() => setPathId(null)} />

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div>
        <h2 style={{ fontFamily: 'Lora, serif', fontSize: 24, fontWeight: 700, color: 'var(--color-text)', margin: '0 0 8px' }}>{t('Wo stehst du gerade?')}</h2>
        <p style={{ fontFamily: 'Lora, serif', fontSize: 14.5, color: 'var(--color-text-secondary)', lineHeight: 1.55, margin: 0 }}>
          {t('Such dir den Weg aus, der zu dir passt. Alles in deinem Tempo, ohne Termin und ohne Videocall.')}
        </p>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {DISCOVER_PATHS.map(p => <PathCard key={p.id} path={p} onOpen={setPathId} />)}
      </div>
      <p style={{ fontFamily: 'Lora, serif', fontSize: 12.5, color: 'var(--color-text-muted)', lineHeight: 1.5, margin: 0, display: 'flex', gap: 6, alignItems: 'flex-start' }}>
        <Lock size={13} style={{ flexShrink: 0, marginTop: 2 }} />
        {t('Deine Notizen und Antworten sind privat und nur für dich sichtbar.')}
      </p>
    </div>
  )
}
