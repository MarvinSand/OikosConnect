import { useState, useEffect, useRef } from 'react'
import { font, label, body, card, input, StepTitle, RefCtx, lessonRefCtx, LRef, RevealQuestion, Quiz } from './lessonParts'
import BlockLessonPlayer from './BlockLessonPlayer'
import { actionsOf } from '../../hooks/useLearnProgress'
import { lessonSteps } from '../../lib/learn/userCourses'
import { useNavigate } from 'react-router-dom'
import { X, Clock, Brain, Heart, Hand, Lightbulb, Sparkles, Eye, Check, HandHeart, MessageCircle, BookOpen, Target } from 'lucide-react'
import BodyPortal from '../common/BodyPortal'
import BibleReferenceChip from '../bible/BibleReferenceChip'
import PassageText from './PassageText'
import { formatReferenceLabel } from '../../lib/bibleLink'
import { useToast } from '../../context/ToastContext'
import { useT } from '../../i18n'

const STEPS = [
  { key: 'start', label: 'Einstieg' },
  { key: 'read', label: 'Lesen' },
  { key: 'head', label: 'Kopf' },
  { key: 'aha', label: 'Aha' },
  { key: 'heart', label: 'Herz' },
  { key: 'hand', label: 'Hand' },
  { key: 'finish', label: 'Gebet' },
]

const DECISIONS = [
  { key: 'yes', text: 'Ja, ich möchte Jesus folgen' },
  { key: 'talk', text: 'Ich möchte mit jemandem reden' },
  { key: 'not_yet', text: 'Noch nicht, ich suche weiter' },
]

const draftKey = (c, l) => `oikos-learn-draft:${c}/${l}`
function readDraft(key) {
  try { return JSON.parse(localStorage.getItem(key) || 'null') } catch { return null }
}

// Eine Lektion als geführter Ablauf: Einstieg → Lesen → Kopf → Aha → Herz → Hand → Gebet.
// Zwischenstand liegt lokal (Entwurf), gespeichert wird beim Abschließen.
// Eigene Bibelstudien (Bausteine) → BlockLessonPlayer, offizielle Lektionen → fester Ablauf
export default function LessonPlayer(props) {
  return props.course.lessons[props.index]?.blocks ? <BlockLessonPlayer {...props} /> : <ClassicLessonPlayer {...props} />
}

function ClassicLessonPlayer({ course, index, saved, onSave, onClose, onNext, preview = false, zIndex = 70 }) {
  const { t } = useT()
  const navigate = useNavigate()
  const { showToast } = useToast()
  const lesson = course.lessons[index]
  const key = draftKey(course.id, lesson.id)
  // Eigene Studien können Abschnitte weglassen → nur vorhandene Schritte zeigen
  const steps = (() => { const has = lessonSteps(lesson); return STEPS.filter(s => has[s.key]) })()
  const quizzes = lesson.quizzes?.length ? lesson.quizzes : lesson.quiz ? [lesson.quiz] : []
  const [draft] = useState(() => (preview ? null : readDraft(key)))
  const [step, setStep] = useState(() => Math.min(draft?.step ?? 0, steps.length - 1))
  const [answers, setAnswers] = useState(draft?.answers ?? saved?.answers ?? {})
  // Mehrere Schritte wählbar: Vorschläge (picked) + ein eigener (custom)
  const [picked, setPicked] = useState(() => {
    if (draft?.picked) return draft.picked
    const src = draft?.action != null ? [draft.action] : actionsOf(saved).map(a => a.text)
    return src.filter(x => lesson.hand.includes(x))
  })
  const [custom, setCustom] = useState(() => {
    if (draft?.custom != null) return draft.custom
    const src = draft?.action != null ? [draft.action] : actionsOf(saved).map(a => a.text)
    return src.find(x => x && !lesson.hand.includes(x)) || ''
  })
  const chosen = [...lesson.hand.filter(h => picked.includes(h)), ...(custom.trim() ? [custom.trim()] : [])]
  const [decision, setDecision] = useState(draft?.decision ?? saved?.decision ?? null)
  const [revealed, setRevealed] = useState(draft?.revealed ?? (saved ? lesson.head.map((_, i) => i) : []))
  const [quizPick, setQuizPick] = useState(() => (typeof draft?.quizPick === 'number' ? { 0: draft.quizPick } : draft?.quizPick ?? {}))
  const [busy, setBusy] = useState(false)
  const scrollRef = useRef(null)

  useEffect(() => {
    if (preview) return
    try { localStorage.setItem(key, JSON.stringify({ step, answers, picked, custom, decision, revealed, quizPick })) } catch { /* ignore */ }
  }, [key, step, answers, picked, custom, decision, revealed, quizPick])

  useEffect(() => { scrollRef.current?.scrollTo({ top: 0 }) }, [step])

  const last = step === steps.length - 1

  async function finish() {
    if (preview) { onClose(); return }
    if (lesson.decision && !decision) { showToast(t('Bitte wähle eine Antwort aus.'), 'info'); return }
    setBusy(true)
    const ok = await onSave(course.id, lesson.id, { answers, actions: chosen, decision })
    setBusy(false)
    if (!ok) { showToast(t('Konnte nicht gespeichert werden. Bitte versuche es erneut.'), 'error'); return }
    try { localStorage.removeItem(key) } catch { /* ignore */ }
    showToast(saved ? t('Gespeichert') : t('Lektion abgeschlossen 🎉'))
    if (decision === 'yes' || decision === 'talk') { onClose(); navigate('/?tab=community'); return }
    if (onNext) onNext()
    else onClose()
  }

  function renderStep() {
    switch (steps[step].key) {
      case 'start': return (
        <>
          <div>
            <p style={{ ...label, color: 'var(--color-accent)' }}>{course.emoji} {t(course.title)} · {t('Lektion {n}', { n: index + 1 })}</p>
            <h1 style={{ fontFamily: font, fontSize: 28, fontWeight: 700, lineHeight: 1.2, color: 'var(--color-text)', margin: '0 0 6px' }}>{t(lesson.title)}</h1>
            {lesson.teaser && <p style={{ fontFamily: font, fontSize: 14, color: 'var(--color-text-muted)', margin: 0 }}>{t(lesson.teaser)}</p>}
            {course.userMade && course.authorName && <p style={{ fontFamily: font, fontSize: 12.5, color: 'var(--color-text-muted)', margin: '6px 0 0' }}>{t('Erstellt von {name}', { name: course.authorName })}</p>}
          </div>
          {lesson.hook && <p style={{ ...body, fontSize: 17, lineHeight: 1.7, whiteSpace: 'pre-wrap' }}><LRef text={t(lesson.hook)} /></p>}
          {lesson.goal && <div style={{ ...card, display: 'flex', gap: 12 }}>
            <Target size={20} style={{ color: 'var(--color-accent)', flexShrink: 0, marginTop: 2 }} />
            <div>
              <p style={label}>{t('Darum geht’s')}</p>
              <p style={body}><LRef text={t(lesson.goal)} /></p>
            </div>
          </div>}
          <div>
            <p style={label}>{t('So lernst du')}</p>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
              {[[Brain, 'Kopf', 'Verstehen'], [Heart, 'Herz', 'Fühlen'], [Hand, 'Hand', 'Tun']].map(([Icon, a, b]) => (
                <div key={a} style={{ ...card, padding: 12, textAlign: 'center' }}>
                  <Icon size={20} style={{ color: 'var(--color-accent)' }} />
                  <p style={{ fontFamily: font, fontSize: 14, fontWeight: 700, color: 'var(--color-text)', margin: '6px 0 0' }}>{t(a)}</p>
                  <p style={{ fontFamily: font, fontSize: 12, color: 'var(--color-text-muted)', margin: 0 }}>{t(b)}</p>
                </div>
              ))}
            </div>
          </div>
        </>
      )
      case 'read': return (
        <>
          <StepTitle icon={BookOpen} title={t('Lies den Text')} sub={t('Langsam lesen. Was fällt dir auf?')} />
          {lesson.read.map(r => <PassageText key={formatReferenceLabel(r)} refData={r} />)}
          {lesson.context?.length > 0 && (
            <div>
              <p style={label}>{t('Gut zu wissen')}</p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {lesson.context.map((c, i) => (
                  <div key={i} style={{ ...card, display: 'flex', gap: 12 }}>
                    <Lightbulb size={18} style={{ color: 'var(--color-accent)', flexShrink: 0, marginTop: 3 }} />
                    <p style={{ ...body, fontSize: 15 }}><LRef text={t(c)} /></p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )
      case 'head': return (
        <>
          <StepTitle icon={Brain} title={t('Kopf: Verstehen')} sub={t('Überleg erst selbst, dann deck die Antwort auf.')} />
          {lesson.head.map((h, i) => (
            <RevealQuestion
              key={i} n={i + 1} item={h}
              open={revealed.includes(i)} onOpen={() => setRevealed(r => [...r, i])}
              thought={answers[`k${i}`] || ''}
              onThought={val => setAnswers(a => ({ ...a, [`k${i}`]: val }))}
            />
          ))}
          {quizzes.map((qz, qi) => <Quiz key={qi} quiz={qz} pick={quizPick[qi] ?? null} onPick={p => setQuizPick(cur => ({ ...cur, [qi]: p }))} />)}
        </>
      )
      case 'aha': return (
        <>
          <StepTitle icon={Sparkles} title={t('Der Aha-Moment')} sub={t('Das Wichtigste in einem Satz')} />
          <div style={{ borderRadius: 20, padding: '22px 20px', backgroundColor: 'var(--color-accent-light)', border: '1.5px solid var(--color-accent)' }}>
            <p style={{ fontFamily: font, fontSize: 19, fontWeight: 700, lineHeight: 1.5, color: 'var(--color-text)', margin: 0 }}><LRef text={t(lesson.aha)} /></p>
          </div>
          {lesson.memory && (
            <div>
              <p style={label}>{t('Merkvers für diese Woche')}</p>
              <PassageText refData={lesson.memory} />
            </div>
          )}
          {lesson.more?.length > 0 && (
            <div>
              <p style={label}>{t('Zum Weiterlesen')}</p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {lesson.more.map(r => {
                  const ref = formatReferenceLabel(r)
                  return <BibleReferenceChip key={ref} variant="chip" openAsSheet attachment={{ ...r, referenceLabel: ref }} />
                })}
              </div>
            </div>
          )}
        </>
      )
      case 'heart': return (
        <>
          <StepTitle icon={Heart} title={t('Herz: Fühlen')} sub={t('Ehrlich vor Gott. Deine Antworten sieht nur du.')} />
          {lesson.heart.map((q, i) => (
            <div key={i}>
              <p style={{ ...body, fontWeight: 700, marginBottom: 8 }}><LRef text={t(q)} /></p>
              <textarea
                value={answers[`h${i}`] || ''}
                onChange={e => setAnswers(a => ({ ...a, [`h${i}`]: e.target.value }))}
                maxLength={2000}
                rows={4}
                placeholder={t('Deine Gedanken (nur für dich sichtbar)')}
                style={input}
              />
            </div>
          ))}
        </>
      )
      case 'hand': return (
        <>
          <StepTitle icon={Hand} title={t('Hand: Tun')} sub={t('Wähle einen oder mehrere konkrete Schritte für diese Woche.')} />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {lesson.hand.map(h => {
              const on = picked.includes(h)
              return (
                <button
                  key={h}
                  onClick={() => setPicked(p => on ? p.filter(x => x !== h) : [...p, h])}
                  aria-pressed={on}
                  style={{
                    display: 'flex', alignItems: 'flex-start', gap: 10, textAlign: 'left', padding: '13px 14px', borderRadius: 14, cursor: 'pointer',
                    border: `1.5px solid ${on ? 'var(--color-accent)' : 'var(--color-bg-secondary)'}`,
                    backgroundColor: on ? 'var(--color-accent-light)' : 'var(--color-bg-secondary)',
                    color: 'var(--color-text)', fontFamily: font, fontSize: 15, lineHeight: 1.45,
                  }}
                >
                  <span style={{ width: 20, height: 20, borderRadius: 6, flexShrink: 0, marginTop: 1, border: `2px solid ${on ? 'var(--color-accent)' : 'var(--color-text-muted)'}`, backgroundColor: on ? 'var(--color-accent)' : 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    {on && <Check size={12} strokeWidth={3} style={{ color: '#000' }} />}
                  </span>
                  {t(h)}
                </button>
              )
            })}
          </div>
          <div>
            <p style={label}>{t('Oder dein eigener Schritt')}</p>
            <textarea value={custom} onChange={e => setCustom(e.target.value)} maxLength={500} rows={2} placeholder={t('Was willst du diese Woche konkret tun?')} style={input} />
          </div>
          <p style={{ fontFamily: font, fontSize: 12.5, color: 'var(--color-text-muted)', margin: 0, lineHeight: 1.5 }}>
            {t('Deine Schritte erscheinen im Lernbereich unter „Deine Schritte“ – dort kannst du sie abhaken, Notizen machen und Bibelstellen direkt öffnen.')}
          </p>
        </>
      )
      default: return (
        <>
          {lesson.prayer ? <>
            <StepTitle icon={HandHeart} title={t('Gebet')} sub={t('Du kannst es so beten oder mit eigenen Worten.')} />
            <div style={card}>
              <p style={{ ...body, fontStyle: 'italic', fontSize: 16.5, lineHeight: 1.7, whiteSpace: 'pre-wrap' }}>{t(lesson.prayer)}</p>
            </div>
          </> : <StepTitle icon={Check} title={t('Geschafft!')} sub={t('Schließ die Lektion ab, um deinen Fortschritt zu speichern.')} />}
          {chosen.length > 0 && (
            <div style={{ ...card, display: 'flex', gap: 12 }}>
              <Hand size={18} style={{ color: 'var(--color-accent)', flexShrink: 0, marginTop: 3 }} />
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <p style={label}>{chosen.length > 1 ? t('Deine Schritte diese Woche') : t('Dein Schritt diese Woche')}</p>
                {chosen.map(a => <p key={a} style={body}>{lesson.hand.includes(a) ? t(a) : a}</p>)}
              </div>
            </div>
          )}
          {lesson.decision && (
            <div>
              <p style={label}>{t('Möchtest du Jesus folgen?')}</p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {DECISIONS.map(d => {
                  const on = decision === d.key
                  return (
                    <button
                      key={d.key}
                      onClick={() => setDecision(d.key)}
                      aria-pressed={on}
                      style={{
                        display: 'flex', alignItems: 'center', gap: 10, textAlign: 'left', padding: '13px 14px', borderRadius: 14, cursor: 'pointer',
                        border: `1.5px solid ${on ? 'var(--color-accent)' : 'var(--color-bg-secondary)'}`,
                        backgroundColor: on ? 'var(--color-accent-light)' : 'var(--color-bg)',
                        color: 'var(--color-text)', fontFamily: font, fontSize: 15, fontWeight: on ? 700 : 500,
                      }}
                    >
                      {d.key === 'talk' ? <MessageCircle size={18} /> : on ? <Check size={18} /> : <span style={{ width: 18 }} />}
                      {t(d.text)}
                    </button>
                  )
                })}
              </div>
              <p style={{ fontFamily: font, fontSize: 12.5, color: 'var(--color-text-muted)', margin: '10px 0 0', lineHeight: 1.5 }}>
                {t('Du musst nichts entscheiden. Bei „Ja“ oder „reden“ zeigen wir dir als Nächstes Communities und Geschwister in deiner Nähe.')}
              </p>
            </div>
          )}
        </>
      )
    }
  }

  return (
    <RefCtx.Provider value={lessonRefCtx(lesson)}>
    <BodyPortal>
      <div style={{ position: 'fixed', inset: 0, zIndex, backgroundColor: 'var(--color-bg)', display: 'flex', flexDirection: 'column', maxWidth: 448, margin: '0 auto', paddingTop: 'env(safe-area-inset-top, 0px)' }}>
        {/* Kopf: Schließen, Schrittname, Fortschritt */}
        <div style={{ padding: '10px 16px 12px', borderBottom: '1px solid var(--color-bg-secondary)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <button onClick={onClose} aria-label={t('Schließen')} style={{ background: 'none', border: 'none', padding: 4, cursor: 'pointer' }}>
              <X size={22} style={{ color: 'var(--color-text-secondary)' }} />
            </button>
            <p style={{ ...label, margin: 0, flex: 1 }}>{t(steps[step].label)} · {step + 1}/{steps.length}</p>
            <span style={{ display: 'flex', alignItems: 'center', gap: 4, fontFamily: font, fontSize: 12, color: 'var(--color-text-muted)' }}>
              <Clock size={13} /> {t('{n} Min.', { n: lesson.minutes })}
            </span>
          </div>
          <div style={{ display: 'flex', gap: 4, marginTop: 10 }}>
            {steps.map((s, i) => (
              <button
                key={s.key}
                onClick={() => setStep(i)}
                aria-label={t(s.label)}
                style={{ flex: 1, height: 5, borderRadius: 3, border: 'none', padding: 0, cursor: 'pointer', backgroundColor: i <= step ? 'var(--color-accent)' : 'var(--color-bg-secondary)', transition: 'background-color 0.3s' }}
              />
            ))}
          </div>
        </div>

        <div ref={scrollRef} style={{ flex: 1, overflowY: 'auto', padding: '22px 16px 28px', display: 'flex', flexDirection: 'column', gap: 20 }}>
          {renderStep()}
        </div>

        {/* Fuß: Zurück / Weiter */}
        <div style={{ display: 'flex', gap: 10, padding: '12px 16px calc(12px + env(safe-area-inset-bottom, 0px))', borderTop: '1px solid var(--color-bg-secondary)', backgroundColor: 'var(--color-bg)' }}>
          {step > 0 && (
            <button onClick={() => setStep(s => s - 1)} style={{ padding: '14px 18px', borderRadius: 14, border: '1px solid var(--color-bg-secondary)', background: 'none', cursor: 'pointer', fontFamily: font, fontSize: 15, fontWeight: 600, color: 'var(--color-text)' }}>
              {t('Zurück')}
            </button>
          )}
          <button
            onClick={last ? finish : () => setStep(s => s + 1)}
            disabled={busy}
            style={{ flex: 1, padding: '14px 0', border: 'none', borderRadius: 14, cursor: 'pointer', backgroundColor: 'var(--color-accent)', color: '#000', fontFamily: font, fontSize: 15, fontWeight: 700, opacity: busy ? 0.6 : 1 }}
          >
            {!last ? t('Weiter') : preview ? t('Vorschau schließen') : saved ? t('Speichern') : onNext ? t('Abschließen und weiter') : t('Abschließen')}
          </button>
        </div>
      </div>
    </BodyPortal>
    </RefCtx.Provider>
  )
}
