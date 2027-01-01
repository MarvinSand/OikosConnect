import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { BookOpen, Plus, Trash2, StickyNote } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../hooks/useAuth'
import { useT, getLocale } from '../../i18n'
import { bookName } from '../../lib/bibleBooks'
import { buildBibleLink } from '../../lib/bibleLink'
import { useRefresh } from '../../lib/pullRefresh'

const card = { background: 'var(--color-white)', border: '1px solid var(--color-warm-3)', borderRadius: 16 }

export function passageLabel(p, lang) {
  if (!p) return ''
  const v = p.verseStart != null ? `,${p.verseStart}${p.verseEnd != null && p.verseEnd !== p.verseStart ? `–${p.verseEnd}` : ''}` : ''
  return `${bookName(p.book, lang)} ${p.chapter}${v}`
}

export function useStudyLog(roomId) {
  const [entries, setEntries] = useState(null)
  const load = useCallback(async () => {
    const { data, error } = await supabase.from('study_log_entries').select('id, kind, session_date, passage, body, created_by, created_at')
      .eq('call_room_id', roomId).order('session_date', { ascending: false }).order('created_at', { ascending: true }).limit(500)
    if (error) return setEntries(prev => prev || [])
    setEntries(data || [])
  }, [roomId])
  useEffect(() => { load() }, [load])
  useRefresh(load)
  return { entries, reload: load }
}

// „Meetings“: Bibelstellen und Notizen früherer Treffen, nach Datum gruppiert.
export default function StudyLogPanel({ roomId, canWrite, log }) {
  const { user } = useAuth()
  const { t, lang } = useT()
  const navigate = useNavigate()
  const { entries, reload } = log
  const [note, setNote] = useState('')
  const [date, setDate] = useState(() => new Date().toLocaleDateString('sv-SE'))
  const [busy, setBusy] = useState(false)

  const groups = useMemo(() => {
    const m = new Map()
    ;(entries || []).forEach(e => { if (!m.has(e.session_date)) m.set(e.session_date, []); m.get(e.session_date).push(e) })
    return [...m.entries()]
  }, [entries])

  async function addNote() {
    if (!note.trim() || busy) return
    setBusy(true)
    await supabase.from('study_log_entries').insert({ call_room_id: roomId, kind: 'note', session_date: date, body: note.trim(), created_by: user.id })
    setNote(''); setBusy(false); reload()
  }
  async function del(id) {
    await supabase.from('study_log_entries').delete().eq('id', id)
    reload()
  }
  const fmt = d => new Date(d + 'T12:00:00').toLocaleDateString(getLocale(lang), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })

  return (
    <div style={{ flex: 1, overflowY: 'auto', padding: '14px 12px calc(var(--bottom-nav-h, 64px) + 16px)' }}>
      {canWrite && (
        <div style={{ ...card, padding: 12, marginBottom: 14 }}>
          <div style={{ fontFamily: 'var(--font-ui)', fontWeight: 700, fontSize: 14, color: 'var(--color-text)', marginBottom: 8 }}>{t('Notiz zu einem Treffen')}</div>
          <textarea value={note} onChange={e => setNote(e.target.value)} maxLength={4000} placeholder={t('Was wurde besprochen? Erkenntnisse, Aufgaben, Gebetsanliegen …')}
            style={{ width: '100%', boxSizing: 'border-box', minHeight: 70, resize: 'vertical', padding: '10px 12px', borderRadius: 12, fontSize: 14, border: '1px solid var(--color-warm-3)', background: 'var(--color-bg)', color: 'var(--color-text)', fontFamily: 'inherit' }} />
          <div style={{ display: 'flex', gap: 8, marginTop: 8, alignItems: 'center' }}>
            <input type="date" value={date} onChange={e => setDate(e.target.value)} style={{ padding: '8px 10px', borderRadius: 10, border: '1px solid var(--color-warm-3)', background: 'var(--color-bg)', color: 'var(--color-text)', fontSize: 13 }} />
            <span style={{ flex: 1 }} />
            <button onClick={addNote} disabled={!note.trim() || busy} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 999, border: 'none', cursor: 'pointer', background: 'var(--color-accent)', color: 'var(--color-on-accent)', fontWeight: 700, fontSize: 13, opacity: !note.trim() || busy ? 0.5 : 1 }}><Plus size={15} />{t('Hinzufügen')}</button>
          </div>
        </div>
      )}
      {entries == null ? null : groups.length === 0 ? (
        <p style={{ textAlign: 'center', color: 'var(--color-text-secondary)', fontSize: 13.5, marginTop: 40 }}>
          {t('Noch nichts festgehalten. Bibelstellen, die die Leitung im Meeting sendet, erscheinen hier automatisch.')}
        </p>
      ) : groups.map(([d, list]) => (
        <div key={d} style={{ marginBottom: 16 }}>
          <div style={{ fontSize: 12, fontWeight: 700, letterSpacing: .6, textTransform: 'uppercase', color: 'var(--color-text-tertiary)', margin: '0 2px 6px' }}>{fmt(d)}</div>
          <div style={{ ...card, padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
            {list.filter(e => e.kind === 'passage').length > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {list.filter(e => e.kind === 'passage').map(e => (
                  <span key={e.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
                    <button onClick={() => navigate(buildBibleLink(e.passage))} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '7px 12px', borderRadius: 999, border: '1px solid var(--color-warm-3)', background: 'var(--color-accent-light)', color: 'var(--color-accent-dark)', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>
                      <BookOpen size={14} />{passageLabel(e.passage, lang)}
                    </button>
                    {canWrite && <button aria-label={t('Löschen')} onClick={() => del(e.id)} style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'var(--color-text-tertiary)', padding: 2 }}><Trash2 size={13} /></button>}
                  </span>
                ))}
              </div>
            )}
            {list.filter(e => e.kind === 'note').map(e => (
              <div key={e.id} style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                <StickyNote size={15} color="var(--color-accent-dark)" style={{ marginTop: 3, flexShrink: 0 }} />
                <p style={{ flex: 1, margin: 0, fontSize: 14, color: 'var(--color-text)', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{e.body}</p>
                {canWrite && <button aria-label={t('Löschen')} onClick={() => del(e.id)} style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'var(--color-text-tertiary)', padding: 2 }}><Trash2 size={14} /></button>}
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}
