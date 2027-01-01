import { useEffect, useState } from 'react'
import { useT, getLocale } from '../../../i18n'
import { useAuth } from '../../../hooks/useAuth'
import { deleteNote, loadMyNotes, saveNote } from '../../../lib/privateNotes'
import NoteSheet from '../mode/NoteSheet'
import { useRefreshTick } from '../../../lib/pullRefresh'

const FEW = 3
const prayerOf = n => n.personal_prayer_requests || n.prayer_requests

// Deine privaten Notizen zu Gebeten, neueste zuerst. Ohne Notizen erscheint die Karte nicht.
export default function NotesCard() {
  const { t } = useT()
  const { user } = useAuth()
  const [notes, setNotes] = useState([])
  const [all, setAll] = useState(false)
  const [open, setOpen] = useState(null)
  const tick = useRefreshTick()
  useEffect(() => {
    let stop = false
    if (user?.id) loadMyNotes(user.id).then(rows => { if (!stop) setNotes(rows) }, () => {})
    return () => { stop = true }
  }, [user?.id, tick])
  if (!notes.length) return null
  async function save(text) {
    if (!text.trim()) { await deleteNote(open.id); setNotes(list => list.filter(n => n.id !== open.id)); return }
    const row = await saveNote({ noteId: open.id, text })
    setNotes(list => list.map(n => (n.id === row.id ? { ...n, text: row.text, updated_at: new Date().toISOString() } : n)))
  }
  return (
    <section className="me-card">
      <div className="me-head"><h2 className="me-title">{t('Deine Notizen')}</h2></div>
      <div className="me-rows plain">
        {(all ? notes : notes.slice(0, FEW)).map(n => (
          <button key={n.id} type="button" className="me-row" onClick={() => setOpen(n)}>
            <span className="me-row-main">
              <span className="me-row-title">{prayerOf(n)?.title || t('Gebet nicht mehr sichtbar')}</span>
              {n.prayer_requests?.oikos_people?.name && <span className="me-row-meta">{t('Für {name}', { name: n.prayer_requests.oikos_people.name })}</span>}
              <span className="me-row-meta" style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', whiteSpace: 'normal' }}>{n.text}</span>
            </span>
            <span className="me-row-meta" style={{ flexShrink: 0 }}>{new Date(n.updated_at).toLocaleDateString(getLocale(), { day: 'numeric', month: 'short' })}</span>
          </button>
        ))}
      </div>
      {notes.length > FEW && <button type="button" className="me-link" onClick={() => setAll(a => !a)}>{all ? t('Weniger anzeigen') : t('Alle anzeigen ({n})', { n: notes.length })}</button>}
      {open && <NoteSheet dark={false} title={prayerOf(open)?.title} initial={open.text} onSave={save} onClose={() => setOpen(null)} />}
    </section>
  )
}
