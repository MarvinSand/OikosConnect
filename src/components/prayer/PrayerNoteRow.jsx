import { useEffect, useState } from 'react'
import { ChevronRight, NotebookPen } from 'lucide-react'
import { useT } from '../../i18n'
import { useAuth } from '../../hooks/useAuth'
import { deleteNote, loadNotesFor, saveNote } from '../../lib/privateNotes'
import NoteSheet from './mode/NoteSheet'

// Eigene Notiz unter einem einzelnen Gebet (nur selbst sichtbar)
export default function PrayerNoteRow({ prayer }) {
  const { t } = useT()
  const { user } = useAuth()
  const [note, setNote] = useState(undefined)
  const [open, setOpen] = useState(false)
  useEffect(() => {
    let stop = false
    if (user?.id) loadNotesFor(user.id, prayer.id).then(m => { if (!stop) setNote(m[prayer.id] || null) })
    return () => { stop = true }
  }, [user?.id, prayer.id])
  if (note === undefined) return null
  async function save(text) {
    if (text.trim()) setNote(await saveNote({ kind: prayer.kind, prayerId: prayer.id, text, noteId: note?.id }))
    else { if (note) await deleteNote(note.id); setNote(null) }
  }
  return (
    <>
      <div className="set-group" style={{ marginTop: 14 }}>
        <button type="button" className="set-row" onClick={() => setOpen(true)} style={{ width: '100%', border: 'none', textAlign: 'left', cursor: 'pointer', alignItems: 'flex-start' }}>
          <span className="set-icon"><NotebookPen size={18} /></span>
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: 'block', fontSize: 15, fontWeight: 600, color: 'var(--color-text)' }}>{note ? t('Deine Notiz') : t('Notiz für dich schreiben')}</span>
            <span style={{ display: 'block', marginTop: 2, fontSize: 14, lineHeight: 1.45, color: 'var(--color-text-secondary)', whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>{note ? note.text : t('Nur du siehst sie.')}</span>
          </span>
          <ChevronRight size={18} style={{ flexShrink: 0, marginTop: 6, color: 'var(--color-text-tertiary)' }} />
        </button>
      </div>
      {open && <NoteSheet dark={false} title={prayer.title} initial={note?.text} onSave={save} onClose={() => setOpen(false)} />}
    </>
  )
}
