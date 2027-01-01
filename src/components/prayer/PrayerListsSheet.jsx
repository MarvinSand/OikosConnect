import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Plus, X, ChevronRight } from 'lucide-react'
import { usePrayerLists } from '../../hooks/usePrayerLists'
import { useToast } from '../../context/ToastContext'
import BodyPortal from '../common/BodyPortal'
import { useT } from '../../i18n'
import SheetHandle from '../common/SheetHandle'
import '../foryou/foryou.css'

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
      <div onClick={onClose} style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.5)', zIndex: 60 }} />
      <div style={{
        position: 'fixed', bottom: 0, left: '50%', transform: 'translateX(-50%)',
        width: '100%', maxWidth: 480, backgroundColor: 'var(--color-white)',
        borderRadius: '20px 20px 0 0', zIndex: 70,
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

// ─── Meine Listen ─────────────────────────────────────────────
// Fenster mit allen Gebetslisten, geöffnet über die Kachel „Meine Listen“ im Feed
// (und den Link /prayers?open=lists).
export default function PrayerListsSheet({ onClose }) {
  const { t } = useT()
  const { lists, loading, createList } = usePrayerLists()
  const navigate = useNavigate()
  const [showCreate, setShowCreate] = useState(false)

  if (showCreate) return <CreateListSheet onClose={() => setShowCreate(false)} onCreate={createList} />

  return (
    <BodyPortal>
      <div className="fy-backdrop" onClick={onClose} />
      <div className="fy-sheet" role="dialog" aria-label={t('Meine Listen')}>
        <SheetHandle onClose={onClose} margin="0 auto 14px" />
        <div className="fy-sheet-head">
          <h3>{t('Meine Listen')}</h3>
          <button className="fy-text-btn" onClick={() => setShowCreate(true)}><Plus size={16} strokeWidth={2.6} aria-hidden />{t('Neue Liste')}</button>
        </div>
        <div className="set-group">
          {loading && !lists.length && [0, 1].map(i => <div key={i} className="set-row animate-pulse" style={{ height: 64 }} />)}
          {lists.map(list => (
            <button key={list.id} className="set-row" onClick={() => navigate(`/prayer/list/${list.id}`)}>
              <span className="set-icon" style={{ fontSize: 18, backgroundColor: `color-mix(in srgb, ${list.color || '#7A9E7E'} 18%, transparent)` }}>{list.icon}</span>
              <span className="fy-row-text"><b>{list.name}</b><small>{t('{n} Anliegen', { n: list.itemCount })}</small></span>
              <ChevronRight size={18} color="var(--color-text-tertiary)" aria-hidden />
            </button>
          ))}
          <button className="set-row" onClick={() => navigate('/prayer/answered')}>
            <span className="set-icon" style={{ fontSize: 18, backgroundColor: 'color-mix(in srgb, #30B158 18%, transparent)' }}>🎉</span>
            <span className="fy-row-text"><b>{t('Erhörte Gebete')}</b><small>{t('Was Gott schon getan hat')}</small></span>
            <ChevronRight size={18} color="var(--color-text-tertiary)" aria-hidden />
          </button>
        </div>
        {!loading && lists.length === 0 && (
          <p className="fy-sheet-hint">{t('Mit Listen sammelst du Anliegen, für die du regelmäßig beten möchtest, zum Beispiel „Familie“ oder „Täglich“.')}</p>
        )}
      </div>
    </BodyPortal>
  )
}

const lbl = { display: 'block', fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: 500, color: 'var(--color-text-muted)', marginBottom: 6 }
const inp = { width: '100%', padding: '11px 13px', borderRadius: 12, border: '1.5px solid var(--color-warm-3)', backgroundColor: 'var(--color-bg)', fontFamily: 'var(--font-ui)', fontSize: 14, color: 'var(--color-text)', display: 'block' }
