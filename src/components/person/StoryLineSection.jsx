import { useState, useEffect, useRef} from 'react'
import { Plus, MoreVertical, Globe, Lock, Pencil, Trash2 } from 'lucide-react'
import { useStoryLine } from '../../hooks/useStoryLine'
import { useToast } from '../../context/ToastContext'
import AnchoredMenu, { anchoredMenuItemStyle } from '../common/AnchoredMenu'
import { useT, tr, getLang, getLocale } from '../../i18n'

function formatEntryDate(dateStr) {
  if (!dateStr) return ''
  const d = new Date(dateStr + 'T00:00:00')
  const today = new Date()
  const todayStr = today.toISOString().slice(0, 10)
  if (dateStr === todayStr) return tr('Heute')
  const yesterday = new Date(today)
  yesterday.setDate(yesterday.getDate() - 1)
  if (dateStr === yesterday.toISOString().slice(0, 10)) return tr('Gestern')
  return d.toLocaleDateString(getLocale(), { day: 'numeric', month: 'long', year: 'numeric' })
}

function today() {
  return new Date().toISOString().slice(0, 10)
}

// ─── Inline Add/Edit Form ─────────────────────────────────────
function EntryForm({ initial, onSave, onCancel }) {
  const { t } = useT()
  const [text, setText] = useState(initial?.text || '')
  const [date, setDate] = useState(initial?.entry_date || today())
  const [isPublic, setIsPublic] = useState(initial?.is_public !== false)
  const [saving, setSaving] = useState(false)

  async function handleSave() {
    if (!text.trim()) return
    setSaving(true)
    await onSave({ text: text.trim(), entry_date: date, is_public: isPublic })
    setSaving(false)
  }

  return (
    <div style={{
      backgroundColor: 'var(--color-white)', borderRadius: 14,
      padding: '14px', border: '1.5px solid var(--color-warm-1)',
      marginLeft: 24,
    }}>
      <input
        type="date"
        value={date}
        max={today()}
        onChange={e => setDate(e.target.value)}
        style={{ width: '100%', padding: '8px 10px', borderRadius: 10, border: '1.5px solid var(--color-warm-3)', backgroundColor: 'var(--color-bg)', fontFamily: 'var(--font-ui)', fontSize: 13, color: 'var(--color-text)', display: 'block', marginBottom: 8 }}
      />
      <textarea
        autoFocus
        value={text}
        onChange={e => setText(e.target.value.slice(0, 5000))}
        placeholder={t('Was erlebt diese Person gerade?')}
        rows={3}
        style={{ width: '100%', padding: '9px 11px', borderRadius: 10, border: '1.5px solid var(--color-warm-3)', backgroundColor: 'var(--color-bg)', fontFamily: 'var(--font-ui)', fontSize: 13, color: 'var(--color-text)', resize: 'vertical', display: 'block', lineHeight: 1.5 }}
      />
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 10 }}>
        <button
          onClick={() => setIsPublic(v => !v)}
          style={{ display: 'flex', alignItems: 'center', gap: 5, background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'var(--font-ui)', fontSize: 12, color: 'var(--color-text-muted)', padding: 0 }}
        >
          {isPublic
            ? <><Globe size={13} color="var(--color-accent)" /> {t('Öffentlich')}</>
            : <><Lock size={13} /> {t('Privat')}</>}
        </button>
        <div style={{ display: 'flex', gap: 8 }}>
          <button onClick={onCancel} style={{ padding: '6px 12px', borderRadius: 8, border: '1px solid var(--color-warm-3)', background: 'none', fontFamily: 'var(--font-ui)', fontSize: 12, color: 'var(--color-text-muted)', cursor: 'pointer' }}>
            {t('Abbrechen')}
          </button>
          <button
            onClick={handleSave}
            disabled={!text.trim() || saving}
            style={{ padding: '6px 14px', borderRadius: 8, border: 'none', backgroundColor: text.trim() ? 'var(--color-accent)' : 'var(--color-fill)', color: text.trim() ? 'var(--color-on-accent)' : 'var(--color-text-tertiary)', fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: 600, cursor: text.trim() ? 'pointer' : 'not-allowed' }}
          >
            {saving ? '…' : t('Speichern')}
          </button>
        </div>
      </div>
    </div>
  )
}

// ─── Single Entry Row ─────────────────────────────────────────
function EntryRow({ entry, isOwner, onUpdate, onDelete }) {
  const { t } = useT()
  const [showMenu, setShowMenu] = useState(false)
  const menuBtnRef = useRef(null)
  const [editing, setEditing] = useState(false)
  const [showFull, setShowFull] = useState(false)

  const text = entry.text || ''
  const isLong = text.length > 200

  async function handleUpdate(updates) {
    await onUpdate(entry.id, updates)
    setEditing(false)
  }

  return (
    <div style={{ display: 'flex', gap: 0, position: 'relative' }}>
      {/* Timeline dot + line */}
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: 24, flexShrink: 0 }}>
        <div style={{ width: 10, height: 10, borderRadius: '50%', backgroundColor: 'var(--color-accent)', border: '2px solid var(--color-white)', flexShrink: 0, marginTop: 4, zIndex: 1 }} />
        <div style={{ flex: 1, width: 2, backgroundColor: 'var(--color-warm-3)', minHeight: 16 }} />
      </div>

      {/* Content */}
      <div style={{ flex: 1, paddingLeft: 10, paddingBottom: 18 }}>
        {editing ? (
          <EntryForm
            initial={entry}
            onSave={handleUpdate}
            onCancel={() => setEditing(false)}
          />
        ) : (
          <>
            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8, marginBottom: 5 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{ fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: 600, color: 'var(--color-accent-dark)' }}>
                  {formatEntryDate(entry.entry_date)}
                </span>
                {!entry.is_public && isOwner && (
                  <Lock size={10} color="var(--color-text-light)" />
                )}
              </div>
              {isOwner && (
                <div style={{ flexShrink: 0 }}>
                  <button
                    ref={menuBtnRef}
                    onClick={() => setShowMenu(v => !v)}
                    style={{ border: 'none', background: 'none', cursor: 'pointer', padding: '2px 4px', color: 'var(--color-text-light)', borderRadius: 6 }}
                  >
                    <MoreVertical size={14} />
                  </button>
                  {showMenu && (
                    <AnchoredMenu anchorRef={menuBtnRef} onClose={() => setShowMenu(false)} minWidth={150}>
                      <button
                        onClick={() => { setShowMenu(false); setEditing(true) }}
                        style={anchoredMenuItemStyle}
                      >
                        <Pencil size={12} /> {t('Bearbeiten')}
                      </button>
                      <button
                        onClick={() => { setShowMenu(false); onUpdate(entry.id, { is_public: !entry.is_public }) }}
                        style={anchoredMenuItemStyle}
                      >
                        {entry.is_public ? <><Lock size={12} /> {t('Privat machen')}</> : <><Globe size={12} /> {t('Öffentlich machen')}</>}
                      </button>
                      <button
                        onClick={() => { setShowMenu(false); onDelete(entry.id) }}
                        style={{ ...anchoredMenuItemStyle, color: 'var(--color-error)' }}
                      >
                        <Trash2 size={12} /> {t('Löschen')}
                      </button>
                    </AnchoredMenu>
                  )}
                </div>
              )}
            </div>
            <p style={{
              fontFamily: 'var(--font-ui)', fontSize: 13, color: 'var(--color-text)', lineHeight: 1.6, margin: 0,
              display: '-webkit-box', WebkitLineClamp: showFull ? 'unset' : 4, WebkitBoxOrient: 'vertical', overflow: 'hidden',
            }}>
              {text}
            </p>
            {isLong && !showFull && (
              <button onClick={() => setShowFull(true)} style={{ border: 'none', background: 'none', cursor: 'pointer', fontFamily: 'var(--font-ui)', fontSize: 12, color: 'var(--color-warm-1)', padding: '4px 0 0', fontStyle: 'italic' }}>
                {t('Mehr lesen…')}
              </button>
            )}
          </>
        )}
      </div>
    </div>
  )
}

// ─── StoryLineSection ─────────────────────────────────────────
export default function StoryLineSection({ personId, isOwner }) {
  const { t } = useT()
  const { entries, loading, addEntry, updateEntry, deleteEntry, reload } = useStoryLine(personId)
  const { showToast } = useToast()
  const [showAddForm, setShowAddForm] = useState(false)
  const [showAll, setShowAll] = useState(false)

  const visible = showAll ? entries : entries.slice(0, 3)
  const hasMore = entries.length > 3

  async function handleAdd(data) {
    try {
      await addEntry(data)
      setShowAddForm(false)
      showToast(t('Eintrag hinzugefügt ✓'))
    } catch {
      showToast(t('Fehler beim Speichern'), 'error')
    }
  }

  async function handleDelete(id) {
    if (!window.confirm(t('Eintrag wirklich löschen?'))) return
    await deleteEntry(id)
    showToast(t('Eintrag gelöscht'))
  }

  return (
    <div style={{ marginBottom: 24 }}>
      {/* Section header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
        <h4 style={{ fontFamily: 'var(--font-ui)', fontSize: 15, fontWeight: 600, color: 'var(--color-text)', margin: 0 }}>
          {t('📖 Story-Line')}
        </h4>
        {isOwner && !showAddForm && (
          <button
            onClick={() => setShowAddForm(true)}
            style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '5px 10px', borderRadius: 8, border: '1px solid var(--color-warm-3)', background: 'none', fontFamily: 'var(--font-ui)', fontSize: 12, color: 'var(--color-warm-1)', cursor: 'pointer' }}
          >
            <Plus size={13} /> {t('Eintrag')}
          </button>
        )}
      </div>

      {loading ? (
        <div style={{ height: 60, borderRadius: 12, backgroundColor: 'var(--color-warm-4)', animation: 'pulse 1.5s ease-in-out infinite' }} />
      ) : (
        <div style={{ position: 'relative' }}>
          {/* Inline add form at top */}
          {showAddForm && (
            <div style={{ display: 'flex', gap: 0 }}>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: 24, flexShrink: 0 }}>
                <div style={{ width: 10, height: 10, borderRadius: '50%', backgroundColor: 'var(--color-warm-1)', border: '2px solid var(--color-white)', flexShrink: 0, marginTop: 4 }} />
                <div style={{ flex: 1, width: 2, backgroundColor: 'var(--color-warm-3)', minHeight: 16 }} />
              </div>
              <div style={{ flex: 1, paddingLeft: 10, paddingBottom: 18 }}>
                <EntryForm onSave={handleAdd} onCancel={() => setShowAddForm(false)} />
              </div>
            </div>
          )}

          {/* Entries */}
          {visible.map((entry) => (
            <EntryRow
              key={entry.id}
              entry={entry}
              isOwner={isOwner}
              onUpdate={updateEntry}
              onDelete={handleDelete}
            />
          ))}

          {/* Expand button */}
          {hasMore && (
            <button
              onClick={() => setShowAll(v => !v)}
              style={{ width: '100%', padding: '8px 0', border: 'none', background: 'none', fontFamily: 'var(--font-ui)', fontSize: 12, color: 'var(--color-warm-1)', cursor: 'pointer', fontWeight: 500, textAlign: 'center', paddingLeft: 24 }}
            >
              {showAll ? t('Weniger anzeigen ↑') : t('Alle {n} Einträge anzeigen ↓', { n: entries.length })}
            </button>
          )}

          {/* Empty state */}
          {entries.length === 0 && !showAddForm && (
            <p style={{ fontFamily: 'var(--font-ui)', fontSize: 13, color: 'var(--color-text-light)', fontStyle: 'italic', lineHeight: 1.6, paddingLeft: 24 }}>
              {isOwner
                ? t('Noch keine Einträge. Halte die Lebensgeschichte dieser Person fest.')
                : t('Noch keine öffentlichen Einträge.')}
            </p>
          )}
        </div>
      )}
    </div>
  )
}
