import { useState, useEffect } from 'react'
import { Plus, Pencil, ChevronUp, ChevronDown, Trash2, BookOpen } from 'lucide-react'
import { useAuth } from '../../../hooks/useAuth'
import { useCommunities } from '../../../hooks/useCommunities'
import { useToast } from '../../../context/ToastContext'
import { saveUserCourse, deleteUserCourse } from '../../../hooks/useLearnCourses'
import { emptyLesson, normalizeLesson } from '../../../lib/learn/userCourses'
import VisibilityPicker from '../../common/VisibilityPicker'
import LessonEditor from './LessonEditor'
import { Overlay, font, label, muted, card, input, primaryBtn, secondaryBtn } from '../mentoring/ui'
import { useT } from '../../../i18n'

const EMOJIS = ['📘', '📖', '✝️', '🕊️', '🙏', '🔥', '🌱', '💡', '❤️', '⛪', '🌍', '🤝']
const draftKey = id => `oikos-learn-builder:${id || 'new'}`

function initial(course) {
  if (course) {
    return {
      dbId: course.dbId, title: course.title, emoji: course.emoji, subtitle: course.subtitle, audience: course.audience,
      lessons: course.lessons.map(normalizeLesson), visibility: course.visibility || 'private',
      communityId: course.communityId || null, sharedUserIds: course.sharedUserIds || [],
    }
  }
  return { title: '', emoji: '📘', subtitle: '', audience: '', lessons: [emptyLesson()], visibility: 'private', communityId: null, sharedUserIds: [] }
}

// Eigenes Bibelstudium erstellen/bearbeiten: Kurs (Titel, Sichtbarkeit) + Lektionen
// aus Bausteinen. Entwurf liegt lokal, bis gespeichert wird.
export default function CourseBuilder({ course, onClose, onSaved }) {
  const { t } = useT()
  const { user } = useAuth()
  const { showToast } = useToast()
  const { myCommunities } = useCommunities()
  const key = draftKey(course?.dbId)
  const [draft, setDraft] = useState(() => {
    try { const d = JSON.parse(localStorage.getItem(key) || 'null'); if (d) return { ...d, lessons: d.lessons.map(normalizeLesson) } } catch { /* ignore */ }
    return initial(course)
  })
  const [editing, setEditing] = useState(null) // Lektions-Index
  const [busy, setBusy] = useState(false)
  const [dirty, setDirty] = useState(false)

  useEffect(() => {
    if (!dirty) return
    try { localStorage.setItem(key, JSON.stringify(draft)) } catch { /* ignore */ }
  }, [draft, dirty, key])

  const set = patch => { setDraft(d => ({ ...d, ...patch })); setDirty(true) }
  const setLesson = (i, l) => set({ lessons: draft.lessons.map((x, j) => (j === i ? l : x)) })
  function move(i, dir) {
    const ls = [...draft.lessons]
    const j = i + dir
    if (j < 0 || j >= ls.length) return
    ;[ls[i], ls[j]] = [ls[j], ls[i]]
    set({ lessons: ls })
  }

  const validLessons = draft.lessons.filter(l => l.title.trim())
  const ok = draft.title.trim() && validLessons.length > 0 &&
    (draft.visibility !== 'community' || draft.communityId) &&
    (draft.visibility !== 'specific' || draft.sharedUserIds.length > 0)

  async function save() {
    if (!ok) {
      showToast(!draft.title.trim() ? t('Bitte gib einen Titel ein.') : !validLessons.length ? t('Mindestens eine Lektion braucht einen Titel.') : t('Bitte wähle aus, für wen es sichtbar ist.'), 'info')
      return
    }
    setBusy(true)
    const res = await saveUserCourse(user.id, draft)
    setBusy(false)
    if (res.error) { showToast(t('Konnte nicht gespeichert werden. Bitte versuche es erneut.'), 'error'); return }
    try { localStorage.removeItem(key) } catch { /* ignore */ }
    showToast(draft.visibility === 'private' ? t('Gespeichert – nur für dich sichtbar') : t('Veröffentlicht 🙌'))
    onSaved?.(res.course)
  }

  async function remove() {
    if (!window.confirm(t('Dieses Bibelstudium wirklich löschen?'))) return
    if (await deleteUserCourse(draft.dbId)) {
      try { localStorage.removeItem(key) } catch { /* ignore */ }
      showToast(t('Gelöscht'))
      onSaved?.(null)
    }
  }

  function close() {
    if (dirty && !window.confirm(t('Entwurf behalten und schließen? Du kannst später weitermachen.'))) return
    onClose()
  }

  const previewCourse = { id: 'preview', userMade: true, title: draft.title || t('Neues Bibelstudium'), emoji: draft.emoji, authorName: '', lessons: draft.lessons }

  return (
    <Overlay
      title={draft.dbId ? t('Bibelstudium bearbeiten') : t('Bibelstudium erstellen')}
      onClose={close}
      z={77}
      footer={<>
        {draft.dbId && <button style={secondaryBtn} onClick={remove} aria-label={t('Löschen')}><Trash2 size={16} /></button>}
        <button style={{ ...primaryBtn(busy), flex: 1 }} disabled={busy} onClick={save}>
          {draft.visibility === 'private' ? t('Speichern') : t('Veröffentlichen')}
        </button>
      </>}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <p style={label}>{t('Symbol')}</p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {EMOJIS.map(e => (
            <button key={e} type="button" onClick={() => set({ emoji: e })} aria-pressed={draft.emoji === e}
              style={{ width: 40, height: 40, borderRadius: 12, fontSize: 20, cursor: 'pointer', border: `1.5px solid ${draft.emoji === e ? 'var(--color-accent)' : 'var(--color-bg-secondary)'}`, backgroundColor: draft.emoji === e ? 'var(--color-accent-light)' : 'var(--color-bg-secondary)' }}>
              {e}
            </button>
          ))}
        </div>
        <input value={draft.title} onChange={e => set({ title: e.target.value })} maxLength={120} placeholder={t('Titel *')} style={{ ...input, fontWeight: 700 }} />
        <textarea value={draft.subtitle} onChange={e => set({ subtitle: e.target.value })} maxLength={400} rows={2} placeholder={t('Worum geht es? (kurze Beschreibung)')} style={input} />
        <input value={draft.audience} onChange={e => set({ audience: e.target.value })} maxLength={80} placeholder={t('Für wen? (z. B. „Für Suchende“, „Hauskreis“)')} style={input} />
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <p style={label}>{t('Lektionen')}</p>
        {draft.lessons.map((l, i) => (
          <div key={l.id} style={{ ...card, display: 'flex', alignItems: 'center', gap: 10, padding: 12 }}>
            <span style={{ width: 28, height: 28, borderRadius: 14, flexShrink: 0, backgroundColor: 'var(--color-bg)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: font, fontSize: 13, fontWeight: 700, color: 'var(--color-text-secondary)' }}>{i + 1}</span>
            <button type="button" onClick={() => setEditing(i)} style={{ flex: 1, minWidth: 0, textAlign: 'left', background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}>
              <span style={{ display: 'block', fontFamily: font, fontSize: 15, fontWeight: 700, color: l.title ? 'var(--color-text)' : 'var(--color-text-muted)' }}>{l.title || t('Ohne Titel')}</span>
              <span style={{ display: 'block', ...muted, fontSize: 12 }}>{summary(l, t)}</span>
            </button>
            <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label={t('Nach oben')} style={iconBtn(i === 0)}><ChevronUp size={16} /></button>
            <button type="button" onClick={() => move(i, 1)} disabled={i === draft.lessons.length - 1} aria-label={t('Nach unten')} style={iconBtn(i === draft.lessons.length - 1)}><ChevronDown size={16} /></button>
            <button type="button" onClick={() => setEditing(i)} aria-label={t('Bearbeiten')} style={iconBtn(false)}><Pencil size={15} /></button>
            {draft.lessons.length > 1 && (
              <button type="button" onClick={() => { if (window.confirm(t('Lektion entfernen?'))) set({ lessons: draft.lessons.filter((_, j) => j !== i) }) }} aria-label={t('Entfernen')} style={iconBtn(false)}><Trash2 size={15} /></button>
            )}
          </div>
        ))}
        <button type="button" onClick={() => { set({ lessons: [...draft.lessons, emptyLesson()] }); setEditing(draft.lessons.length) }} style={{ ...secondaryBtn, borderStyle: 'dashed', color: 'var(--color-accent)' }}>
          <Plus size={16} /> {t('Lektion hinzufügen')}
        </button>
        <p style={{ ...muted, fontSize: 12 }}>{t('Ein kurzer Beitrag? Dann reicht eine Lektion.')}</p>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <p style={label}>{t('Wer darf es sehen?')}</p>
        <VisibilityPicker
          value={draft.visibility}
          onChange={v => set({ visibility: v })}
          communityId={draft.communityId}
          onCommunityIdChange={v => set({ communityId: v })}
          siblingIds={draft.sharedUserIds}
          onSiblingIdsChange={v => set({ sharedUserIds: v })}
          myCommunities={myCommunities}
        />
      </div>

      {editing != null && draft.lessons[editing] && (
        <LessonEditor
          course={previewCourse}
          lesson={draft.lessons[editing]}
          index={editing}
          onChange={l => setLesson(editing, l)}
          onClose={() => setEditing(null)}
        />
      )}
    </Overlay>
  )
}

const iconBtn = disabled => ({ background: 'none', border: 'none', padding: 4, cursor: disabled ? 'default' : 'pointer', color: 'var(--color-text-secondary)', opacity: disabled ? 0.3 : 1, display: 'flex' })

function summary(l, t) {
  const blocks = l.blocks || []
  const pages = 1 + blocks.filter(b => b.type === 'page').length
  const n = blocks.filter(b => b.type !== 'page').length
  const verses = blocks.filter(b => b.type === 'passage' && b.ref).length
  return (
    <>
      {verses > 0 && <><BookOpen size={11} style={{ verticalAlign: -1 }} /> {verses} · </>}
      {t('{n} Bausteine', { n })}{pages > 1 ? ` · ${t('{n} Seiten', { n: pages })}` : ''}
    </>
  )
}
