import { useState, useEffect } from 'react'
import { Users, Sparkles, Check, Video, MessageCircle } from 'lucide-react'
import { useT } from '../../../i18n'
import { useAuth } from '../../../hooks/useAuth'
import { useToast } from '../../../context/ToastContext'
import { useMentoring, mentoringError } from '../../../hooks/useMentoring'
import { buildCourseNotes, notesCount, topicOf, MENTOR_TOPICS } from '../../../lib/learn/mentoring'
import { Overlay, NotesView, MiniAvatar, displayName, font, label, body, muted, card, input, primaryBtn, secondaryBtn } from './ui'

// Kursende: Übersicht der eigenen Notizen + „Mit einem Mentor teilen“.
export default function CourseSummary({ course, progress, onClose }) {
  const { t } = useT()
  const [mode, setMode] = useState('notes') // notes | share
  const notes = buildCourseNotes(course, progress)
  const complete = notes.lessons.length === course.lessons.length
  const m = useMentoring()
  const { user } = useAuth()
  const open = m.mentorships.find(x => x.mentee_id === user?.id && x.course === course.id && ['requested', 'active'].includes(x.status))

  if (mode === 'share') return <ShareWithMentor course={course} notes={notes} m={m} onBack={() => setMode('notes')} onDone={onClose} />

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
      {open && <MentorStatus ms={open} person={m.people[open.mentor_id]} />}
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
  const active = ms.status === 'active'
  return (
    <div style={{ ...card, display: 'flex', alignItems: 'center', gap: 12, border: '1.5px solid var(--color-accent)', backgroundColor: 'var(--color-accent-light)' }}>
      <MiniAvatar p={person} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <p style={{ ...label, color: 'var(--color-text-secondary)' }}>{active ? t('Dein Mentor') : t('Anfrage gesendet')}</p>
        <p style={{ ...body, fontWeight: 700 }}>{displayName(person)}</p>
        {!active && <p style={{ ...muted, fontSize: 12.5 }}>{t('Sobald dein Mentor zusagt, bekommst du eine Benachrichtigung.')}</p>}
      </div>
    </div>
  )
}

function ShareWithMentor({ course, notes, m, onBack, onDone }) {
  const { t } = useT()
  const { showToast } = useToast()
  const [topics, setTopics] = useState(course.userMade ? [] : [course.id])
  const [list, setList] = useState(null)
  const [pick, setPick] = useState(null) // null = automatisch
  const [message, setMessage] = useState('')
  const [withNotes, setWithNotes] = useState(true)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let off = false
    setList(null)
    m.suggest(topics, 6).then(r => { if (!off) setList(r.data || []) })
    return () => { off = true }
  }, [topics.join(',')]) // eslint-disable-line react-hooks/exhaustive-deps

  async function send() {
    setBusy(true)
    const res = await m.request({ mentorId: pick, course: course.id, topics, message: message.trim(), notes: withNotes ? notes : null })
    setBusy(false)
    if (res.error) { showToast(mentoringError(t, res.error), 'error'); return }
    showToast(t('Anfrage gesendet 🙌'))
    onDone()
  }

  const count = notesCount(notes)
  return (
    <Overlay
      title={t('Mentor finden')}
      onClose={onBack}
      footer={<>
        <button style={secondaryBtn} onClick={onBack}>{t('Zurück')}</button>
        <button style={{ ...primaryBtn(busy || (list && !list.length)), flex: 1 }} disabled={busy || (list && !list.length)} onClick={send}>{t('Anfrage senden')}</button>
      </>}
    >
      <p style={muted}>{t('Wähle Themen, bei denen du Begleitung möchtest. Wir schlagen dir passende Mentoren vor – sie wurden vorher von unserem Team kennengelernt.')}</p>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {MENTOR_TOPICS.map(tp => {
          const on = topics.includes(tp.id)
          return (
            <button
              key={tp.id}
              onClick={() => setTopics(cur => on ? (cur.length > 1 ? cur.filter(x => x !== tp.id) : cur) : [...cur, tp.id])}
              aria-pressed={on}
              style={{ padding: '7px 11px', borderRadius: 20, cursor: 'pointer', fontFamily: font, fontSize: 13, border: `1.5px solid ${on ? 'var(--color-accent)' : 'var(--color-bg-secondary)'}`, backgroundColor: on ? 'var(--color-accent-light)' : 'var(--color-bg-secondary)', color: 'var(--color-text)', fontWeight: on ? 700 : 500 }}
            >
              {tp.emoji} {t(tp.label)}
            </button>
          )
        })}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <p style={label}>{t('Passende Mentoren')}</p>
        {list === null && <div style={{ height: 64, borderRadius: 16, backgroundColor: 'var(--color-bg-secondary)', animation: 'pulse 1.5s ease-in-out infinite' }} />}
        {list && !list.length && <p style={muted}>{t('Gerade ist kein passender Mentor frei. Versuch es bald wieder.')}</p>}
        {list && list.length > 0 && (
          <Choice on={pick === null} onClick={() => setPick(null)}>
            <Sparkles size={20} style={{ color: 'var(--color-accent)', margin: '0 10px' }} />
            <span style={{ flex: 1 }}>
              <span style={{ ...body, fontWeight: 700, display: 'block' }}>{t('Automatisch zuordnen')}</span>
              <span style={{ ...muted, fontSize: 12.5, display: 'block' }}>{t('Wir wählen den Mentor, der am besten passt.')}</span>
            </span>
          </Choice>
        )}
        {list?.map(p => (
          <Choice key={p.user_id} on={pick === p.user_id} onClick={() => setPick(p.user_id)}>
            <MiniAvatar p={p} size={42} />
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ ...body, fontWeight: 700, display: 'block' }}>{displayName(p)}</span>
              {p.bio && <span style={{ ...muted, fontSize: 12.5, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{p.bio}</span>}
              <span style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 5 }}>
                {(p.topics || []).slice(0, 4).map(id => topicOf(id) && (
                  <span key={id} style={{ fontFamily: font, fontSize: 11, padding: '2px 7px', borderRadius: 10, backgroundColor: topics.includes(id) ? 'var(--color-accent-light)' : 'var(--color-bg)', color: 'var(--color-text-secondary)' }}>
                    {topicOf(id).emoji} {t(topicOf(id).label)}
                  </span>
                ))}
              </span>
            </span>
          </Choice>
        ))}
      </div>

      <div>
        <p style={{ ...label, marginBottom: 6 }}>{t('Nachricht (optional)')}</p>
        <textarea value={message} onChange={e => setMessage(e.target.value)} maxLength={2000} rows={3} placeholder={t('Erzähl kurz, wo du gerade stehst und was du dir wünschst.')} style={input} />
      </div>

      <button onClick={() => setWithNotes(v => !v)} aria-pressed={withNotes} style={{ display: 'flex', alignItems: 'flex-start', gap: 10, textAlign: 'left', background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}>
        <span style={{ width: 22, height: 22, borderRadius: 6, flexShrink: 0, border: '2px solid var(--color-accent)', backgroundColor: withNotes ? 'var(--color-accent)' : 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          {withNotes && <Check size={13} strokeWidth={3} style={{ color: '#000' }} />}
        </span>
        <span style={muted}>
          {t('Meine Notizen aus diesem Kurs mitschicken ({n})', { n: count })}
          <br /><span style={{ fontSize: 12 }}>{t('Nur dein Mentor sieht sie. Ohne Häkchen bleiben sie privat.')}</span>
        </span>
      </button>

      <div style={{ ...card, display: 'flex', gap: 14, justifyContent: 'center' }}>
        <span style={{ ...muted, display: 'flex', alignItems: 'center', gap: 5 }}><MessageCircle size={15} /> {t('Chat')}</span>
        <span style={{ ...muted, display: 'flex', alignItems: 'center', gap: 5 }}><Video size={15} /> {t('Videoanruf')}</span>
        <span style={{ ...muted, display: 'flex', alignItems: 'center', gap: 5 }}>📖 {t('Bibel zusammen')}</span>
      </div>
    </Overlay>
  )
}

function Choice({ on, onClick, children }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={on}
      style={{ display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left', padding: 12, borderRadius: 16, cursor: 'pointer', border: `1.5px solid ${on ? 'var(--color-accent)' : 'var(--color-bg-secondary)'}`, backgroundColor: on ? 'var(--color-accent-light)' : 'var(--color-bg-secondary)' }}
    >
      {children}
    </button>
  )
}
