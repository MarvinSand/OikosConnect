import { useState, useEffect, useRef, useMemo } from 'react'
import { X, Clock, Lightbulb, Check, Hand, HandHeart, BookOpen, Sparkles } from 'lucide-react'
import BodyPortal from '../common/BodyPortal'
import BibleReferenceChip from '../bible/BibleReferenceChip'
import PassageText from './PassageText'
import { actionsOf } from '../../hooks/useLearnProgress'
import { formatReferenceLabel } from '../../lib/bibleLink'
import { splitPages, blockStepOptions } from '../../lib/learn/blocks'
import { font, label, body, card, input, StepTitle, RefCtx, LRef, RevealQuestion, Quiz } from './lessonParts'
import { useToast } from '../../context/ToastContext'
import { useT } from '../../i18n'

const draftKey = (c, l) => `oikos-learn-draft:${c}/${l}`
function readDraft(key) {
  try { return JSON.parse(localStorage.getItem(key) || 'null') } catch { return null }
}

// Kontext für buchlose Stellen („V. 3“): nur wenn alle Bibelstellen aus einem Buch stammen
function refCtx(blocks) {
  const refs = blocks.filter(b => b.type === 'passage' && b.ref).map(b => b.ref)
  const books = [...new Set(refs.map(r => r.book))]
  if (books.length !== 1) return {}
  const chapters = [...new Set(refs.map(r => r.chapter))]
  return { defaultBook: books[0], defaultChapter: chapters.length === 1 ? chapters[0] : undefined }
}

function Check2({ on }) {
  return (
    <span style={{ width: 20, height: 20, borderRadius: 6, flexShrink: 0, marginTop: 1, border: `2px solid ${on ? 'var(--color-accent)' : 'var(--color-text-muted)'}`, backgroundColor: on ? 'var(--color-accent)' : 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      {on && <Check size={12} strokeWidth={3} style={{ color: '#000' }} />}
    </span>
  )
}

// Spielt eine frei gebaute Lektion ab: Seiten in der Reihenfolge des Erstellers,
// Bausteine wie angelegt. Speichert im gleichen Format wie offizielle Lektionen
// (answers mit Schlüsseln `b:<blockId>`, actions = gewählte Schritte).
export default function BlockLessonPlayer({ course, index, saved, onSave, onClose, onNext, preview = false, zIndex = 70 }) {
  const { t } = useT()
  const { showToast } = useToast()
  const lesson = course.lessons[index]
  const key = draftKey(course.id, lesson.id)
  const pages = useMemo(() => splitPages(lesson.blocks || []), [lesson])
  const stepOptions = useMemo(() => blockStepOptions(lesson), [lesson])
  const hasSteps = (lesson.blocks || []).some(b => b.type === 'steps')
  const [draft] = useState(() => (preview ? null : readDraft(key)))
  const [page, setPage] = useState(() => Math.min(draft?.page ?? 0, pages.length - 1))
  const [answers, setAnswers] = useState(draft?.answers ?? saved?.answers ?? {})
  const [revealed, setRevealed] = useState(draft?.revealed ?? (saved ? (lesson.blocks || []).filter(b => b.type === 'reveal').map(b => b.id) : []))
  const [quizPick, setQuizPick] = useState(draft?.quizPick ?? {})
  const prevActions = actionsOf(saved).map(a => a.text)
  const [picked, setPicked] = useState(() => draft?.picked ?? prevActions.filter(x => stepOptions.includes(x)))
  const [custom, setCustom] = useState(() => draft?.custom ?? (prevActions.find(x => x && !stepOptions.includes(x)) || ''))
  const [busy, setBusy] = useState(false)
  const scrollRef = useRef(null)
  const chosen = [...stepOptions.filter(o => picked.includes(o)), ...(custom.trim() ? [custom.trim()] : [])]

  useEffect(() => {
    if (preview) return
    try { localStorage.setItem(key, JSON.stringify({ page, answers, revealed, quizPick, picked, custom })) } catch { /* ignore */ }
  }, [key, page, answers, revealed, quizPick, picked, custom, preview])
  useEffect(() => { scrollRef.current?.scrollTo({ top: 0 }) }, [page])

  const last = page === pages.length - 1
  const setAnswer = (id, val) => setAnswers(a => ({ ...a, [`b:${id}`]: val }))

  async function finish() {
    if (preview) { onClose(); return }
    setBusy(true)
    const ok = await onSave(course.id, lesson.id, { answers, actions: chosen, decision: null })
    setBusy(false)
    if (!ok) { showToast(t('Konnte nicht gespeichert werden. Bitte versuche es erneut.'), 'error'); return }
    try { localStorage.removeItem(key) } catch { /* ignore */ }
    showToast(saved ? t('Gespeichert') : t('Lektion abgeschlossen 🎉'))
    if (onNext) onNext()
    else onClose()
  }

  function renderBlock(b) {
    switch (b.type) {
      case 'heading':
        return <h2 key={b.id} style={{ fontFamily: font, fontSize: 21, fontWeight: 700, color: 'var(--color-text)', margin: '4px 0 -6px' }}>{b.text}</h2>
      case 'text':
        return <p key={b.id} style={{ ...body, fontSize: 16.5, lineHeight: 1.7, whiteSpace: 'pre-wrap' }}><LRef text={b.text} /></p>
      case 'passage':
        return <PassageText key={b.id} refData={b.ref} />
      case 'info':
        return (
          <div key={b.id} style={{ ...card, display: 'flex', gap: 12 }}>
            <Lightbulb size={18} style={{ color: 'var(--color-accent)', flexShrink: 0, marginTop: 3 }} />
            <div style={{ minWidth: 0 }}>
              {b.title && <p style={label}>{b.title}</p>}
              {b.text && <p style={{ ...body, fontSize: 15, whiteSpace: 'pre-wrap' }}><LRef text={b.text} /></p>}
            </div>
          </div>
        )
      case 'highlight':
        return (
          <div key={b.id} style={{ borderRadius: 20, padding: '22px 20px', backgroundColor: 'var(--color-accent-light)', border: '1.5px solid var(--color-accent)', display: 'flex', gap: 12 }}>
            <Sparkles size={20} style={{ color: 'var(--color-accent)', flexShrink: 0, marginTop: 3 }} />
            <p style={{ fontFamily: font, fontSize: 19, fontWeight: 700, lineHeight: 1.5, color: 'var(--color-text)', margin: 0, whiteSpace: 'pre-wrap' }}><LRef text={b.text} /></p>
          </div>
        )
      case 'reveal':
        return (
          <RevealQuestion
            key={b.id} item={b}
            open={revealed.includes(b.id)} onOpen={() => setRevealed(r => [...r, b.id])}
            thought={answers[`b:${b.id}`] || ''} onThought={val => setAnswer(b.id, val)}
          />
        )
      case 'quiz':
        return <Quiz key={b.id} quiz={b} pick={quizPick[b.id] ?? null} onPick={p => setQuizPick(cur => ({ ...cur, [b.id]: p }))} />
      case 'question':
        return (
          <div key={b.id}>
            <p style={{ ...body, fontWeight: 700, marginBottom: 8 }}><LRef text={b.q} /></p>
            <textarea
              value={answers[`b:${b.id}`] || ''}
              onChange={e => setAnswer(b.id, e.target.value)}
              maxLength={2000} rows={4}
              placeholder={t('Deine Gedanken (nur für dich sichtbar)')}
              style={input}
            />
          </div>
        )
      case 'memory':
        return (
          <div key={b.id}>
            <p style={label}>{t('Merkvers für diese Woche')}</p>
            <PassageText refData={b.ref} />
          </div>
        )
      case 'links':
        return (
          <div key={b.id}>
            <p style={label}>{t('Zum Weiterlesen')}</p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {b.refs.map(r => {
                const lbl = formatReferenceLabel(r)
                return <BibleReferenceChip key={lbl} variant="chip" openAsSheet attachment={{ ...r, referenceLabel: lbl }} />
              })}
            </div>
          </div>
        )
      case 'steps':
        return (
          <div key={b.id} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <p style={{ ...label, display: 'flex', alignItems: 'center', gap: 5, margin: 0 }}><Hand size={12} /> {t('Wähle deine Schritte für diese Woche')}</p>
            {b.options.map(o => {
              const on = picked.includes(o)
              return (
                <button
                  key={o}
                  onClick={() => setPicked(p => on ? p.filter(x => x !== o) : [...p, o])}
                  aria-pressed={on}
                  style={{
                    display: 'flex', alignItems: 'flex-start', gap: 10, textAlign: 'left', padding: '13px 14px', borderRadius: 14, cursor: 'pointer',
                    border: `1.5px solid ${on ? 'var(--color-accent)' : 'var(--color-bg-secondary)'}`,
                    backgroundColor: on ? 'var(--color-accent-light)' : 'var(--color-bg-secondary)',
                    color: 'var(--color-text)', fontFamily: font, fontSize: 15, lineHeight: 1.45,
                  }}
                >
                  <Check2 on={on} />
                  {o}
                </button>
              )
            })}
            {b.custom && (
              <textarea value={custom} onChange={e => setCustom(e.target.value)} maxLength={500} rows={2} placeholder={t('Oder dein eigener Schritt …')} style={input} />
            )}
          </div>
        )
      case 'prayer':
        return (
          <div key={b.id} style={{ ...card, display: 'flex', gap: 12 }}>
            <HandHeart size={18} style={{ color: 'var(--color-accent)', flexShrink: 0, marginTop: 4 }} />
            <div>
              <p style={label}>{t('Gebet')}</p>
              <p style={{ ...body, fontStyle: 'italic', fontSize: 16.5, lineHeight: 1.7, whiteSpace: 'pre-wrap' }}>{b.text}</p>
            </div>
          </div>
        )
      default: return null
    }
  }

  const cur = pages[page]

  return (
    <RefCtx.Provider value={refCtx(lesson.blocks || [])}>
    <BodyPortal>
      <div style={{ position: 'fixed', inset: 0, zIndex, backgroundColor: 'var(--color-bg)', display: 'flex', flexDirection: 'column', maxWidth: 448, margin: '0 auto', paddingTop: 'env(safe-area-inset-top, 0px)' }}>
        <div style={{ padding: '10px 16px 12px', borderBottom: '1px solid var(--color-bg-secondary)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <button onClick={onClose} aria-label={t('Schließen')} style={{ background: 'none', border: 'none', padding: 4, cursor: 'pointer' }}>
              <X size={22} style={{ color: 'var(--color-text-secondary)' }} />
            </button>
            <p style={{ ...label, margin: 0, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {(cur.title || (page === 0 ? t('Einstieg') : t('Seite {n}', { n: page + 1 })))} · {page + 1}/{pages.length}
            </p>
            <span style={{ display: 'flex', alignItems: 'center', gap: 4, fontFamily: font, fontSize: 12, color: 'var(--color-text-muted)' }}>
              <Clock size={13} /> {t('{n} Min.', { n: lesson.minutes })}
            </span>
          </div>
          {pages.length > 1 && (
            <div style={{ display: 'flex', gap: 4, marginTop: 10 }}>
              {pages.map((p, i) => (
                <button key={i} onClick={() => setPage(i)} aria-label={p.title || t('Seite {n}', { n: i + 1 })}
                  style={{ flex: 1, height: 5, borderRadius: 3, border: 'none', padding: 0, cursor: 'pointer', backgroundColor: i <= page ? 'var(--color-accent)' : 'var(--color-bg-secondary)', transition: 'background-color 0.3s' }} />
              ))}
            </div>
          )}
        </div>

        <div ref={scrollRef} style={{ flex: 1, overflowY: 'auto', padding: '22px 16px 28px', display: 'flex', flexDirection: 'column', gap: 20 }}>
          {page === 0 ? (
            <div>
              <p style={{ ...label, color: 'var(--color-accent)' }}>{course.emoji} {course.title} · {t('Lektion {n}', { n: index + 1 })}</p>
              <h1 style={{ fontFamily: font, fontSize: 28, fontWeight: 700, lineHeight: 1.2, color: 'var(--color-text)', margin: '0 0 6px' }}>{lesson.title}</h1>
              {lesson.teaser && <p style={{ fontFamily: font, fontSize: 14, color: 'var(--color-text-muted)', margin: 0 }}>{lesson.teaser}</p>}
              {course.authorName && <p style={{ fontFamily: font, fontSize: 12.5, color: 'var(--color-text-muted)', margin: '6px 0 0' }}>{t('Erstellt von {name}', { name: course.authorName })}</p>}
              {cur.title && <h2 style={{ fontFamily: font, fontSize: 21, fontWeight: 700, color: 'var(--color-text)', margin: '20px 0 0' }}>{cur.title}</h2>}
            </div>
          ) : cur.title ? (
            <StepTitle icon={BookOpen} title={cur.title} />
          ) : null}

          {cur.blocks.map(renderBlock)}

          {last && (
            <>
              {!cur.blocks.length && pages.length === 1 && (
                <p style={{ ...body, color: 'var(--color-text-muted)' }}>{t('Diese Lektion hat noch keinen Inhalt.')}</p>
              )}
              {hasSteps && chosen.length > 0 && (
                <div style={{ ...card, display: 'flex', gap: 12 }}>
                  <Hand size={18} style={{ color: 'var(--color-accent)', flexShrink: 0, marginTop: 3 }} />
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <p style={label}>{chosen.length > 1 ? t('Deine Schritte diese Woche') : t('Dein Schritt diese Woche')}</p>
                    {chosen.map(a => <p key={a} style={body}>{a}</p>)}
                    <p style={{ fontFamily: font, fontSize: 12.5, color: 'var(--color-text-muted)', margin: 0, lineHeight: 1.5 }}>
                      {t('Deine Schritte erscheinen im Lernbereich unter „Deine Schritte“ – dort kannst du sie abhaken, Notizen machen und Bibelstellen direkt öffnen.')}
                    </p>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        <div style={{ display: 'flex', gap: 10, padding: '12px 16px calc(12px + env(safe-area-inset-bottom, 0px))', borderTop: '1px solid var(--color-bg-secondary)', backgroundColor: 'var(--color-bg)' }}>
          {page > 0 && (
            <button onClick={() => setPage(s => s - 1)} style={{ padding: '14px 18px', borderRadius: 14, border: '1px solid var(--color-bg-secondary)', background: 'none', cursor: 'pointer', fontFamily: font, fontSize: 15, fontWeight: 600, color: 'var(--color-text)' }}>
              {t('Zurück')}
            </button>
          )}
          <button
            onClick={last ? finish : () => setPage(s => s + 1)}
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
