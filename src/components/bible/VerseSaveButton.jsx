import { useState, useEffect } from 'react'
import { Bookmark, X, Trash2, Lock } from 'lucide-react'
import BodyPortal from '../common/BodyPortal'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../hooks/useAuth'
import { DEFAULT_BIBLE_ID } from '../../hooks/useBible'
import { useToast } from '../../context/ToastContext'
import { useT } from '../../i18n'

const font = 'Lora, serif'

// Speichern-Knopf für eine angezeigte Bibelstelle (neben „Kontext“): legt ein
// Lesezeichen (`bible_bookmarks`, verse = erster Vers, Label = ganze Stelle) an
// und erlaubt private Notizen (`bible_notes`). Beides erscheint im Bibel-Tab
// unter „Meine Verse“ und im Vers-Sheet.
export default function VerseSaveButton({ book, chapter, verseStart: vs, verseEnd, label, bibleId, size = 15, withText = false, color }) {
  const { t } = useT()
  const verseStart = vs || 1 // ganzes Kapitel → ab Vers 1
  const { user } = useAuth()
  const { showToast } = useToast()
  const [bookmark, setBookmark] = useState(null)
  const [open, setOpen] = useState(false)
  const [notes, setNotes] = useState(null)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const end = verseEnd && verseEnd !== verseStart ? verseEnd : null
  const bid = String(bibleId || DEFAULT_BIBLE_ID)

  useEffect(() => {
    if (!user || !book || !chapter || !verseStart) return
    let cancelled = false
    supabase.from('bible_bookmarks').select('id')
      .eq('user_id', user.id).eq('book', book).eq('chapter', chapter).eq('verse', verseStart).eq('source', 'oikos')
      .limit(1)
      .then(({ data }) => { if (!cancelled) setBookmark(data?.[0] || null) })
    return () => { cancelled = true }
  }, [user?.id, book, chapter, verseStart])

  useEffect(() => {
    if (!open || !user || notes) return
    supabase.from('bible_notes').select('id, note, verse_start, verse_end, created_at')
      .eq('user_id', user.id).eq('book', book).eq('chapter', chapter)
      .lte('verse_start', end ?? verseStart)
      .order('created_at', { ascending: false })
      .then(({ data, error }) => {
        if (error) { setNotes([]); return }
        // nur Notizen, die die Stelle berühren
        setNotes((data || []).filter(n => (n.verse_end ?? n.verse_start) >= verseStart))
      })
  }, [open, user?.id, notes, book, chapter, verseStart, end])

  if (!user || !book || !chapter || !verseStart) return null

  async function ensureBookmark() {
    if (bookmark) return true
    const { data, error } = await supabase.from('bible_bookmarks').insert({
      user_id: user.id, bible_id: bid, book, chapter, verse: verseStart, reference_label: label, source: 'oikos',
    }).select('id').single()
    if (error) return false
    setBookmark(data)
    return true
  }

  async function toggleSave() {
    if (busy) return
    setBusy(true)
    if (bookmark) {
      const { error } = await supabase.from('bible_bookmarks').delete().eq('id', bookmark.id)
      if (!error) { setBookmark(null); showToast(t('Nicht mehr gespeichert')) }
      else showToast(t('Konnte nicht gespeichert werden. Bitte versuche es erneut.'), 'error')
    } else {
      const ok = await ensureBookmark()
      showToast(ok ? t('Vers gespeichert') : t('Konnte nicht gespeichert werden. Bitte versuche es erneut.'), ok ? undefined : 'error')
    }
    setBusy(false)
  }

  async function addNote() {
    const note = text.trim().slice(0, 4000)
    if (!note || busy) return
    setBusy(true)
    const { data, error } = await supabase.from('bible_notes').insert({
      user_id: user.id, bible_id: bid, book, chapter,
      verse_start: verseStart, verse_end: end,
      reference_label: label, note, source: 'oikos', visibility: 'private',
    }).select('id, note, verse_start, verse_end, created_at').single()
    if (error) {
      showToast(t('Konnte nicht gespeichert werden. Bitte versuche es erneut.'), 'error')
    } else {
      await ensureBookmark()
      setNotes(prev => [data, ...(prev || [])])
      setText('')
      showToast(t('Notiz gespeichert'))
    }
    setBusy(false)
  }

  async function removeNote(id) {
    const { error } = await supabase.from('bible_notes').delete().eq('id', id)
    if (!error) setNotes(prev => prev.filter(n => n.id !== id))
  }

  const saved = !!bookmark
  return (
    <>
      <button
        onClick={e => { e.stopPropagation(); setOpen(true) }}
        aria-label={t('Vers speichern')}
        style={{ display: 'flex', alignItems: 'center', gap: 4, background: 'none', border: 'none', padding: 0, cursor: 'pointer', fontFamily: font, fontSize: 12, color: color || (saved ? 'var(--color-accent)' : 'var(--color-text-muted)') }}
      >
        <Bookmark size={size} fill={saved ? 'currentColor' : 'none'} />
        {withText && (saved ? t('Gespeichert') : t('Speichern'))}
      </button>

      {open && (
        <BodyPortal>
          <div onClick={() => setOpen(false)} style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.45)', zIndex: 95 }} />
          <div
            onClick={e => e.stopPropagation()}
            style={{
              position: 'fixed', bottom: 0, left: '50%', transform: 'translateX(-50%)', width: '100%', maxWidth: 480, zIndex: 96,
              backgroundColor: 'var(--color-bg)', borderRadius: '20px 20px 0 0', maxHeight: '80vh', overflowY: 'auto',
              padding: '16px 20px calc(24px + env(safe-area-inset-bottom, 0px))', boxSizing: 'border-box',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
              <p style={{ fontFamily: font, fontSize: 17, fontWeight: 700, color: 'var(--color-text)', margin: 0 }}>{label}</p>
              <button onClick={() => setOpen(false)} aria-label={t('Schließen')} style={{ background: 'none', border: 'none', padding: 4, cursor: 'pointer' }}>
                <X size={19} style={{ color: 'var(--color-text-tertiary)' }} />
              </button>
            </div>

            <button
              onClick={toggleSave}
              disabled={busy}
              style={{
                width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, padding: '12px 14px', borderRadius: 14, cursor: 'pointer',
                border: '1.5px solid var(--color-accent)', fontFamily: font, fontSize: 15, fontWeight: 700,
                backgroundColor: saved ? 'var(--color-accent-light)' : 'var(--color-accent)', color: saved ? 'var(--color-accent)' : '#000',
              }}
            >
              <Bookmark size={17} fill={saved ? 'currentColor' : 'none'} />
              {saved ? t('Gespeichert – antippen zum Entfernen') : t('Vers speichern')}
            </button>
            <p style={{ fontFamily: font, fontSize: 12.5, color: 'var(--color-text-muted)', margin: '8px 0 18px', lineHeight: 1.45 }}>
              {t('Gespeicherte Verse und Notizen findest du im Bibel-Tab unter „Meine Verse“.')}
            </p>

            <p style={{ fontFamily: font, fontSize: 11, fontWeight: 700, letterSpacing: '0.5px', textTransform: 'uppercase', color: 'var(--color-text-muted)', margin: '0 0 8px', display: 'flex', alignItems: 'center', gap: 5 }}>
              <Lock size={11} /> {t('Deine Notizen')}
            </p>
            <textarea
              value={text}
              onChange={e => setText(e.target.value)}
              rows={3}
              maxLength={4000}
              placeholder={t('Was sagt dir dieser Vers? (nur für dich sichtbar)')}
              style={{ width: '100%', boxSizing: 'border-box', resize: 'vertical', padding: 12, borderRadius: 12, border: '1px solid var(--color-bg-secondary)', backgroundColor: 'var(--color-bg-secondary)', color: 'var(--color-text)', fontFamily: font, fontSize: 15, lineHeight: 1.5 }}
            />
            <button
              onClick={addNote}
              disabled={busy || !text.trim()}
              style={{ marginTop: 8, width: '100%', padding: '11px 14px', borderRadius: 12, border: 'none', cursor: text.trim() ? 'pointer' : 'default', fontFamily: font, fontSize: 14.5, fontWeight: 700, backgroundColor: 'var(--color-bg-secondary)', color: text.trim() ? 'var(--color-accent)' : 'var(--color-text-tertiary)' }}
            >
              {t('Notiz speichern')}
            </button>

            {notes?.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 14 }}>
                {notes.map(n => (
                  <div key={n.id} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: 12, borderRadius: 12, backgroundColor: 'var(--color-bg-secondary)' }}>
                    <p style={{ flex: 1, fontFamily: font, fontSize: 14.5, lineHeight: 1.5, color: 'var(--color-text)', margin: 0, whiteSpace: 'pre-wrap' }}>{n.note}</p>
                    <button onClick={() => removeNote(n.id)} aria-label={t('Löschen')} style={{ background: 'none', border: 'none', padding: 2, cursor: 'pointer', flexShrink: 0 }}>
                      <Trash2 size={15} style={{ color: 'var(--color-text-tertiary)' }} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </BodyPortal>
      )}
    </>
  )
}
