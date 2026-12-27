import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { Plus, X, ChevronDown, ChevronUp } from 'lucide-react'
import { usePrayerLists } from '../../hooks/usePrayerLists'
import { useToast } from '../../context/ToastContext'
import { useAuth } from '../../hooks/useAuth'
import { supabase } from '../../lib/supabase'
import BodyPortal from '../common/BodyPortal'
import { useT } from '../../i18n'
import SheetHandle from '../common/SheetHandle'

const LIST_COLORS = ['#7A9E7E', '#D4A853', 'var(--color-error)', '#2980B9', '#8E44AD', '#E67E22', '#5A6B7A', '#16A085']
const LIST_EMOJIS = ['🙏', '👨‍👩‍👧', '🌍', '🏥', '💼', '🛡️', '💔', '➕', '🌅', '⭐', '🕊️', '🔥', '💡', '🌿', '🎯', '❤️', '🌸', '📖', '🌟', '🤲']

// ─── CreateListSheet ──────────────────────────────────────────
function CreateListSheet({ onClose, onCreate }) {
  const { t } = useT()
  const [name, setName] = useState('')
  const [icon, setIcon] = useState('🙏')
  const [color, setColor] = useState('#7A9E7E')
  const [description, setDescription] = useState('')
  const [saving, setSaving] = useState(false)
  const { showToast } = useToast()

  async function handleCreate() {
    if (!name.trim()) return
    setSaving(true)
    try {
      await onCreate({ name: name.trim(), icon, color, description: description.trim() || null })
      showToast(t('Liste erstellt ✓'))
      onClose()
    } catch {
      showToast(t('Fehler beim Erstellen'), 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <BodyPortal>
      <div onClick={onClose} style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.5)', zIndex: 40 }} />
      <div style={{
        position: 'fixed', bottom: 0, left: '50%', transform: 'translateX(-50%)',
        width: '100%', maxWidth: 480, backgroundColor: 'var(--color-white)',
        borderRadius: '20px 20px 0 0', zIndex: 50,
        padding: '16px 20px calc(88px + env(safe-area-inset-bottom, 0px))',
        animation: 'sheetSlideUp 0.3s ease-out', maxHeight: '90vh', overflowY: 'auto',
      }}>
        <SheetHandle onClose={onClose} margin="0 auto 16px" />
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
          <h3 style={{ fontFamily: 'var(--font-ui)', fontSize: 20, fontWeight: 700, color: 'var(--color-text)', margin: 0 }}>{t('Neue Gebetsliste')}</h3>
          <button onClick={onClose} style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'var(--color-text-muted)', padding: 4 }}>
            <X size={18} />
          </button>
        </div>

        <label style={lbl}>{t('Emoji wählen')}</label>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 16 }}>
          {LIST_EMOJIS.map(e => (
            <button
              key={e}
              onClick={() => setIcon(e)}
              style={{
                width: 40, height: 40, borderRadius: 10, fontSize: 20, cursor: 'pointer',
                border: `2px solid ${icon === e ? 'var(--color-accent)' : 'var(--color-warm-3)'}`,
                background: icon === e ? 'var(--color-warm-4)' : 'none',
              }}
            >
              {e}
            </button>
          ))}
        </div>

        <label style={lbl}>{t('Name der Liste *')}</label>
        <input
          autoFocus
          value={name}
          onChange={e => setName(e.target.value)}
          placeholder={t('z.B. Familie, Mission, Täglich …')}
          style={inp}
        />

        <label style={{ ...lbl, marginTop: 14 }}>{t('Beschreibung (optional)')}</label>
        <input
          value={description}
          onChange={e => setDescription(e.target.value)}
          placeholder={t('Kurze Beschreibung…')}
          style={inp}
        />

        <label style={{ ...lbl, marginTop: 14 }}>{t('Farbe')}</label>
        <div style={{ display: 'flex', gap: 8, marginBottom: 20 }}>
          {LIST_COLORS.map(c => (
            <button
              key={c}
              onClick={() => setColor(c)}
              style={{
                width: 32, height: 32, borderRadius: '50%', backgroundColor: c,
                border: color === c ? '3px solid var(--color-text)' : '2px solid transparent',
                cursor: 'pointer', flexShrink: 0,
              }}
            />
          ))}
        </div>

        <button
          onClick={handleCreate}
          disabled={!name.trim() || saving}
          style={{
            width: '100%', padding: '14px 0', borderRadius: 14, border: 'none',
            backgroundColor: name.trim() ? 'var(--color-accent)' : 'var(--color-fill)',
            color: name.trim() ? 'var(--color-on-accent)' : 'var(--color-text-tertiary)', fontFamily: 'var(--font-ui)', fontSize: 15, fontWeight: 600,
            cursor: name.trim() ? 'pointer' : 'not-allowed',
          }}
        >
          {saving ? t('Erstelle…') : t('Liste erstellen')}
        </button>
      </div>
    </BodyPortal>
  )
}

// ─── ListTile ─────────────────────────────────────────────────
// Karten im Theme des Feeds: dunkle/helle Oberfläche + Rahmen statt grelle
// Vollfarben; die Listenfarbe dient nur noch als dezenter Akzent am Icon.
function ListTile({ list, onClick }) {
  const { t } = useT()
  return (
    <button
      onClick={onClick}
      style={{
        flexShrink: 0, width: 130, borderRadius: 16, padding: '14px 12px',
        backgroundColor: 'var(--color-bg-secondary)', border: '1px solid var(--color-border)',
        cursor: 'pointer', textAlign: 'left',
        transition: 'transform 0.15s, box-shadow 0.15s',
      }}
      onMouseDown={e => { e.currentTarget.style.transform = 'scale(0.96)' }}
      onMouseUp={e => { e.currentTarget.style.transform = 'scale(1)' }}
      onMouseLeave={e => { e.currentTarget.style.transform = 'scale(1)' }}
    >
      <div style={{
        width: 34, height: 34, borderRadius: 10, marginBottom: 8,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontSize: 17, lineHeight: 1, backgroundColor: (list.color || '#7A9E7E') + '26',
      }}>
        {list.icon}
      </div>
      <p style={{
        fontFamily: 'var(--font-ui)', fontSize: 13, fontWeight: 700,
        color: 'var(--color-text)', margin: '0 0 4px', overflow: 'hidden',
        textOverflow: 'ellipsis', whiteSpace: 'nowrap',
      }}>
        {list.name}
      </p>
      <p style={{ fontFamily: 'var(--font-ui)', fontSize: 11, color: 'var(--color-text-tertiary)', margin: 0 }}>
        {list.itemCount} {list.itemCount === 1 ? t('Anliegen') : t('Anliegen')}
      </p>
    </button>
  )
}

// ─── Skeleton für Listen ──────────────────────────────────────
function ListSkeleton() {
  return (
    <div style={{ flexShrink: 0, width: 130, height: 96, borderRadius: 16, backgroundColor: 'var(--color-bg-secondary)', animation: 'pulse 1.5s ease-in-out infinite' }} />
  )
}

// ─── PrayerListsSection ───────────────────────────────────────
export default function PrayerListsSection({ variant = 'full', expandSignal = 0 }) {
  const { t } = useT()
  const navigate = useNavigate()
  const { user } = useAuth()
  const { lists, loading, createList } = usePrayerLists()
  const [showCreate, setShowCreate] = useState(false)
  const [answeredCount, setAnsweredCount] = useState(0)
  const [expanded, setExpanded] = useState(expandSignal > 0)
  // Deep-Link (/prayers?open=lists): von außen aufklappen
  useEffect(() => { if (expandSignal > 0) setExpanded(true) }, [expandSignal])
  const compact = variant === 'compact'

  useEffect(() => {
    if (!user || compact) return
    Promise.all([
      supabase.from('personal_prayer_requests').select('*', { count: 'exact', head: true }).eq('owner_id', user.id).eq('is_answered', true),
      supabase.from('prayer_requests').select('*', { count: 'exact', head: true }).eq('owner_id', user.id).eq('is_answered', true),
    ]).then(([{ count: c1 }, { count: c2 }]) => {
      setAnsweredCount((c1 || 0) + (c2 || 0))
    })
  }, [user?.id, compact]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div style={{ margin: compact ? 0 : '12px 0 0', borderBottom: compact ? 'none' : '1px solid var(--color-border)' }}>
      {/* Header – anklickbar zum Auf-/Zuklappen, damit die Liste nicht
          dauerhaft Platz über dem Gebetsmodus-Button wegnimmt. */}
      <button
        onClick={() => setExpanded(v => !v)}
        style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          width: '100%', padding: '0 16px 10px', border: 'none', background: 'none', cursor: 'pointer',
        }}
      >
        <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span style={{ fontFamily: 'var(--font-ui)', fontSize: 11, fontWeight: 600, color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>{t('Meine Listen')}</span>
          {!loading && lists.length > 0 && (
            <span style={{
              fontFamily: 'var(--font-ui)', fontSize: 11, fontWeight: 700, color: 'var(--color-text-tertiary)',
              backgroundColor: 'var(--color-bg-secondary)', borderRadius: 20, padding: '1px 7px',
            }}>
              {lists.length}
            </span>
          )}
        </span>
        <span style={{ display: 'flex', alignItems: 'center', color: 'var(--color-text-muted)' }}>
          {expanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </span>
      </button>

      {expanded && (
        <>
          <div style={{ display: 'flex', justifyContent: 'flex-end', padding: '0 16px 8px' }}>
            <button
              onClick={() => setShowCreate(true)}
              style={{ display: 'flex', alignItems: 'center', gap: 4, border: 'none', background: 'none', cursor: 'pointer', color: 'var(--color-accent-dark)', fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: 600, padding: '4px 0' }}
            >
              <Plus size={14} />{' '}{t('Neue Liste')}</button>
          </div>

          {/* Horizontal-Scroll-Reihe */}
          <div style={{ display: 'flex', gap: 10, overflowX: 'auto', padding: '0 16px 16px', scrollbarWidth: 'none', WebkitOverflowScrolling: 'touch' }}>
            {loading && [1, 2, 3].map(i => <ListSkeleton key={i} />)}

            {!loading && lists.length === 0 && (
              <button
                onClick={() => setShowCreate(true)}
                style={{
                  flexShrink: 0, width: 130, height: 96, borderRadius: 16,
                  border: '2px dashed var(--color-border)', background: 'none',
                  cursor: 'pointer', display: 'flex', flexDirection: 'column',
                  alignItems: 'center', justifyContent: 'center', gap: 6,
                }}
              >
                <Plus size={20} color="var(--color-accent)" />
                <span style={{ fontFamily: 'var(--font-ui)', fontSize: 12, color: 'var(--color-accent-dark)', fontWeight: 600 }}>{t('Liste erstellen')}</span>
              </button>
            )}

            {!loading && lists.map(list => (
              <ListTile
                key={list.id}
                list={list}
                onClick={() => navigate(`/prayer/list/${list.id}`)}
              />
            ))}
          </div>

          {/* Erhörte Gebete Link */}
          {!compact && answeredCount > 0 && (
            <div style={{ padding: '0 16px 14px' }}>
              <button
                onClick={() => navigate('/prayer/answered')}
                style={{
                  display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                  width: '100%', padding: '11px 14px', borderRadius: 12,
                  backgroundColor: 'color-mix(in srgb, var(--color-success) 14%, transparent)', border: '1px solid transparent',
                  cursor: 'pointer', transition: 'opacity 0.15s',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: 16 }}>🎉</span>
                  <span style={{ fontFamily: 'var(--font-ui)', fontSize: 13, fontWeight: 600, color: 'var(--color-success-text)' }}>{t('Erhörte Gebete')}</span>
                </div>
                <span style={{
                  fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: 700,
                  backgroundColor: 'var(--color-success)', color: 'white',
                  borderRadius: 20, padding: '2px 8px',
                }}>
                  {answeredCount} ✓
                </span>
              </button>
            </div>
          )}
        </>
      )}

      {showCreate && (
        <CreateListSheet
          onClose={() => setShowCreate(false)}
          onCreate={createList}
        />
      )}
    </div>
  )
}

const lbl = { display: 'block', fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: 500, color: 'var(--color-text-muted)', marginBottom: 6 }
const inp = { width: '100%', padding: '11px 13px', borderRadius: 12, border: '1.5px solid var(--color-warm-3)', backgroundColor: 'var(--color-bg)', fontFamily: 'var(--font-ui)', fontSize: 14, color: 'var(--color-text)', display: 'block' }
