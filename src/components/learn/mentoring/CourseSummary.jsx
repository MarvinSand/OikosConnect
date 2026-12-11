import { useState } from 'react'
import { Users, Sparkles, Check, Video, MessageCircle, Inbox } from 'lucide-react'
import { useT } from '../../../i18n'
import { useAuth } from '../../../hooks/useAuth'
import { useToast } from '../../../context/ToastContext'
import { useMentoring, mentoringError } from '../../../hooks/useMentoring'
import { buildCourseNotes, notesCount, MENTOR_TOPICS } from '../../../lib/learn/mentoring'
import { Overlay, NotesView, MiniAvatar, displayName, font, label, body, muted, card, input, primaryBtn, secondaryBtn } from './ui'

// Kursende: Übersicht der eigenen Notizen + „Mit einem Mentor teilen“.
export default function CourseSummary({ course, progress, onClose }) {
  const { t } = useT()
  const [mode, setMode] = useState('notes') // notes | share
  const notes = buildCourseNotes(course, progress)
  const complete = notes.lessons.length === course.lessons.length
  const m = useMentoring()
  const { user } = useAuth()
  const open = m.mentorships.find(x => x.mentee_id === user?.id && x.course === course.id && ['open', 'offered', 'requested', 'active'].includes(x.status))

  if (mode === 'share') return <FindMentorForm course={course} notes={notes} m={m} onBack={() => setMode('notes')} onDone={onClose} />

  return (
    <Overlay
      title={t('Deine Notizen')}
      onClose={onClose}
      footer={!open && <button style={{ ...primaryBtn(false), flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }} onClick={() => setMode('share')}><Users size={18} /> {t('Mit einem Mentor teilen')}</button>}
    >
      <div>
        <p style={{ ...label, marginBottom: 6 }}>{course.emoji} {t(course.title)}</p>
        <p style={muted}>
          {complete ? t('Du hast den Kurs abgeschlossen! Hier siehst du, was du unterwegs aufgeschrieben hast.') : t('Hier siehst du, was du bisher aufgeschrieben hast.')}
        </p>
      </div>
      {open && <MentorStatus ms={open} person={open.mentor_id ? m.people[open.mentor_id] : null} />}
      <NotesView notes={notes} />
      {!open && (
        <div style={{ ...card, display: 'flex', gap: 10 }}>
          <Sparkles size={18} style={{ color: 'var(--color-accent)', flexShrink: 0, marginTop: 2 }} />
          <p style={muted}>{t('Glaube wächst in Beziehung. Ein Mentor begleitet dich persönlich: per Chat und Videoanruf, ihr lest zusammen in der Bibel und lernt voneinander.')}</p>
        </div>
      )}
    </Overlay>
  )
}

export function MentorStatus({ ms, person }) {
  const { t } = useT()
  const { label: top, sub } = menteeState(t, ms)
  return (
    <div style={{ ...card, display: 'flex', alignItems: 'center', gap: 12, border: '1.5px solid var(--color-accent)', backgroundColor: 'var(--color-accent-light)' }}>
      {person ? <MiniAvatar p={person} /> : <Inbox size={24} style={{ color: 'var(--color-accent)', margin: '0 8px' }} />}
      <div style={{ flex: 1, minWidth: 0 }}>
        <p style={{ ...label, color: 'var(--color-text-secondary)' }}>{top}</p>
        {person && <p style={{ ...body, fontWeight: 700 }}>{displayName(person)}</p>}
        {sub && <p style={{ ...muted, fontSize: 12.5 }}>{sub}</p>}
      </div>
    </div>
  )
}

// Text für den Stand einer Anfrage aus Sicht des Mentees
export function menteeState(t, ms) {
  if (ms.status === 'active') return { label: t('Dein Mentor'), sub: null }
  if (ms.status === 'offered') return { label: t('Ein Mentor möchte dich begleiten'), sub: t('Schau dir das Profil an und nimm an oder lehne ab.') }
  if (ms.status === 'open') return { label: t('Anfrage im Mentoring-Pool'), sub: t('Mentoren sehen deine Anfrage. Sobald dich jemand begleiten möchte, bekommst du eine Nachricht.') }
  return { label: t('Anfrage gesendet'), sub: t('Sobald dein Mentor zusagt, bekommst du eine Benachrichtigung.') }
}

// Formular „Mentor finden“: Themen, Nachricht, optional Notizen → Anfrage in den Pool.
// Freigegebene Mentoren suchen sich dort aus, wen sie begleiten; der Mentee entscheidet dann.
export function FindMentorForm({ course = null, notes = null, m, onBack, onDone }) {
  const { t } = useT()
  const { showToast } = useToast()
  const [topics, setTopics] = useState(course && !course.userMade ? [course.id] : [])
  const [message, setMessage] = useState('')
  const [withNotes, setWithNotes] = useState(!!notes)
  const [busy, setBusy] = useState(false)
  const ok = topics.length > 0 && message.trim().length >= 10

  async function send() {
    setBusy(true)
    const res = await m.requestPool({ course: course?.id || null, topics, message: message.trim(), notes: withNotes ? notes : null })
    setBusy(false)
    if (res.error) { showToast(mentoringError(t, res.error), 'error'); return }
    showToast(t('Anfrage gesendet 🙌'))
    onDone()
  }

  const count = notes ? notesCount(notes) : 0
  return (
    <Overlay
      title={t('Mentor finden')}
      onClose={onBack}
      footer={<>
        <button style={secondaryBtn} onClick={onBack}>{t('Zurück')}</button>
        <button style={{ ...primaryBtn(busy || !ok), flex: 1 }} disabled={busy || !ok} onClick={send}>{t('Anfrage senden')}</button>
      </>}
    >
      <div style={{ ...card, display: 'flex', flexDirection: 'column', gap: 8 }}>
        <p style={{ ...body, fontWeight: 700 }}>{t('So funktioniert’s')}</p>
        <ol style={{ ...muted, margin: 0, paddingLeft: 20, display: 'flex', flexDirection: 'column', gap: 4 }}>
          <li>{t('Du füllst kurz aus, wobei du Begleitung möchtest.')}</li>
          <li>{t('Deine Anfrage kommt in den Mentoring-Pool. Geprüfte Mentoren mit passenden Themen sehen sie.')}</li>
          <li>{t('Möchte dich jemand begleiten, bekommst du eine Nachricht und entscheidest, ob du annimmst.')}</li>
        </ol>
      </div>

      <div>
        <p style={{ ...label, marginBottom: 8 }}>{t('Wobei wünschst du dir Begleitung? *')}</p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {MENTOR_TOPICS.map(tp => {
            const on = topics.includes(tp.id)
            return (
              <button
                key={tp.id}
                onClick={() => setTopics(cur => on ? cur.filter(x => x !== tp.id) : [...cur, tp.id])}
                aria-pressed={on}
                style={{ padding: '7px 11px', borderRadius: 20, cursor: 'pointer', fontFamily: font, fontSize: 13, border: `1.5px solid ${on ? 'var(--color-accent)' : 'var(--color-bg-secondary)'}`, backgroundColor: on ? 'var(--color-accent-light)' : 'var(--color-bg-secondary)', color: 'var(--color-text)', fontWeight: on ? 700 : 500 }}
              >
                {tp.emoji} {t(tp.label)}
              </button>
            )
          })}
        </div>
      </div>

      <div>
        <p style={{ ...label, marginBottom: 6 }}>{t('Über dich & deine Situation *')}</p>
        <textarea value={message} onChange={e => setMessage(e.target.value)} maxLength={2000} rows={5}
          placeholder={t('Wo stehst du gerade im Glauben? Was wünschst du dir von einem Mentor? Gibt es etwas, das ein Mentor wissen sollte (z. B. Alter, Gemeinde, wie oft ihr euch austauschen wollt)?')} style={input} />
        <p style={{ ...muted, fontSize: 12, marginTop: 4 }}>{t('Das sehen geprüfte Mentoren im Pool.')}</p>
      </div>

      {notes && (
        <button onClick={() => setWithNotes(v => !v)} aria-pressed={withNotes} style={{ display: 'flex', alignItems: 'flex-start', gap: 10, textAlign: 'left', background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}>
          <span style={{ width: 22, height: 22, borderRadius: 6, flexShrink: 0, border: '2px solid var(--color-accent)', backgroundColor: withNotes ? 'var(--color-accent)' : 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            {withNotes && <Check size={13} strokeWidth={3} style={{ color: '#000' }} />}
          </span>
          <span style={muted}>
            {t('Meine Notizen aus diesem Kurs mitschicken ({n})', { n: count })}
            <br /><span style={{ fontSize: 12 }}>{t('Nur der Mentor, der dich übernimmt, sieht sie – nicht der ganze Pool.')}</span>
          </span>
        </button>
      )}

      <div style={{ ...card, display: 'flex', gap: 14, justifyContent: 'center' }}>
        <span style={{ ...muted, display: 'flex', alignItems: 'center', gap: 5 }}><MessageCircle size={15} /> {t('Chat')}</span>
        <span style={{ ...muted, display: 'flex', alignItems: 'center', gap: 5 }}><Video size={15} /> {t('Videoanruf')}</span>
        <span style={{ ...muted, display: 'flex', alignItems: 'center', gap: 5 }}>📖 {t('Bibel zusammen')}</span>
      </div>
    </Overlay>
  )
}
