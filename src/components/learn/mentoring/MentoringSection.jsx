import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { Users, Video, MessageCircle, ChevronRight, ShieldCheck, Clock, Pause, Play } from 'lucide-react'
import { supabase } from '../../../lib/supabase'
import { useAuth } from '../../../hooks/useAuth'
import { useIsAppAdmin } from '../../../hooks/useIsAppAdmin'
import { useMentoring, mentoringError } from '../../../hooks/useMentoring'
import { useToast } from '../../../context/ToastContext'
import { useT } from '../../../i18n'
import { MENTOR_TOPICS, topicOf, courseTitle, notesCount } from '../../../lib/learn/mentoring'
import { Overlay, NotesView, MiniAvatar, displayName, font, label, body, muted, card, input, primaryBtn, secondaryBtn } from './ui'

// Bereich „Mentoring“ im Lernbereich: eigener Mentor, Anfragen als Mentor,
// „Mentor werden“ und (für App-Admins) Bewerbungen prüfen.
// focus: Deep-Link aus Benachrichtigungen (?mentoring=<id> | admin)
export default function MentoringSection({ focus, onFocusDone }) {
  const { t } = useT()
  const { user } = useAuth()
  const { isAppAdmin } = useIsAppAdmin()
  const m = useMentoring()
  const [detail, setDetail] = useState(null) // mentorship id
  const [apply, setApply] = useState(false)
  const [admin, setAdmin] = useState(false)

  useEffect(() => {
    if (!focus) return
    if (focus === 'admin') { if (isAppAdmin) { setAdmin(true); onFocusDone?.() } return }
    if (m.mentorships.some(x => x.id === focus)) { setDetail(focus); onFocusDone?.() }
  }, [focus, isAppAdmin, m.mentorships]) // eslint-disable-line react-hooks/exhaustive-deps

  const asMentee = m.mentorships.filter(x => x.mentee_id === user?.id && ['requested', 'active'].includes(x.status))
  const asMentor = m.mentorships.filter(x => x.mentor_id === user?.id && ['requested', 'active'].includes(x.status))
  const requests = asMentor.filter(x => x.status === 'requested')
  const mentees = asMentor.filter(x => x.status === 'active')
  const mentor = m.mentor
  const current = detail && m.mentorships.find(x => x.id === detail)

  return (
    <div>
      <p style={{ ...label, marginBottom: 10 }}>{t('Mentoring')}</p>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {asMentee.map(x => (
          <Row key={x.id} p={m.people[x.mentor_id]} top={x.status === 'active' ? t('Dein Mentor') : t('Anfrage gesendet')} sub={courseTitle(x.course, x.shared_notes)} onClick={() => setDetail(x.id)} highlight={x.status === 'active'} />
        ))}
        {requests.map(x => (
          <Row key={x.id} p={m.people[x.mentee_id]} top={t('Neue Mentoring-Anfrage')} sub={courseTitle(x.course, x.shared_notes)} onClick={() => setDetail(x.id)} highlight />
        ))}
        {mentees.map(x => (
          <Row key={x.id} p={m.people[x.mentee_id]} top={t('Du begleitest')} sub={courseTitle(x.course, x.shared_notes)} onClick={() => setDetail(x.id)} />
        ))}

        {!mentor || mentor.status === 'declined' ? (
          <button onClick={() => setApply(true)} style={{ ...card, display: 'flex', alignItems: 'center', gap: 12, border: 'none', cursor: 'pointer', textAlign: 'left' }}>
            <Users size={20} style={{ color: 'var(--color-accent)', flexShrink: 0 }} />
            <span style={{ flex: 1 }}>
              <span style={{ ...body, fontWeight: 700, display: 'block' }}>{t('Mentor werden')}</span>
              <span style={{ ...muted, fontSize: 12.5, display: 'block' }}>{t('Begleite andere im Glauben – per Chat, Video und Bibel.')}</span>
            </span>
            <ChevronRight size={18} style={{ color: 'var(--color-text-tertiary)' }} />
          </button>
        ) : mentor.status === 'pending' ? (
          <div style={{ ...card, display: 'flex', gap: 12 }}>
            <Clock size={20} style={{ color: 'var(--color-accent)', flexShrink: 0, marginTop: 2 }} />
            <div>
              <p style={{ ...body, fontWeight: 700 }}>{t('Deine Mentor-Bewerbung ist eingegangen')}</p>
              <p style={{ ...muted, fontSize: 12.5 }}>{t('Als Nächstes lernen dich unsere Leiter in einem kurzen Videocall kennen. Du bekommst dafür eine Benachrichtigung.')}</p>
            </div>
          </div>
        ) : (
          <MentorStatusRow mentor={mentor} active={mentees.length} m={m} />
        )}

        {isAppAdmin && (
          <button onClick={() => setAdmin(true)} style={{ ...secondaryBtn, justifyContent: 'flex-start' }}>
            <ShieldCheck size={17} style={{ color: 'var(--color-accent)' }} /> {t('Mentor-Bewerbungen prüfen')}
          </button>
        )}
      </div>

      {current && <MentorshipDetail ms={current} me={user?.id} person={m.people[current.mentee_id === user?.id ? current.mentor_id : current.mentee_id]} m={m} onClose={() => setDetail(null)} />}
      {apply && <ApplySheet m={m} onClose={() => setApply(false)} />}
      {admin && <AdminSheet onClose={() => setAdmin(false)} />}
    </div>
  )
}

function Row({ p, top, sub, onClick, highlight }) {
  return (
    <button onClick={onClick} style={{ ...card, display: 'flex', alignItems: 'center', gap: 12, cursor: 'pointer', textAlign: 'left', border: `1.5px solid ${highlight ? 'var(--color-accent)' : 'var(--color-bg-secondary)'}` }}>
      <MiniAvatar p={p} />
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ ...label, display: 'block', fontSize: 10 }}>{top}</span>
        <span style={{ ...body, fontWeight: 700, display: 'block' }}>{displayName(p)}</span>
        {sub && <span style={{ ...muted, fontSize: 12.5, display: 'block' }}>{sub}</span>}
      </span>
      <ChevronRight size={18} style={{ color: 'var(--color-text-tertiary)' }} />
    </button>
  )
}

function MentorStatusRow({ mentor, active, m }) {
  const { t } = useT()
  const { showToast } = useToast()
  const paused = mentor.status === 'paused'
  async function toggle() {
    const res = await m.setPaused(!paused)
    if (res.error) showToast(mentoringError(t, res.error), 'error')
  }
  return (
    <div style={{ ...card, display: 'flex', alignItems: 'center', gap: 12 }}>
      <ShieldCheck size={20} style={{ color: 'var(--color-accent)', flexShrink: 0 }} />
      <span style={{ flex: 1 }}>
        <span style={{ ...body, fontWeight: 700, display: 'block' }}>{paused ? t('Mentor (pausiert)') : t('Du bist Mentor')}</span>
        <span style={{ ...muted, fontSize: 12.5, display: 'block' }}>{t('{n} von {m} Plätzen belegt', { n: active, m: mentor.capacity })}</span>
      </span>
      <button onClick={toggle} style={{ ...secondaryBtn, padding: '8px 11px', fontSize: 13 }}>
        {paused ? <><Play size={14} /> {t('Fortsetzen')}</> : <><Pause size={14} /> {t('Pausieren')}</>}
      </button>
    </div>
  )
}

function MentorshipDetail({ ms, me, person, m, onClose }) {
  const { t } = useT()
  const navigate = useNavigate()
  const { showToast } = useToast()
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const iAmMentor = ms.mentor_id === me
  const active = ms.status === 'active'

  async function run(fn, okMsg) {
    setBusy(true)
    const res = await fn()
    setBusy(false)
    if (res.error) { showToast(mentoringError(t, res.error), 'error'); return null }
    if (okMsg) showToast(okMsg)
    return res
  }
  async function video() {
    const res = await run(() => m.callRoom(ms.id))
    if (res?.data) { onClose(); navigate(`/call/${res.data}`) }
  }
  async function accept() {
    const res = await run(() => m.decide(ms.id, true), t('Mentoring gestartet 🙌'))
    if (res?.data) { onClose(); navigate(`/chat/${res.data}`) }
  }
  async function decline() {
    if (await run(() => m.decide(ms.id, false, note.trim()), t('Anfrage abgelehnt'))) onClose()
  }
  async function end() {
    if (!window.confirm(active ? t('Mentoring wirklich beenden?') : t('Anfrage zurückziehen?'))) return
    if (await run(() => m.end(ms.id), active ? t('Mentoring beendet') : t('Anfrage zurückgezogen'))) onClose()
  }

  const footer = active ? (
    <>
      {ms.conversation_id && <button style={{ ...secondaryBtn, flex: 1 }} onClick={() => { onClose(); navigate(`/chat/${ms.conversation_id}`) }}><MessageCircle size={17} /> {t('Chat')}</button>}
      <button style={{ ...primaryBtn(busy), flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }} disabled={busy} onClick={video}><Video size={17} /> {t('Videoanruf')}</button>
    </>
  ) : iAmMentor ? (
    <>
      <button style={{ ...secondaryBtn, flex: 1 }} disabled={busy} onClick={decline}>{t('Ablehnen')}</button>
      <button style={{ ...primaryBtn(busy), flex: 1 }} disabled={busy} onClick={accept}>{t('Annehmen')}</button>
    </>
  ) : null

  return (
    <Overlay title={iAmMentor ? t('Mentoring-Anfrage') : t('Mentoring')} onClose={onClose} footer={footer}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <MiniAvatar p={person} size={52} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <p style={{ ...body, fontSize: 17, fontWeight: 700 }}>{displayName(person)}</p>
          <p style={muted}>{iAmMentor ? t('möchte von dir begleitet werden') : active ? t('ist dein Mentor') : t('Anfrage gesendet – warte auf Antwort')}</p>
        </div>
        {person?.id && <button onClick={() => { onClose(); navigate(`/user/${person.id}`) }} style={{ ...secondaryBtn, padding: '7px 10px', fontSize: 12.5 }}>{t('Profil')}</button>}
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {ms.course && <span style={chip}>{courseTitle(ms.course, ms.shared_notes)}</span>}
        {(ms.topics || []).filter(id => id !== ms.course).map(id => topicOf(id) && <span key={id} style={chip}>{topicOf(id).emoji} {t(topicOf(id).label)}</span>)}
      </div>

      {ms.message && (
        <div style={card}>
          <p style={{ ...label, marginBottom: 6 }}>{t('Nachricht')}</p>
          <p style={{ ...body, whiteSpace: 'pre-wrap' }}>{ms.message}</p>
        </div>
      )}

      {iAmMentor && !active && (
        <div style={{ ...card, display: 'flex', flexDirection: 'column', gap: 6 }}>
          <p style={muted}>{t('Wenn du annimmst, startet ein Chat mit euch beiden. Von dort aus könnt ihr jederzeit einen Videoanruf starten und zusammen in der Bibel lesen.')}</p>
          <textarea value={note} onChange={e => setNote(e.target.value)} maxLength={500} rows={2} placeholder={t('Kurze Nachricht, falls du ablehnst (optional)')} style={{ ...input, backgroundColor: 'var(--color-bg)' }} />
        </div>
      )}

      {ms.shared_notes ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <p style={label}>{iAmMentor ? t('Geteilte Notizen ({n})', { n: notesCount(ms.shared_notes) }) : t('Deine geteilten Notizen')}</p>
          <NotesView notes={ms.shared_notes} />
        </div>
      ) : (
        <p style={muted}>{t('Es wurden keine Notizen geteilt.')}</p>
      )}

      {(active || !iAmMentor) && (
        <button onClick={end} disabled={busy} style={{ alignSelf: 'center', background: 'none', border: 'none', cursor: 'pointer', fontFamily: font, fontSize: 13, color: 'var(--color-text-muted)', textDecoration: 'underline' }}>
          {active ? t('Mentoring beenden') : t('Anfrage zurückziehen')}
        </button>
      )}
    </Overlay>
  )
}

const chip = { fontFamily: font, fontSize: 12, padding: '4px 9px', borderRadius: 12, backgroundColor: 'var(--color-bg-secondary)', color: 'var(--color-text-secondary)' }

function ApplySheet({ m, onClose }) {
  const { t } = useT()
  const { showToast } = useToast()
  const [topics, setTopics] = useState(m.mentor?.topics || [])
  const [bio, setBio] = useState(m.mentor?.bio || '')
  const [motivation, setMotivation] = useState(m.mentor?.motivation || '')
  const [capacity, setCapacity] = useState(m.mentor?.capacity || 3)
  const [busy, setBusy] = useState(false)
  const ok = topics.length > 0 && bio.trim().length >= 20 && motivation.trim().length >= 20

  async function send() {
    setBusy(true)
    const res = await m.apply(topics, bio.trim(), motivation.trim(), capacity)
    setBusy(false)
    if (res.error) { showToast(mentoringError(t, res.error), 'error'); return }
    showToast(t('Bewerbung gesendet 🙌'))
    onClose()
  }

  return (
    <Overlay title={t('Mentor werden')} onClose={onClose} footer={<button style={{ ...primaryBtn(!ok || busy), flex: 1 }} disabled={!ok || busy} onClick={send}>{t('Bewerbung senden')}</button>}>
      <p style={muted}>{t('Mentoren begleiten Menschen persönlich im Glauben: Beziehung aufbauen, zusammen beten und Bibel lesen, Fragen ehrlich beantworten. So läuft es ab:')}</p>
      <ol style={{ ...muted, margin: 0, paddingLeft: 20, display: 'flex', flexDirection: 'column', gap: 4 }}>
        <li>{t('Du bewirbst dich mit Themen und ein paar Sätzen über dich.')}</li>
        <li>{t('Unsere Leiter laden dich zu einem kurzen Kennenlern-Videocall ein.')}</li>
        <li>{t('Passt es, wirst du freigeschaltet und Menschen mit passenden Themen können dich anfragen.')}</li>
      </ol>
      <div>
        <p style={{ ...label, marginBottom: 8 }}>{t('Deine Themen')}</p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {MENTOR_TOPICS.map(tp => {
            const on = topics.includes(tp.id)
            return (
              <button key={tp.id} aria-pressed={on} onClick={() => setTopics(c => on ? c.filter(x => x !== tp.id) : [...c, tp.id])}
                style={{ padding: '7px 11px', borderRadius: 20, cursor: 'pointer', fontFamily: font, fontSize: 13, border: `1.5px solid ${on ? 'var(--color-accent)' : 'var(--color-bg-secondary)'}`, backgroundColor: on ? 'var(--color-accent-light)' : 'var(--color-bg-secondary)', color: 'var(--color-text)', fontWeight: on ? 700 : 500 }}>
                {tp.emoji} {t(tp.label)}
              </button>
            )
          })}
        </div>
      </div>
      <div>
        <p style={{ ...label, marginBottom: 6 }}>{t('Über dich (sehen Mentees)')}</p>
        <textarea value={bio} onChange={e => setBio(e.target.value)} maxLength={1000} rows={3} placeholder={t('Wer bist du, wie bist du zum Glauben gekommen, wo bist du in einer Gemeinde?')} style={input} />
      </div>
      <div>
        <p style={{ ...label, marginBottom: 6 }}>{t('Warum möchtest du Mentor sein? (sehen nur die Leiter)')}</p>
        <textarea value={motivation} onChange={e => setMotivation(e.target.value)} maxLength={2000} rows={3} placeholder={t('Deine Motivation und Erfahrung in Jüngerschaft')} style={input} />
      </div>
      <div>
        <p style={{ ...label, marginBottom: 8 }}>{t('Wie viele Personen kannst du gleichzeitig begleiten?')}</p>
        <div style={{ display: 'flex', gap: 6 }}>
          {[1, 2, 3, 5, 8].map(n => (
            <button key={n} onClick={() => setCapacity(n)} aria-pressed={capacity === n}
              style={{ flex: 1, padding: '10px 0', borderRadius: 12, cursor: 'pointer', fontFamily: font, fontSize: 15, fontWeight: 700, border: `1.5px solid ${capacity === n ? 'var(--color-accent)' : 'var(--color-bg-secondary)'}`, backgroundColor: capacity === n ? 'var(--color-accent-light)' : 'var(--color-bg-secondary)', color: 'var(--color-text)' }}>
              {n}
            </button>
          ))}
        </div>
      </div>
    </Overlay>
  )
}

const STATUS_LABEL = { pending: 'Offen', approved: 'Freigeschaltet', declined: 'Abgelehnt', paused: 'Pausiert' }

function AdminSheet({ onClose }) {
  const { t } = useT()
  const navigate = useNavigate()
  const { showToast } = useToast()
  const [rows, setRows] = useState(null)
  const [filter, setFilter] = useState('pending')
  const [busy, setBusy] = useState(null)

  async function load() {
    const { data, error } = await supabase.rpc('admin_mentor_applications')
    if (error) { showToast(t('Konnte nicht geladen werden.'), 'error'); setRows([]); return }
    setRows(data || [])
  }
  useEffect(() => { load() }, []) // eslint-disable-line react-hooks/exhaustive-deps

  async function call(uid) {
    setBusy(uid)
    const { data, error } = await supabase.rpc('admin_mentor_screening_room', { p_user: uid })
    setBusy(null)
    if (error || !data) { showToast(t('Das hat leider nicht geklappt. Bitte versuche es erneut.'), 'error'); return }
    onClose()
    navigate(`/call/${data}`)
  }
  async function review(uid, status) {
    setBusy(uid)
    const { error } = await supabase.rpc('admin_review_mentor', { p_user: uid, p_status: status, p_note: null })
    setBusy(null)
    if (error) { showToast(t('Das hat leider nicht geklappt. Bitte versuche es erneut.'), 'error'); return }
    showToast(status === 'approved' ? t('Mentor freigeschaltet') : t('Gespeichert'))
    load()
  }

  const list = (rows || []).filter(r => filter === 'all' || r.status === filter)
  return (
    <Overlay title={t('Mentor-Bewerbungen')} onClose={onClose} z={76}>
      <div style={{ display: 'flex', gap: 6 }}>
        {['pending', 'approved', 'all'].map(f => (
          <button key={f} onClick={() => setFilter(f)} style={{ padding: '6px 12px', borderRadius: 16, cursor: 'pointer', fontFamily: font, fontSize: 13, border: 'none', backgroundColor: filter === f ? 'var(--color-accent)' : 'var(--color-bg-secondary)', color: filter === f ? '#000' : 'var(--color-text)', fontWeight: 600 }}>
            {f === 'pending' ? t('Offen') : f === 'approved' ? t('Freigeschaltet') : t('Alle')}
          </button>
        ))}
      </div>
      {rows === null && <div style={{ height: 90, borderRadius: 16, backgroundColor: 'var(--color-bg-secondary)', animation: 'pulse 1.5s ease-in-out infinite' }} />}
      {rows && !list.length && <p style={muted}>{t('Keine Einträge.')}</p>}
      {list.map(r => (
        <div key={r.user_id} style={{ ...card, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <MiniAvatar p={r} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <p style={{ ...body, fontWeight: 700 }}>{displayName(r)}</p>
              <p style={{ ...muted, fontSize: 12 }}>{t(STATUS_LABEL[r.status])} · {t('{n} von {m} Plätzen belegt', { n: r.active_count, m: r.capacity })}</p>
            </div>
            <button onClick={() => { onClose(); navigate(`/user/${r.user_id}`) }} style={{ ...secondaryBtn, padding: '6px 9px', fontSize: 12 }}>{t('Profil')}</button>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
            {(r.topics || []).map(id => topicOf(id) && <span key={id} style={{ ...chip, backgroundColor: 'var(--color-bg)' }}>{topicOf(id).emoji} {t(topicOf(id).label)}</span>)}
          </div>
          {r.bio && <p style={{ ...muted, color: 'var(--color-text)', whiteSpace: 'pre-wrap' }}>{r.bio}</p>}
          {r.motivation && <p style={{ ...muted, fontStyle: 'italic', whiteSpace: 'pre-wrap' }}>{r.motivation}</p>}
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button disabled={busy === r.user_id} onClick={() => call(r.user_id)} style={{ ...secondaryBtn, flex: 1, padding: '9px 10px', fontSize: 13 }}><Video size={15} /> {t('Kennenlern-Call')}</button>
            {r.status !== 'approved' && <button disabled={busy === r.user_id} onClick={() => review(r.user_id, 'approved')} style={{ ...primaryBtn(busy === r.user_id), flex: 1, padding: '9px 10px', fontSize: 13 }}>{t('Freischalten')}</button>}
            {r.status !== 'declined' && <button disabled={busy === r.user_id} onClick={() => review(r.user_id, 'declined')} style={{ ...secondaryBtn, padding: '9px 10px', fontSize: 13 }}>{t('Ablehnen')}</button>}
          </div>
        </div>
      ))}
    </Overlay>
  )
}
