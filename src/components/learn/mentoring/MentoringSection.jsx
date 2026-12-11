import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { Users, Video, MessageCircle, ChevronRight, ShieldCheck, Clock, Pause, Play, Search, Inbox, HeartHandshake } from 'lucide-react'
import { FindMentorForm, menteeState } from './CourseSummary'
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
  const [pool, setPool] = useState(false)
  const [find, setFind] = useState(false)
  const [poolCount, setPoolCount] = useState(null)
  const isMentor = m.mentor?.status === 'approved'

  useEffect(() => {
    if (!isMentor) return
    m.pool().then(r => setPoolCount(r.data ? r.data.length : null))
  }, [isMentor, pool]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!focus) return
    if (focus === 'admin') { if (isAppAdmin) { setAdmin(true); onFocusDone?.() } return }
    if (focus === 'pool') { if (isMentor) { setPool(true); onFocusDone?.() } return }
    if (m.mentorships.some(x => x.id === focus)) { setDetail(focus); onFocusDone?.() }
  }, [focus, isAppAdmin, isMentor, m.mentorships]) // eslint-disable-line react-hooks/exhaustive-deps

  const asMentee = m.mentorships.filter(x => x.mentee_id === user?.id && ['open', 'offered', 'requested', 'active'].includes(x.status))
  const asMentor = m.mentorships.filter(x => x.mentor_id === user?.id && ['offered', 'requested', 'active'].includes(x.status))
  const requests = asMentor.filter(x => x.status === 'requested')
  const offers = asMentor.filter(x => x.status === 'offered')
  const mentees = asMentor.filter(x => x.status === 'active')
  const mentor = m.mentor
  const current = detail && m.mentorships.find(x => x.id === detail)
  const hasGeneralRequest = asMentee.some(x => !x.course && x.status !== 'active')

  return (
    <div>
      <p style={{ ...label, marginBottom: 10 }}>{t('Mentoring')}</p>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {asMentee.map(x => {
          const st = menteeState(t, x)
          return (
            <Row key={x.id} p={x.mentor_id ? m.people[x.mentor_id] : null} top={st.label}
              title={x.mentor_id ? null : courseTitle(x.course, x.shared_notes) || t('Allgemeine Begleitung')}
              sub={x.mentor_id ? courseTitle(x.course, x.shared_notes) : t('Wartet auf einen Mentor')}
              onClick={() => setDetail(x.id)} highlight={x.status === 'active' || x.status === 'offered'} />
          )
        })}
        {requests.map(x => (
          <Row key={x.id} p={m.people[x.mentee_id]} top={t('Neue Mentoring-Anfrage')} sub={courseTitle(x.course, x.shared_notes)} onClick={() => setDetail(x.id)} highlight />
        ))}
        {offers.map(x => (
          <Row key={x.id} p={m.people[x.mentee_id]} top={t('Wartet auf Zusage')} sub={courseTitle(x.course, x.shared_notes)} onClick={() => setDetail(x.id)} />
        ))}
        {mentees.map(x => (
          <Row key={x.id} p={m.people[x.mentee_id]} top={t('Du begleitest')} sub={courseTitle(x.course, x.shared_notes)} onClick={() => setDetail(x.id)} />
        ))}

        {!hasGeneralRequest && (
          <button onClick={() => setFind(true)} style={{ ...card, display: 'flex', alignItems: 'center', gap: 12, border: '1.5px solid var(--color-accent)', cursor: 'pointer', textAlign: 'left' }}>
            <Search size={20} style={{ color: 'var(--color-accent)', flexShrink: 0 }} />
            <span style={{ flex: 1 }}>
              <span style={{ ...body, fontWeight: 700, display: 'block' }}>{t('Mentor finden')}</span>
              <span style={{ ...muted, fontSize: 12.5, display: 'block' }}>{t('Anfrage ausfüllen – passende Mentoren melden sich bei dir.')}</span>
            </span>
            <ChevronRight size={18} style={{ color: 'var(--color-text-tertiary)' }} />
          </button>
        )}

        {isMentor && (
          <button onClick={() => setPool(true)} style={{ ...card, display: 'flex', alignItems: 'center', gap: 12, border: '1.5px solid var(--color-accent)', cursor: 'pointer', textAlign: 'left', backgroundColor: 'var(--color-accent-light)' }}>
            <Inbox size={20} style={{ color: 'var(--color-accent)', flexShrink: 0 }} />
            <span style={{ flex: 1 }}>
              <span style={{ ...body, fontWeight: 700, display: 'block' }}>{t('Anfragenpool')}{poolCount ? ` · ${poolCount}` : ''}</span>
              <span style={{ ...muted, fontSize: 12.5, display: 'block' }}>{t('Menschen, die sich einen Mentor wünschen – such dir aus, wen du begleitest.')}</span>
            </span>
            <ChevronRight size={18} style={{ color: 'var(--color-text-tertiary)' }} />
          </button>
        )}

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
      {pool && <PoolSheet m={m} onClose={() => setPool(false)} onClaimed={id => { setPool(false); setDetail(id) }} />}
      {find && <FindMentorForm m={m} onBack={() => setFind(false)} onDone={() => setFind(false)} />}
    </div>
  )
}

// Anfragenpool für freigegebene Mentoren
function PoolSheet({ m, onClose, onClaimed }) {
  const { t } = useT()
  const navigate = useNavigate()
  const { showToast } = useToast()
  const [rows, setRows] = useState(null)
  const [busy, setBusy] = useState(null)
  const myTopics = m.mentor?.topics || []

  async function load() {
    const r = await m.pool()
    setRows(r.data || [])
  }
  useEffect(() => { load() }, []) // eslint-disable-line react-hooks/exhaustive-deps

  async function claim(row) {
    if (!window.confirm(t('{name} begleiten? Die Person bekommt eine Nachricht und entscheidet, ob sie annimmt.', { name: displayName(row) || t('Diese Person') }))) return
    setBusy(row.id)
    const res = await m.claim(row.id)
    setBusy(null)
    if (res.error) { showToast(mentoringError(t, res.error), 'error'); load(); return }
    showToast(t('Angebot gesendet – wir sagen dir Bescheid, sobald geantwortet wurde.'))
    onClaimed(row.id)
  }

  return (
    <Overlay title={t('Anfragenpool')} onClose={onClose} z={76}>
      <p style={muted}>{t('Diese Menschen wünschen sich einen Mentor. Passende Themen stehen oben. Notizen siehst du erst, wenn die Person dich annimmt.')}</p>
      {rows === null && <div style={{ height: 110, borderRadius: 16, backgroundColor: 'var(--color-bg-secondary)', animation: 'pulse 1.5s ease-in-out infinite' }} />}
      {rows && !rows.length && <p style={{ ...muted, textAlign: 'center', padding: 20 }}>{t('Gerade gibt es keine offenen Anfragen. Wir benachrichtigen dich, sobald jemand mit passenden Themen sucht.')}</p>}
      {(rows || []).map(r => (
        <div key={r.id} style={{ ...card, display: 'flex', flexDirection: 'column', gap: 10, border: r.matches > 0 ? '1.5px solid var(--color-accent)' : '1px solid var(--color-bg-secondary)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <MiniAvatar p={r} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <p style={{ ...body, fontWeight: 700 }}>{displayName(r)}</p>
              <p style={{ ...muted, fontSize: 12 }}>{new Date(r.created_at).toLocaleDateString()}{r.course ? ` · ${r.course_title || courseTitle(r.course)}` : ''}</p>
            </div>
            <button onClick={() => { onClose(); navigate(`/user/${r.mentee_id}`) }} style={{ ...secondaryBtn, padding: '6px 9px', fontSize: 12 }}>{t('Profil')}</button>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
            {(r.topics || []).map(id => topicOf(id) && (
              <span key={id} style={{ ...chip, backgroundColor: myTopics.includes(id) ? 'var(--color-accent-light)' : 'var(--color-bg)', fontWeight: myTopics.includes(id) ? 700 : 400 }}>{topicOf(id).emoji} {t(topicOf(id).label)}</span>
            ))}
          </div>
          {r.message && <p style={{ ...body, whiteSpace: 'pre-wrap' }}>{r.message}</p>}
          {r.has_notes && <p style={{ ...muted, fontSize: 12 }}>📝 {t('Hat Notizen aus dem Kurs angehängt')}</p>}
          <button disabled={busy === r.id} onClick={() => claim(r)} style={{ ...primaryBtn(busy === r.id), display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
            <HeartHandshake size={17} /> {t('Ich möchte begleiten')}
          </button>
        </div>
      ))}
    </Overlay>
  )
}

function Row({ p, top, title, sub, onClick, highlight }) {
  return (
    <button onClick={onClick} style={{ ...card, display: 'flex', alignItems: 'center', gap: 12, cursor: 'pointer', textAlign: 'left', border: `1.5px solid ${highlight ? 'var(--color-accent)' : 'var(--color-bg-secondary)'}` }}>
      {p ? <MiniAvatar p={p} /> : <span style={{ width: 40, height: 40, borderRadius: 20, flexShrink: 0, backgroundColor: 'var(--color-accent-light)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Inbox size={19} style={{ color: 'var(--color-accent)' }} /></span>}
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ ...label, display: 'block', fontSize: 10 }}>{top}</span>
        <span style={{ ...body, fontWeight: 700, display: 'block' }}>{title || displayName(p)}</span>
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
  const [mentorCard, setMentorCard] = useState(null)
  const iAmMentor = ms.mentor_id === me
  const { status } = ms
  const active = status === 'active'

  // Mentee entscheidet über ein Angebot → kurzes Mentor-Profil (Bio, Themen) zeigen
  useEffect(() => {
    if (iAmMentor || status !== 'offered' || !ms.mentor_id) return
    supabase.rpc('mentor_public_profile', { p_user: ms.mentor_id }).then(({ data }) => setMentorCard(Array.isArray(data) ? data[0] : data))
  }, [iAmMentor, status, ms.mentor_id])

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
  // Alte Direktanfrage: Mentor entscheidet
  async function accept() {
    const res = await run(() => m.decide(ms.id, true), t('Mentoring gestartet 🙌'))
    if (res?.data) { onClose(); navigate(`/chat/${res.data}`) }
  }
  async function decline() {
    if (await run(() => m.decide(ms.id, false, note.trim()), t('Anfrage abgelehnt'))) onClose()
  }
  // Pool: Mentee entscheidet über das Angebot
  async function respond(yes) {
    if (!yes && !window.confirm(t('Angebot ablehnen? Deine Anfrage geht zurück in den Pool.'))) return
    const res = await run(() => m.respond(ms.id, yes), yes ? t('Mentoring gestartet 🙌') : t('Abgelehnt – deine Anfrage ist wieder im Pool'))
    if (!res) return
    onClose()
    if (yes && res.data) navigate(`/chat/${res.data}`)
  }
  async function end() {
    const q = active ? t('Mentoring wirklich beenden?') : iAmMentor && status === 'offered' ? t('Angebot zurückziehen?') : t('Anfrage zurückziehen?')
    if (!window.confirm(q)) return
    const ok = active ? t('Mentoring beendet') : t('Zurückgezogen')
    if (await run(() => m.end(ms.id), ok)) onClose()
  }

  const footer = active ? (
    <>
      {ms.conversation_id && <button style={{ ...secondaryBtn, flex: 1 }} onClick={() => { onClose(); navigate(`/chat/${ms.conversation_id}`) }}><MessageCircle size={17} /> {t('Chat')}</button>}
      <button style={{ ...primaryBtn(busy), flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }} disabled={busy} onClick={video}><Video size={17} /> {t('Videoanruf')}</button>
    </>
  ) : iAmMentor && status === 'requested' ? (
    <>
      <button style={{ ...secondaryBtn, flex: 1 }} disabled={busy} onClick={decline}>{t('Ablehnen')}</button>
      <button style={{ ...primaryBtn(busy), flex: 1 }} disabled={busy} onClick={accept}>{t('Annehmen')}</button>
    </>
  ) : !iAmMentor && status === 'offered' ? (
    <>
      <button style={{ ...secondaryBtn, flex: 1 }} disabled={busy} onClick={() => respond(false)}>{t('Ablehnen')}</button>
      <button style={{ ...primaryBtn(busy), flex: 1 }} disabled={busy} onClick={() => respond(true)}>{t('Annehmen')}</button>
    </>
  ) : null

  const subline = iAmMentor
    ? (status === 'offered' ? t('Wartet auf Zusage – du hast angeboten, zu begleiten') : status === 'requested' ? t('möchte von dir begleitet werden') : t('Du begleitest diese Person'))
    : (active ? t('ist dein Mentor') : status === 'offered' ? t('möchte dich als Mentor begleiten') : status === 'open' ? t('Deine Anfrage liegt im Mentoring-Pool') : t('Anfrage gesendet – warte auf Antwort'))

  return (
    <Overlay title={iAmMentor && status === 'requested' ? t('Mentoring-Anfrage') : t('Mentoring')} onClose={onClose} footer={footer}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        {person ? <MiniAvatar p={person} size={52} /> : <span style={{ width: 52, height: 52, borderRadius: 26, flexShrink: 0, backgroundColor: 'var(--color-accent-light)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Inbox size={24} style={{ color: 'var(--color-accent)' }} /></span>}
        <div style={{ flex: 1, minWidth: 0 }}>
          <p style={{ ...body, fontSize: 17, fontWeight: 700 }}>{person ? displayName(person) : t('Wartet auf einen Mentor')}</p>
          <p style={muted}>{subline}</p>
        </div>
        {person?.id && <button onClick={() => { onClose(); navigate(`/user/${person.id}`) }} style={{ ...secondaryBtn, padding: '7px 10px', fontSize: 12.5 }}>{t('Profil')}</button>}
      </div>

      {!iAmMentor && status === 'open' && (
        <div style={{ ...card, display: 'flex', gap: 10 }}>
          <Clock size={18} style={{ color: 'var(--color-accent)', flexShrink: 0, marginTop: 2 }} />
          <p style={muted}>{t('Geprüfte Mentoren mit passenden Themen sehen deine Anfrage. Sobald dich jemand begleiten möchte, bekommst du eine Nachricht und kannst annehmen oder ablehnen.')}</p>
        </div>
      )}

      {mentorCard && (
        <div style={{ ...card, display: 'flex', flexDirection: 'column', gap: 8, border: '1.5px solid var(--color-accent)' }}>
          <p style={label}>{t('Über deinen möglichen Mentor')}</p>
          {mentorCard.bio && <p style={{ ...body, whiteSpace: 'pre-wrap' }}>{mentorCard.bio}</p>}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
            {(mentorCard.topics || []).map(id => topicOf(id) && <span key={id} style={{ ...chip, backgroundColor: 'var(--color-bg)' }}>{topicOf(id).emoji} {t(topicOf(id).label)}</span>)}
          </div>
          <p style={{ ...muted, fontSize: 12.5 }}>{t('Wenn du annimmst, startet ein Chat mit euch beiden – von dort könnt ihr auch per Video sprechen.')}</p>
        </div>
      )}

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {ms.course && <span style={chip}>{courseTitle(ms.course, ms.shared_notes)}</span>}
        {(ms.topics || []).filter(id => id !== ms.course).map(id => topicOf(id) && <span key={id} style={chip}>{topicOf(id).emoji} {t(topicOf(id).label)}</span>)}
      </div>

      {ms.message && (
        <div style={card}>
          <p style={{ ...label, marginBottom: 6 }}>{iAmMentor ? t('Nachricht') : t('Deine Anfrage')}</p>
          <p style={{ ...body, whiteSpace: 'pre-wrap' }}>{ms.message}</p>
        </div>
      )}

      {iAmMentor && status === 'requested' && (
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
      ) : ms.course ? (
        <p style={muted}>{t('Es wurden keine Notizen geteilt.')}</p>
      ) : null}

      {!(iAmMentor && status === 'requested') && (
        <button onClick={end} disabled={busy} style={{ alignSelf: 'center', background: 'none', border: 'none', cursor: 'pointer', fontFamily: font, fontSize: 13, color: 'var(--color-text-muted)', textDecoration: 'underline' }}>
          {active ? t('Mentoring beenden') : iAmMentor ? t('Angebot zurückziehen') : t('Anfrage zurückziehen')}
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
