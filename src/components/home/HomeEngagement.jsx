import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Camera, Check, ChevronRight, Mic, PenLine, X } from 'lucide-react'
import Avatar, { AvatarStack, firstName } from '../common/Avatar'
import { useAuth } from '../../hooks/useAuth'
import { markGreeted, useGreeted } from '../../lib/greeted'
import { questionText } from '../../lib/dailyQuestion'
import { openEngage } from '../../lib/engage'
import { haptic } from '../../lib/haptics'
import { toDate } from '../../lib/prayerDays'
import { useT, getLocale } from '../../i18n'
import '../engage/engage.css'

const Skeleton = ({ h }) => <div style={{ height: h, borderRadius: 22, backgroundColor: 'var(--color-warm-4)', animation: 'pulse 1.5s ease-in-out infinite' }} />
export const sectionLabel = { fontFamily: 'var(--font-ui)', fontSize: 11, fontWeight: 600, color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px', margin: 0 }

// Gemerkt auf dem Gerät: vom Nutzer weggetippte Karten
export function useDismissed(key) {
  const [, redraw] = useState(0)
  let gone = false
  try { gone = !!localStorage.getItem(key) } catch { /* nicht gemerkt */ }
  return [gone, () => { try { localStorage.setItem(key, '1') } catch { /* egal */ } redraw(n => n + 1) }]
}

// ─── Frage des Tages ─────────────────────────────────────────
export function DailyQuestionCard({ q }) {
  const { t } = useT()
  const navigate = useNavigate()
  if (q === undefined) return <Skeleton h={168} />
  if (!q) return null
  const answers = q.answers || 0
  return (
    <section className="eg-card q-card" onClick={() => navigate('/question')}>
      <span className="q-emoji" aria-hidden="true">{q.emoji}</span>
      <p className="eg-label" style={{ margin: 0 }}>{t('Frage des Tages')}</p>
      <h2 className="q-title">{questionText(q)}</h2>
      <div className="q-foot">
        {q.mine ? (
          <button type="button" className="eg-btn press-scale" onClick={e => { e.stopPropagation(); navigate('/question') }}>
            {answers > 1 ? t('Antworten ansehen') : t('Deine Antwort ansehen')}
          </button>
        ) : (
          <>
            <button type="button" className="eg-btn press-scale" onClick={e => { e.stopPropagation(); openEngage('question', { question: q }) }}><PenLine size={17} /> {t('Antworten')}</button>
            <button type="button" className="eg-round press-scale" onClick={e => { e.stopPropagation(); openEngage('question', { question: q, autoVoice: true }) }} aria-label={t('Mit Sprachnachricht antworten')}><Mic size={20} /></button>
          </>
        )}
        {answers > 0 && (
          <span className="q-people">
            <AvatarStack people={q.people || []} max={3} size={26} ringColor="var(--color-surface)" />
            {answers === 1 ? t('1 Antwort') : t('{n} Antworten', { n: answers })}
          </span>
        )}
      </div>
    </section>
  )
}

// ─── Live-Gebet ──────────────────────────────────────────────
const STARS = [[72, 18, 3], [84, 38, 4], [93, 22, 2.5], [78, 60, 3], [90, 72, 3.5], [66, 40, 2.5], [97, 52, 3]]
export function LivePrayerCard({ live }) {
  const { t } = useT()
  const navigate = useNavigate()
  if (live === undefined) return <Skeleton h={150} />
  const count = live?.count || 0
  return (
    <section data-tour="live" className="eg-card live-card" onClick={() => navigate('/live')}>
      {STARS.map(([x, y, s], i) => <i key={i} className="live-star" aria-hidden="true" style={{ left: `${x}%`, top: `${y}%`, width: s, height: s, animationDelay: `${i * 0.47}s` }} />)}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <span className="live-badge"><i />LIVE</span>
        {count > 0 && <span style={{ fontSize: 13, fontWeight: 700 }}>{count === 1 ? t('1 Person betet gerade') : t('{n} beten gerade', { n: count })}</span>}
      </div>
      <h2 className="eg-title" style={{ marginTop: 10, fontSize: 19 }}>{t('Gemeinsam live beten')}</h2>
      <p className="eg-text" style={{ maxWidth: '82%' }}>{t('Jede Minute ein Anliegen, für das alle zusammen beten. Mit Chat und Sprachraum.')}</p>
      <div className="q-foot" style={{ marginTop: 14 }}>
        <button type="button" className="eg-btn live-btn press-scale" onClick={e => { e.stopPropagation(); navigate('/live') }}>{t('Dabei sein')}</button>
        {live?.people?.length > 0 && <AvatarStack people={live.people} max={4} size={28} ringColor="#0F1638" />}
      </div>
    </section>
  )
}

// ─── Start in 3 Schritten ────────────────────────────────────
export const startSteps = s => [
  { key: 'siblings', done: (s?.siblings || 0) >= 3, value: Math.min(3, s?.siblings || 0), of: 3 },
  { key: 'community', done: (s?.communities || 0) > 0 },
  { key: 'pray', done: !!s?.prayed },
]
export function StartStepsCard({ start }) {
  const { t } = useT()
  const { user } = useAuth()
  const [gone, dismiss] = useDismissed(`oikos_start_card:${user?.id}`)
  if (!start || gone) return null
  const steps = startSteps(start)
  const done = steps.filter(s => s.done).length
  if (done === 3) return null
  const text = {
    siblings: [t('3 Geschwister hinzufügen'), t('{n} von 3', { n: steps[0].value })],
    community: [t('Einer Community beitreten'), t('Chat, Gebete und Treffen')],
    pray: [t('Für ein Anliegen beten'), t('Damit beginnt deine Serie')],
  }
  return (
    <section className="eg-card">
      <button type="button" className="eg-x" onClick={dismiss} aria-label={t('Ausblenden')}><X size={18} /></button>
      <h2 className="eg-title" style={{ paddingRight: 34 }}>{t('Start in 3 Schritten')}</h2>
      <div className="st-bar" style={{ margin: '12px 0 14px' }}><i style={{ width: `${Math.max(6, (done / 3) * 100)}%` }} /></div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {steps.map((s, i) => (
          <button key={s.key} type="button" className={`st-row press-scale${s.done ? ' done' : ''}`} disabled={s.done} onClick={() => openEngage('start', { step: i })}>
            <span className="st-num">{s.done ? <Check size={17} strokeWidth={3} /> : i + 1}</span>
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: 'block', fontSize: 15, fontWeight: 700 }}>{text[s.key][0]}</span>
              {!s.done && <span style={{ display: 'block', fontSize: 12.5, color: 'var(--color-text-secondary)' }}>{text[s.key][1]}</span>}
            </span>
            {!s.done && <ChevronRight size={18} color="var(--color-text-secondary)" />}
          </button>
        ))}
      </div>
    </section>
  )
}

// Ganz neue Konten: Einstieg einmal von selbst öffnen
export function useAutoStart(start) {
  const { user } = useAuth()
  useEffect(() => {
    if (!user || !start || startSteps(start).some(s => s.done) || start.siblings > 0) return
    if (!start.created_at || Date.now() - new Date(start.created_at) > 14 * 86400e3) return
    const key = `oikos_start_guide:${user.id}`
    try { if (localStorage.getItem(key)) return; localStorage.setItem(key, '1') } catch { return }
    openEngage('start', { step: 0 })
  }, [user?.id, !!start]) // eslint-disable-line react-hooks/exhaustive-deps
}

// ─── Neu dabei: Sag Hallo ────────────────────────────────────
export function NewcomersCard({ people }) {
  const { t } = useT()
  const navigate = useNavigate()
  const { user } = useAuth()
  const greeted = useGreeted(user?.id)
  const [first] = useState(() => greeted) // gerade Begrüßte bleiben mit Haken stehen
  const list = (people || []).filter(p => !first.includes(p.id))
  if (!list.length) return null
  return (
    <section>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 10, marginBottom: 12 }}>
        <p style={sectionLabel}>{t('Neu dabei: Sag Hallo')}</p>
        <button type="button" onClick={() => navigate('/?tab=community')} style={{ border: 'none', background: 'none', padding: 0, cursor: 'pointer', fontFamily: 'var(--font-ui)', fontSize: 13, fontWeight: 600, color: 'var(--color-accent-dark)' }}>{t('Alle')}</button>
      </div>
      <div className="nw-row" data-no-pager-swipe="">
        {list.map(p => {
          const done = greeted.includes(p.id)
          return (
            <div key={p.id} className="nw-card" style={{ position: 'relative' }}>
              <button type="button" onClick={() => navigate(`/user/${p.id}`)} aria-label={t('Profil von {name}', { name: firstName(p) })} style={{ border: 'none', background: 'none', padding: 0, cursor: 'pointer', borderRadius: '50%' }}><Avatar person={p} size={64} /></button>
              <span className="nw-name">{firstName(p)}</span>
              <span className="nw-sub">{p.city || sinceDays(p.created_at, t)}</span>
              <button type="button" className="nw-btn press-scale" disabled={done} onClick={() => { haptic('light'); openEngage('greet', { person: p }) }}>{done ? t('Begrüßt ✓') : t('Hallo sagen 👋')}</button>
              {!done && <button type="button" className="eg-x" style={{ top: 2, right: 2, width: 32, height: 32 }} onClick={() => markGreeted(user.id, p.id)} aria-label={t('Ausblenden')}><X size={14} /></button>}
            </div>
          )
        })}
      </div>
    </section>
  )
}
function sinceDays(iso, t) {
  const n = Math.floor((Date.now() - new Date(iso)) / 86400e3)
  return n <= 0 ? t('seit heute') : n === 1 ? t('seit gestern') : t('seit {n} Tagen', { n })
}

// ─── Nach einem Event: Foto teilen ───────────────────────────
export function EventPhotoCard({ event }) {
  const { t } = useT()
  const [gone, dismiss] = useDismissed(`oikos_event_photo:${event?.id}`)
  if (!event || gone) return null
  return (
    <section className="eg-card" style={{ background: 'var(--photo-bg)', display: 'flex', alignItems: 'center', gap: 14 }}>
      <button type="button" className="eg-x" onClick={dismiss} aria-label={t('Ausblenden')}><X size={18} /></button>
      <span aria-hidden="true" style={{ fontSize: 40, lineHeight: 1 }}>{event.emoji || '📸'}</span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <h2 className="eg-title" style={{ paddingRight: 26 }}>{t('Wie war „{title}“?', { title: event.title })}</h2>
        <p className="eg-text">{t('Teile ein Foto, damit andere mitfeiern können.')}</p>
        <button type="button" className="eg-btn press-scale" style={{ marginTop: 11, minHeight: 40 }} onClick={() => openEngage('eventPhoto', { event, onPosted: dismiss })}><Camera size={17} /> {t('Foto teilen')}</button>
      </div>
    </section>
  )
}

// ─── Monatsrückblick ist da ──────────────────────────────────
export function ReviewCard({ review }) {
  const { t } = useT()
  const [gone, dismiss] = useDismissed(`oikos_review_card:${review?.month}`)
  if (!review || gone) return null
  const month = new Intl.DateTimeFormat(getLocale(), { month: 'long' }).format(toDate(review.month))
  return (
    <section className="eg-card" onClick={() => openEngage('review', { month: review.month })} style={{ cursor: 'pointer', background: 'linear-gradient(130deg, #3B1D6E, #8A2F6B 55%, #E2703A)', borderColor: 'transparent', color: '#fff' }}>
      <button type="button" className="eg-x" style={{ color: 'rgba(255,255,255,.8)' }} onClick={e => { e.stopPropagation(); dismiss() }} aria-label={t('Ausblenden')}><X size={18} /></button>
      <p className="eg-label" style={{ margin: 0, color: 'rgba(255,255,255,.82)' }}>{t('Monatsrückblick')}</p>
      <h2 className="q-title" style={{ marginTop: 6 }}>{t('Dein {month} im Gebet', { month })}</h2>
      <p className="eg-text" style={{ color: 'rgba(255,255,255,.86)' }}>{review.prayers === 1 ? t('Du hast 1 Mal gebetet. Sieh dir an, was daraus wurde.') : t('Du hast {n} Mal gebetet. Sieh dir an, was daraus wurde.', { n: review.prayers })}</p>
      <button type="button" className="eg-btn press-scale" style={{ marginTop: 14, background: '#fff', color: '#3B1D6E' }}>{t('Ansehen')}</button>
    </section>
  )
}
