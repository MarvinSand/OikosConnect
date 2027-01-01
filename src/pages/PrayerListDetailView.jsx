import { useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { ArrowLeft, Pencil, Plus, X, Check } from 'lucide-react'
import NotFoundState from '../components/common/NotFoundState'
import { usePrayerListDetail } from '../hooks/usePrayerListDetail'
import { usePrayerLists } from '../hooks/usePrayerLists'
import { usePrayerUpdates } from '../hooks/usePrayerUpdates'
import { useAnsweredPrayers } from '../hooks/useAnsweredPrayers'
import { offerTestimony } from '../lib/testimony'
import { useAuth } from '../hooks/useAuth'
import { useToast } from '../context/ToastContext'
import { supabase } from '../lib/supabase'
import GuidedPrayerMode from '../components/prayer/GuidedPrayerMode'
import PrayerCardList from '../components/prayer/PrayerCardList'
import { KIND_OIKOS, KIND_PERSONAL } from '../lib/prayerModel'
import Confetti from '../components/ui/Confetti'
import { useT, tr, getLang, getLocale } from '../i18n'
import SheetHandle from '../components/common/SheetHandle'

// ─── Ampel ───────────────────────────────────────────────────
function AmpelBar({ ampel }) {
  return <div style={{ width: 4, borderRadius: 4, backgroundColor: ampel.color, flexShrink: 0 }} />
}

function AmpelLabel({ ampel }) {
  if (ampel.status === 'green') return null
  return (
    <span style={{
      fontFamily: 'var(--font-ui)', fontSize: 10, fontWeight: ampel.status === 'red' ? 700 : 400,
      color: ampel.color, display: 'block', marginTop: 2,
    }}>
      {ampel.label}
    </span>
  )
}

// ─── Anliegen hinzufügen Sheet ────────────────────────────────
function AddItemSheet({ listId, existingIds, onClose, onAdded }) {
  const { t } = useT()
  const { user } = useAuth()
  const [search, setSearch] = useState('')
  const [results, setResults] = useState([])
  const [loading, setLoading] = useState(false)
  const [adding, setAdding] = useState(null)
  const { showToast } = useToast()

  async function doSearch(q) {
    setSearch(q)
    if (!q.trim()) { setResults([]); return }
    setLoading(true)
    const [{ data: personal }, { data: oikos }] = await Promise.all([
      supabase.from('personal_prayer_requests')
        .select('id, title, owner_id, profiles!owner_id(full_name, username)')
        .ilike('title', `%${q}%`)
        .eq('is_answered', false)
        .limit(20),
      // owner_id verweist hier auf auth.users, ein Profil-Embed ließe die ganze Abfrage scheitern
      supabase.from('prayer_requests')
        .select('id, title, owner_id, oikos_people!person_id(name)')
        .ilike('title', `%${q}%`)
        .eq('is_answered', false)
        .limit(20),
    ])
    const personalItems = (personal || []).map(r => ({ ...r, _type: 'personal' }))
    const oikosItems = (oikos || []).map(r => ({ ...r, _type: 'oikos' }))
    setResults([...personalItems, ...oikosItems].filter(r => !existingIds.has(r.id)))
    setLoading(false)
  }

  async function handleAdd(req) {
    setAdding(req.id)
    try {
      await onAdded(req.id, req._type)
      showToast(t('Zur Liste hinzugefügt ✓'))
    } catch {
      showToast(t('Fehler'), 'error')
    } finally {
      setAdding(null)
    }
  }

  return (
    <>
      <div onClick={onClose} style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.5)', zIndex: 40 }} />
      <div style={{ position: 'fixed', bottom: 0, left: '50%', transform: 'translateX(-50%)', width: '100%', maxWidth: 480, backgroundColor: 'var(--color-white)', borderRadius: '20px 20px 0 0', zIndex: 50, padding: '16px 20px calc(88px + env(safe-area-inset-bottom, 0px))', maxHeight: '80vh', overflowY: 'auto', animation: 'sheetSlideUp 0.3s ease-out' }}>
        <SheetHandle onClose={onClose} margin="0 auto 16px" />
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
          <h3 style={{ fontFamily: 'var(--font-ui)', fontSize: 18, fontWeight: 700, color: 'var(--color-text)', margin: 0 }}>{t('Anliegen hinzufügen')}</h3>
          <button onClick={onClose} style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'var(--color-text-muted)', padding: 4 }}><X size={18} /></button>
        </div>
        <input
          autoFocus type="text" value={search} onChange={e => doSearch(e.target.value)}
          placeholder={t('Anliegen suchen...')}
          style={{ width: '100%', padding: '11px 13px', borderRadius: 12, border: '1.5px solid var(--color-warm-3)', backgroundColor: 'var(--color-bg)', fontFamily: 'var(--font-ui)', fontSize: 14, color: 'var(--color-text)', display: 'block', marginBottom: 12 }}
        />
        {loading && <p style={{ fontFamily: 'var(--font-ui)', fontSize: 13, color: 'var(--color-text-muted)', textAlign: 'center' }}>{t('Suche…')}</p>}
        {!loading && search && results.length === 0 && (
          <p style={{ fontFamily: 'var(--font-ui)', fontSize: 13, color: 'var(--color-text-muted)', textAlign: 'center', }}>{t('Keine Ergebnisse')}</p>
        )}
        {results.map(req => (
          <div key={req.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 0', borderBottom: '1px solid var(--color-warm-3)' }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <p style={{ fontFamily: 'var(--font-ui)', fontSize: 14, fontWeight: 600, color: 'var(--color-text)', margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{req.title}</p>
              <p style={{ fontFamily: 'var(--font-ui)', fontSize: 11, color: 'var(--color-text-muted)', margin: 0 }}>
                {req._type === 'personal'
                  ? `${req.profiles?.full_name || req.profiles?.username || t('Unbekannt')} · ${t('Persönlich')}`
                  : [req.oikos_people?.name && t('Für {name}', { name: req.oikos_people.name }), t('Oikos')].filter(Boolean).join(' · ')}
              </p>
            </div>
            <button
              onClick={() => handleAdd(req)} disabled={adding === req.id}
              style={{ padding: '6px 14px', borderRadius: 10, border: 'none', backgroundColor: 'var(--color-accent)', color: 'var(--color-on-accent)', fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: 600, cursor: 'pointer', flexShrink: 0, marginLeft: 10 }}
            >
              {adding === req.id ? '…' : t('+ Hinzufügen')}
            </button>
          </div>
        ))}
      </div>
    </>
  )
}

// ─── Edit-Liste Sheet ─────────────────────────────────────────
const LIST_COLORS = ['#7A9E7E', '#D4A853', 'var(--color-error)', '#2980B9', '#8E44AD', '#2C3E50', '#ECF0F1', '#E67E22']
const LIST_EMOJIS = ['🙏', '👨‍👩‍👧', '🌍', '🏥', '💼', '🛡️', '💔', '➕', '🌅', '⭐', '🕊️', '🔥', '💡', '🌿', '🎯', '❤️', '🌸', '📖', '🌟', '🤲']

function EditListSheet({ list, onClose, onSave, onDelete }) {
  const { t } = useT()
  const [name, setName] = useState(list.name)
  const [icon, setIcon] = useState(list.icon)
  const [color, setColor] = useState(list.color)
  const [description, setDescription] = useState(list.description || '')
  const [saving, setSaving] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const { showToast } = useToast()

  async function handleSave() {
    if (!name.trim()) return
    setSaving(true)
    try {
      await onSave({ name: name.trim(), icon, color, description: description.trim() || null })
      showToast(t('Liste aktualisiert ✓'))
      onClose()
    } catch { showToast(t('Fehler'), 'error') }
    finally { setSaving(false) }
  }

  return (
    <>
      <div onClick={onClose} style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.5)', zIndex: 40 }} />
      <div style={{ position: 'fixed', bottom: 0, left: '50%', transform: 'translateX(-50%)', width: '100%', maxWidth: 480, backgroundColor: 'var(--color-white)', borderRadius: '20px 20px 0 0', zIndex: 50, padding: '16px 20px calc(88px + env(safe-area-inset-bottom, 0px))', maxHeight: '90vh', overflowY: 'auto', animation: 'sheetSlideUp 0.3s ease-out' }}>
        <SheetHandle onClose={onClose} margin="0 auto 16px" />
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
          <h3 style={{ fontFamily: 'var(--font-ui)', fontSize: 18, fontWeight: 700, color: 'var(--color-text)', margin: 0 }}>{t('Liste bearbeiten')}</h3>
          <button onClick={onClose} style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'var(--color-text-muted)', padding: 4 }}><X size={18} /></button>
        </div>

        <label style={lbl}>{t('Emoji')}</label>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 16 }}>
          {LIST_EMOJIS.map(e => (
            <button key={e} onClick={() => setIcon(e)}
              style={{ width: 40, height: 40, borderRadius: 10, border: `2px solid ${icon === e ? 'var(--color-accent)' : 'var(--color-warm-3)'}`, background: icon === e ? 'var(--color-warm-4)' : 'none', fontSize: 20, cursor: 'pointer' }}>
              {e}
            </button>
          ))}
        </div>

        <label style={lbl}>{t('Name *')}</label>
        <input value={name} onChange={e => setName(e.target.value)} style={inp} />
        <label style={{ ...lbl, marginTop: 14 }}>{t('Beschreibung')}</label>
        <input value={description} onChange={e => setDescription(e.target.value)} style={inp} placeholder={t('Optional')} />
        <label style={{ ...lbl, marginTop: 14 }}>{t('Farbe')}</label>
        <div style={{ display: 'flex', gap: 8, marginBottom: 20 }}>
          {LIST_COLORS.map(c => (
            <button key={c} onClick={() => setColor(c)}
              style={{ width: 32, height: 32, borderRadius: '50%', backgroundColor: c, border: color === c ? '3px solid var(--color-text)' : '2px solid transparent', cursor: 'pointer', flexShrink: 0 }} />
          ))}
        </div>

        <button onClick={handleSave} disabled={!name.trim() || saving}
          style={{ width: '100%', padding: '13px 0', borderRadius: 12, border: 'none', backgroundColor: name.trim() ? 'var(--color-accent)' : 'var(--color-fill)', color: name.trim() ? 'var(--color-on-accent)' : 'var(--color-text-tertiary)', fontFamily: 'var(--font-ui)', fontSize: 14, fontWeight: 600, cursor: name.trim() ? 'pointer' : 'not-allowed', marginBottom: 10 }}>
          {saving ? t('Speichere…') : t('Änderungen speichern')}
        </button>

        {!confirmDelete ? (
          <button onClick={() => setConfirmDelete(true)}
            style={{ width: '100%', padding: '12px 0', borderRadius: 12, border: '1.5px solid #E8C0B8', background: 'none', fontFamily: 'var(--font-ui)', fontSize: 14, color: 'var(--color-error)', cursor: 'pointer' }}>{t('Liste löschen')}</button>
        ) : (
          <div style={{ display: 'flex', gap: 8 }}>
            <button onClick={() => setConfirmDelete(false)} style={{ flex: 1, padding: '12px 0', borderRadius: 12, border: '1.5px solid var(--color-warm-3)', background: 'none', fontFamily: 'var(--font-ui)', fontSize: 14, color: 'var(--color-text-muted)', cursor: 'pointer' }}>{t('Abbrechen')}</button>
            <button onClick={onDelete} style={{ flex: 1, padding: '12px 0', borderRadius: 12, border: 'none', backgroundColor: 'var(--color-error)', color: 'white', fontFamily: 'var(--font-ui)', fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>{t('Ja, löschen')}</button>
          </div>
        )}
      </div>
    </>
  )
}

// ─── Answered Sheet ───────────────────────────────────────────
function AnsweredSheet({ item, onClose, onConfirm }) {
  const { t } = useT()
  const [note, setNote] = useState('')
  const [share, setShare] = useState(false)
  const [saving, setSaving] = useState(false)

  async function handleConfirm() {
    setSaving(true)
    try {
      await onConfirm(item, { note, shareAsTestimony: share })
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <div onClick={onClose} style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.5)', zIndex: 40 }} />
      <div style={{ position: 'fixed', bottom: 0, left: '50%', transform: 'translateX(-50%)', width: '100%', maxWidth: 480, backgroundColor: 'var(--color-white)', borderRadius: '20px 20px 0 0', zIndex: 50, padding: '16px 20px calc(88px + env(safe-area-inset-bottom, 0px))', animation: 'sheetSlideUp 0.3s ease-out', maxHeight: '80vh', overflowY: 'auto' }}>
        <SheetHandle onClose={onClose} margin="0 auto 16px" />
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
          <h3 style={{ fontFamily: 'var(--font-ui)', fontSize: 20, fontWeight: 700, color: 'var(--color-text)', margin: 0 }}>{t('🎉 Gebet erhört!')}</h3>
          <button onClick={onClose} style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'var(--color-text-muted)', padding: 4 }}><X size={18} /></button>
        </div>
        <p style={{ fontFamily: 'var(--font-ui)', fontSize: 13, color: 'var(--color-text-muted)', margin: '0 0 20px', lineHeight: 1.5 }}>
          „{item.request?.title}"
        </p>

        <label style={lbl}>{t('Wie wurde es erhört? (optional, aber ermutigend!)')}</label>
        <div style={{ position: 'relative', marginBottom: 16 }}>
          <textarea
            autoFocus value={note} onChange={e => setNote(e.target.value.slice(0, 500))}
            placeholder={t('Was hat Gott getan? ...')}
            rows={3}
            style={{ ...inp, resize: 'none' }}
          />
          <span style={{ position: 'absolute', bottom: 8, right: 12, fontFamily: 'var(--font-ui)', fontSize: 11, color: 'var(--color-text-light)' }}>
            {note.length}/500
          </span>
        </div>

        <label style={lbl}>{t('Als Zeugnis teilen?')}</label>
        <button
          onClick={() => setShare(v => !v)}
          style={{
            display: 'flex', alignItems: 'center', gap: 12,
            width: '100%', padding: '12px 14px', borderRadius: 12,
            border: `1.5px solid ${share ? 'var(--color-success)' : 'var(--color-warm-3)'}`,
            backgroundColor: share ? 'color-mix(in srgb, var(--color-success) 14%, transparent)' : 'var(--color-bg)',
            cursor: 'pointer', marginBottom: 24, textAlign: 'left',
          }}
        >
          <div style={{
            width: 24, height: 24, borderRadius: 6,
            backgroundColor: share ? 'var(--color-success)' : 'var(--color-warm-3)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
          }}>
            {share && <Check size={14} color="white" />}
          </div>
          <div>
            <p style={{ fontFamily: 'var(--font-ui)', fontSize: 13, fontWeight: 600, color: share ? 'var(--color-success)' : 'var(--color-text)', margin: 0 }}>{t('Mit der Community teilen')}</p>
            <p style={{ fontFamily: 'var(--font-ui)', fontSize: 11, color: 'var(--color-text-muted)', margin: '2px 0 0', lineHeight: 1.4 }}>{t('Erscheint im Feed als Lobpreis')}</p>
          </div>
        </button>

        <button
          onClick={handleConfirm}
          disabled={saving}
          style={{
            width: '100%', padding: '14px 0', borderRadius: 12, border: 'none',
            backgroundColor: 'var(--color-success)', color: 'white',
            fontFamily: 'var(--font-ui)', fontSize: 15, fontWeight: 700,
            cursor: saving ? 'default' : 'pointer',
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
          }}
        >
          <Check size={16} />
          {saving ? t('Speichere…') : t('Erhört markieren')}
        </button>
      </div>
    </>
  )
}

// ─── Update Sheet ─────────────────────────────────────────────
const UPDATE_TYPES = [
  { key: 'update', emoji: '📝', get label() { return tr('Update') } },
  { key: 'answered', emoji: '🙌', get label() { return tr('Erhört!') } },
  { key: 'new_situation', emoji: '🔄', get label() { return tr('Neue Wendung') } },
  { key: 'encouragement', emoji: '💪', get label() { return tr('Ermutigung') } },
  { key: 'praise', emoji: '🎉', get label() { return tr('Lobpreis') } },
]

function UpdateSheet({ item, onClose, onSave }) {
  const { t } = useT()
  const [content, setContent] = useState('')
  const [updateType, setUpdateType] = useState('update')
  const [isPublic, setIsPublic] = useState(true)
  const [saving, setSaving] = useState(false)
  const { updates, loading: updatesLoading, addUpdate } = usePrayerUpdates(item.request?.id, item.type)

  async function handleSave() {
    if (!content.trim()) return
    setSaving(true)
    try {
      await addUpdate({ content, updateType, isPublic })
      await onSave(updateType)
      onClose()
    } catch {
      // handled in hook
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <div onClick={onClose} style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.5)', zIndex: 40 }} />
      <div style={{ position: 'fixed', bottom: 0, left: '50%', transform: 'translateX(-50%)', width: '100%', maxWidth: 480, backgroundColor: 'var(--color-white)', borderRadius: '20px 20px 0 0', zIndex: 50, padding: '16px 20px calc(88px + env(safe-area-inset-bottom, 0px))', animation: 'sheetSlideUp 0.3s ease-out', maxHeight: '85vh', overflowY: 'auto' }}>
        <SheetHandle onClose={onClose} margin="0 auto 16px" />
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
          <h3 style={{ fontFamily: 'var(--font-ui)', fontSize: 18, fontWeight: 700, color: 'var(--color-text)', margin: 0 }}>{t('Update hinzufügen')}</h3>
          <button onClick={onClose} style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'var(--color-text-muted)', padding: 4 }}><X size={18} /></button>
        </div>
        <p style={{ fontFamily: 'var(--font-ui)', fontSize: 12, color: 'var(--color-text-muted)', margin: '0 0 16px' }}>
          „{item.request?.title}"
        </p>

        {/* Update type selector */}
        <label style={lbl}>{t('Art des Updates')}</label>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 16 }}>
          {UPDATE_TYPES.map(t => (
            <button
              key={t.key}
              onClick={() => setUpdateType(t.key)}
              style={{
                padding: '8px 12px', borderRadius: 20, cursor: 'pointer',
                border: `1.5px solid ${updateType === t.key ? 'var(--color-accent)' : 'var(--color-warm-3)'}`,
                backgroundColor: updateType === t.key ? 'var(--color-warm-4)' : 'transparent',
                fontFamily: 'var(--font-ui)', fontSize: 13,
                color: updateType === t.key ? 'var(--color-warm-1)' : 'var(--color-text-muted)',
                fontWeight: updateType === t.key ? 600 : 400,
              }}
            >
              {t.emoji} {t.label}
            </button>
          ))}
        </div>

        <label style={lbl}>{t('Was ist passiert?')}</label>
        <div style={{ position: 'relative', marginBottom: 16 }}>
          <textarea
            autoFocus value={content} onChange={e => setContent(e.target.value.slice(0, 500))}
            placeholder={t('Teile, was Gott tut…')}
            rows={3}
            style={{ ...inp, resize: 'none' }}
          />
          <span style={{ position: 'absolute', bottom: 8, right: 12, fontFamily: 'var(--font-ui)', fontSize: 11, color: 'var(--color-text-light)' }}>
            {content.length}/500
          </span>
        </div>

        <label style={lbl}>{t('Sichtbarkeit')}</label>
        <div style={{ display: 'flex', gap: 8, marginBottom: 20 }}>
          {[
            [true, '🌐', tr('Öffentlich')],
            [false, '🔒', tr('Nur für mich')],
          ].map(([val, icon, label]) => (
            <button
              key={String(val)} onClick={() => setIsPublic(val)}
              style={{
                flex: 1, padding: '10px 8px', borderRadius: 10, cursor: 'pointer',
                border: `1.5px solid ${isPublic === val ? 'var(--color-accent)' : 'var(--color-warm-3)'}`,
                backgroundColor: isPublic === val ? 'var(--color-warm-4)' : 'var(--color-bg)',
                fontFamily: 'var(--font-ui)', fontSize: 12,
                color: isPublic === val ? 'var(--color-warm-1)' : 'var(--color-text-muted)',
                fontWeight: isPublic === val ? 600 : 400,
              }}
            >
              {icon} {label}
            </button>
          ))}
        </div>

        {/* Previous updates */}
        {!updatesLoading && updates.length > 0 && (
          <div style={{ marginBottom: 16, padding: '12px 0', borderTop: '1px solid var(--color-warm-3)' }}>
            <p style={{ fontFamily: 'var(--font-ui)', fontSize: 11, fontWeight: 600, color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: '0.4px', marginBottom: 8 }}>{t('Bisheriger Verlauf ({length})', { length: updates.length })}</p>
            {updates.slice(0, 3).map(u => {
              const typeInfo = UPDATE_TYPES.find(t => t.key === u.update_type) || UPDATE_TYPES[0]
              return (
                <div key={u.id} style={{ padding: '8px 0', borderBottom: '1px solid var(--color-warm-3)', display: 'flex', gap: 8 }}>
                  <span style={{ fontSize: 14, flexShrink: 0, marginTop: 1 }}>{typeInfo.emoji}</span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p style={{ fontFamily: 'var(--font-ui)', fontSize: 13, color: 'var(--color-text)', margin: '0 0 2px', lineHeight: 1.45 }}>
                      {u.content}
                    </p>
                    <p style={{ fontFamily: 'var(--font-ui)', fontSize: 11, color: 'var(--color-text-light)', margin: 0 }}>
                      {new Date(u.created_at).toLocaleDateString(getLocale(), { day: 'numeric', month: 'long' })}
                    </p>
                  </div>
                </div>
              )
            })}
          </div>
        )}

        <button
          onClick={handleSave}
          disabled={!content.trim() || saving}
          style={{
            width: '100%', padding: '13px 0', borderRadius: 12, border: 'none',
            backgroundColor: content.trim() ? 'var(--color-accent)' : 'var(--color-fill)',
            color: content.trim() ? 'var(--color-on-accent)' : 'var(--color-text-tertiary)', fontFamily: 'var(--font-ui)', fontSize: 14, fontWeight: 600,
            cursor: content.trim() ? 'pointer' : 'not-allowed',
          }}
        >
          {saving ? t('Speichere…') : t('Update speichern')}
        </button>
      </div>
    </>
  )
}

// ─── Main ─────────────────────────────────────────────────────
export default function PrayerListDetailView() {
  const { t } = useT()
  const { listId } = useParams()
  const navigate = useNavigate()
  const { showToast } = useToast()
  const { list, items, loading, addItem, removeItem, reload } = usePrayerListDetail(listId)
  const { updateList, deleteList } = usePrayerLists()
  const { markAnswered } = useAnsweredPrayers()

  const [showAddItem, setShowAddItem] = useState(false)
  const [showEdit, setShowEdit] = useState(false)
  const [showGuidedMode, setShowGuidedMode] = useState(false)
  const [answeredItem, setAnsweredItem] = useState(null)
  const [updateItem, setUpdateItem] = useState(null)
  const [confetti, setConfetti] = useState(false)

  const existingIds = new Set(items.map(i => i.request?.id).filter(Boolean))

  // Listen-Einträge auf die gemeinsame Gebets-Form bringen; Ampel und der
  // Listen-Eintrag bleiben je Gebet nachschlagbar.
  const listPrayers = items.map(i => i.prayer).filter(Boolean)
  const itemByKey = new Map(items
    .filter(i => i.request)
    .map(i => [`${i.type === 'oikos' ? KIND_OIKOS : KIND_PERSONAL}:${i.request.id}`, i]))
  const ampelByKey = new Map(items
    .filter(i => i.request)
    .map(i => [`${i.type === 'oikos' ? KIND_OIKOS : KIND_PERSONAL}:${i.request.id}`, i.ampel]))
  const activeItems = items.filter(i => !i.request?.is_answered)

  async function handleRemoveItem(itemId) {
    await removeItem(itemId)
    showToast(t('Aus Liste entfernt'))
  }

  async function handleSaveList(updates) {
    await updateList(listId, updates)
    await reload()
  }

  async function handleDeleteList() {
    await deleteList(listId)
    showToast(t('Liste gelöscht'))
    navigate('/prayers')
  }

  async function handleMarkAnswered(item, { note, shareAsTestimony }) {
    try {
      await markAnswered(item.request.id, item.type, { note, shareAsTestimony })
      await removeItem(item.itemId)
      setAnsweredItem(null)
      setConfetti(true)
      setTimeout(() => setConfetti(false), 3200)
      showToast(t('Gott ist treu! 🙏'))
      offerTestimony({ title: item.request.title, isPublic: item.type === 'personal' && item.request.visibility === 'public' })
    } catch {
      showToast(t('Fehler'), 'error')
    }
  }

  async function handleUpdateSaved(updateType) {
    if (updateType === 'answered') {
      showToast(t('Als erhört markiert 🎉'))
    } else {
      showToast(t('Update gespeichert ✓'))
    }
    await reload()
  }

  if (loading) {
    return (
      <div className="bg-bg min-h-full pb-24">
        <div style={{ padding: '16px', display: 'flex', alignItems: 'center', gap: 12, borderBottom: '1px solid var(--color-warm-3)', backgroundColor: 'var(--color-white)' }}>
          <div style={{ width: 80, height: 20, borderRadius: 8, backgroundColor: 'var(--color-warm-4)', animation: 'pulse 1.5s ease-in-out infinite' }} />
        </div>
        <div style={{ padding: 16 }}>
          {[1, 2, 3].map(i => (
            <div key={i} style={{ height: 72, borderRadius: 14, backgroundColor: 'var(--color-white)', marginBottom: 10, animation: 'pulse 1.5s ease-in-out infinite' }} />
          ))}
        </div>
      </div>
    )
  }

  if (!list) {
    return <NotFoundState title={t('Gebetsliste')} text={t('Liste nicht gefunden')} />
  }

  return (
    <div className="bg-bg min-h-full pb-24 page-col">
      <Confetti show={confetti} />

      {/* Header */}
      <div style={{ backgroundColor: list.color + '22', borderBottom: '1px solid var(--color-warm-3)', padding: '12px 16px', position: 'sticky', top: 0, zIndex: 10, backdropFilter: 'blur(8px)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <button onClick={() => navigate('/prayers')} style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'var(--color-text-muted)', padding: 6, borderRadius: 8, flexShrink: 0 }}>
            <ArrowLeft size={22} />
          </button>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: 22 }}>{list.icon}</span>
              <h1 style={{ fontFamily: 'var(--font-ui)', fontSize: 20, fontWeight: 700, color: 'var(--color-text)', margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {list.name}
              </h1>
            </div>
            {list.description && (
              <p style={{ fontFamily: 'var(--font-ui)', fontSize: 12, color: 'var(--color-text-muted)', margin: '2px 0 0' }}>
                {list.description}
              </p>
            )}
          </div>
          <button onClick={() => setShowEdit(true)} style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'var(--color-text-muted)', padding: 6 }}>
            <Pencil size={18} />
          </button>
        </div>
        <p style={{ fontFamily: 'var(--font-ui)', fontSize: 11, color: 'var(--color-text-muted)', margin: '8px 0 0 44px', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
          {items.length} {items.length === 1 ? t('Anliegen') : t('Anliegen')}
        </p>
      </div>

      {/* Gebetszeit starten Banner */}
      {activeItems.length > 0 && (
        <div style={{ padding: '12px 16px 0' }}>
          <button
            onClick={() => setShowGuidedMode(true)}
            style={{
              width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
              padding: '16px 20px', borderRadius: 16, border: 'none',
              background: 'linear-gradient(135deg, #1C6E96 0%, #0E3E57 100%)',
              cursor: 'pointer', boxShadow: '0 4px 16px rgba(90,200,250,0.25)',
              transition: 'transform 0.15s, box-shadow 0.15s',
            }}
            onMouseDown={e => { e.currentTarget.style.transform = 'scale(0.98)' }}
            onMouseUp={e => { e.currentTarget.style.transform = 'scale(1)' }}
            onMouseLeave={e => { e.currentTarget.style.transform = 'scale(1)' }}
          >
            <div style={{ textAlign: 'left' }}>
              <p style={{ fontFamily: 'var(--font-ui)', fontSize: 15, fontWeight: 700, color: 'white', margin: '0 0 2px' }}>{t('🕊 Gebetszeit starten')}</p>
              <p style={{ fontFamily: 'var(--font-ui)', fontSize: 12, color: 'rgba(255,255,255,0.65)', margin: 0 }}>
                {t(activeItems.length === 1 ? '{length} Anliegen · ca. {length2} Minute' : '{length} Anliegen · ca. {length2} Minuten', { length: activeItems.length, length2: activeItems.length })}</p>
            </div>
            <div style={{
              width: 36, height: 36, borderRadius: '50%',
              backgroundColor: 'rgba(255,255,255,0.15)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              color: 'white', fontSize: 16, flexShrink: 0,
            }}>
              ▶
            </div>
          </button>
        </div>
      )}

      {/* Inhalt */}
      <div style={{ padding: '16px 16px 0' }}>
        {items.length === 0 && (
          <div style={{ textAlign: 'center', padding: '48px 20px' }}>
            <span style={{ fontSize: 48, display: 'block', marginBottom: 16 }}>🔖</span>
            <p style={{ fontFamily: 'var(--font-ui)', fontSize: 15, color: 'var(--color-text-muted)', lineHeight: 1.7 }}>{t('Diese Liste ist noch leer.')}{'\n'}{t('Füge Anliegen hinzu indem du auf das +-Symbol tippst.')}</p>
          </div>
        )}

        {items.length > 0 && (
          <PrayerCardList
            prayers={listPrayers}
            onChanged={reload}
            // Ampel + Listen-Aktionen bleiben erhalten, stecken jetzt aber in
            // der gemeinsamen Gebets-Karte.
            extraBadge={p => {
              const ampel = ampelByKey.get(p.key)
              return ampel && ampel.status !== 'green' ? { label: ampel.label, color: ampel.color } : null
            }}
            extraMenuItems={p => {
              const item = itemByKey.get(p.key)
              if (!item) return []
              return [
                { label: t('📝 Update hinzufügen'), onClick: () => setUpdateItem(item) },
                { label: t('✓ Als erhört markieren'), onClick: () => setAnsweredItem(item) },
                { label: t('🗑 Aus Liste entfernen'), onClick: () => handleRemoveItem(item.itemId), danger: true },
              ]
            }}
          />
        )}
      </div>

      {/* FAB */}
      <button
        onClick={() => setShowAddItem(true)}
        aria-label={t('Hinzufügen')}
        style={{
          position: 'fixed', bottom: 'calc(var(--bottom-nav-h, 64px) + 16px)', right: 16,
          width: 48, height: 48, borderRadius: '50%', border: 'none',
          backgroundColor: 'var(--color-accent)', color: 'var(--color-on-accent)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          cursor: 'pointer', boxShadow: '0 4px 16px rgba(90,200,250,0.45)', zIndex: 20,
        }}
      >
        <Plus size={24} />
      </button>

      {/* Sheets */}
      {showAddItem && (
        <AddItemSheet
          listId={listId} existingIds={existingIds}
          onClose={() => setShowAddItem(false)}
          onAdded={async (reqId, type) => { await addItem(reqId, type) }}
        />
      )}
      {showEdit && (
        <EditListSheet
          list={list}
          onClose={() => setShowEdit(false)}
          onSave={handleSaveList}
          onDelete={handleDeleteList}
        />
      )}
      {answeredItem && (
        <AnsweredSheet
          item={answeredItem}
          onClose={() => setAnsweredItem(null)}
          onConfirm={handleMarkAnswered}
        />
      )}
      {updateItem && (
        <UpdateSheet
          item={updateItem}
          onClose={() => setUpdateItem(null)}
          onSave={handleUpdateSaved}
        />
      )}

      {/* Guided Prayer Mode – full screen overlay */}
      {showGuidedMode && (
        <GuidedPrayerMode
          items={activeItems}
          listId={listId}
          listName={list.name}
          onClose={() => {
            setShowGuidedMode(false)
            reload()
          }}
        />
      )}
    </div>
  )
}

const lbl = { display: 'block', fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: 500, color: 'var(--color-text-muted)', marginBottom: 6 }
const inp = { width: '100%', padding: '11px 13px', borderRadius: 12, border: '1.5px solid var(--color-warm-3)', backgroundColor: 'var(--color-bg)', fontFamily: 'var(--font-ui)', fontSize: 14, color: 'var(--color-text)', display: 'block' }
