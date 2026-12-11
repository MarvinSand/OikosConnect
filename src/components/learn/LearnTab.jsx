import { useState, useEffect, lazy, Suspense } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Check, ChevronRight, Lock, Play, Trophy, NotebookPen } from 'lucide-react'
import { COURSES, findCourse, progressKey, nextLesson } from '../../lib/learn/courses'
import { useLearnProgress } from '../../hooks/useLearnProgress'
import { useToast } from '../../context/ToastContext'
import { useT } from '../../i18n'

import StepsList from './StepsList'
import MentoringSection from './mentoring/MentoringSection'

const LessonPlayer = lazy(() => import('./LessonPlayer'))
const CourseSummary = lazy(() => import('./mentoring/CourseSummary'))

const font = 'Lora, serif'
const label = { fontFamily: font, fontSize: 11, fontWeight: 700, letterSpacing: '0.5px', textTransform: 'uppercase', color: 'var(--color-text-muted)', margin: 0 }
const h2 = { fontFamily: font, fontSize: 24, fontWeight: 700, color: 'var(--color-text)', margin: '0 0 6px' }
const muted = { fontFamily: font, fontSize: 14, color: 'var(--color-text-secondary)', lineHeight: 1.5, margin: 0 }

const START_OPTIONS = [
  { course: 'fragen', text: 'Ich habe Fragen an den Glauben', sub: 'Gibt es Gott? Warum Leid?' },
  { course: 'jesus', text: 'Ich will Jesus kennenlernen', sub: 'Wer ist er – und was hat er mit mir zu tun?' },
  { course: 'nachfolge', text: 'Ich bin Christ und will wachsen', sub: 'Jüngerschaft, Mission, Gemeinde' },
]

const doneIn = (course, progress) => course.lessons.filter(l => progress[progressKey(course.id, l.id)]).length

function ProgressBar({ value }) {
  return (
    <div style={{ height: 6, borderRadius: 3, backgroundColor: 'var(--color-bg)', overflow: 'hidden' }}>
      <div style={{ height: '100%', width: `${value * 100}%`, backgroundColor: 'var(--color-accent)', transition: 'width 0.4s' }} />
    </div>
  )
}

function ContinueCard({ next, onOpen }) {
  const { t } = useT()
  const lesson = next.course.lessons[next.idx]
  return (
    <button
      onClick={() => onOpen(next.course.id, next.idx)}
      style={{ display: 'flex', alignItems: 'center', gap: 14, width: '100%', textAlign: 'left', padding: 16, borderRadius: 20, cursor: 'pointer', border: '1.5px solid var(--color-accent)', backgroundColor: 'var(--color-accent-light)' }}
    >
      <span style={{ width: 48, height: 48, borderRadius: 24, flexShrink: 0, backgroundColor: 'var(--color-accent)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <Play size={22} fill="#000" style={{ color: '#000', marginLeft: 3 }} />
      </span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ ...label, display: 'block', color: 'var(--color-accent-dark, var(--color-accent))' }}>{t('Weiterlernen')}</span>
        <span style={{ display: 'block', fontFamily: font, fontSize: 17, fontWeight: 700, color: 'var(--color-text)', marginTop: 2 }}>{t(lesson.title)}</span>
        <span style={{ display: 'block', fontFamily: font, fontSize: 13, color: 'var(--color-text-secondary)', marginTop: 2 }}>
          {next.course.emoji} {t(next.course.title)} · {t('Lektion {n} von {m}', { n: next.idx + 1, m: next.course.lessons.length })} · {t('{n} Min.', { n: lesson.minutes })}
        </span>
      </span>
    </button>
  )
}

function Journey({ progress, onOpen }) {
  const { t } = useT()
  return (
    <div>
      <p style={{ ...label, marginBottom: 12 }}>{t('Deine Lernreise')}</p>
      <div style={{ display: 'flex', flexDirection: 'column' }}>
        {COURSES.map((c, i) => {
          const done = doneIn(c, progress)
          const complete = done === c.lessons.length
          const isLast = i === COURSES.length - 1
          return (
            <div key={c.id} style={{ display: 'flex', gap: 12 }}>
              {/* Stufen-Linie */}
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: 30, flexShrink: 0 }}>
                <span style={{
                  width: 30, height: 30, borderRadius: 15, display: 'flex', alignItems: 'center', justifyContent: 'center', marginTop: 16,
                  backgroundColor: complete ? 'var(--color-accent)' : 'var(--color-bg-secondary)', color: complete ? '#000' : 'var(--color-text-secondary)',
                  border: `2px solid ${done > 0 ? 'var(--color-accent)' : 'var(--color-bg-secondary)'}`, fontFamily: font, fontSize: 13, fontWeight: 700,
                }}>
                  {complete ? <Check size={15} strokeWidth={3} /> : i + 1}
                </span>
                {!isLast && <span style={{ flex: 1, width: 2, backgroundColor: 'var(--color-bg-secondary)', marginTop: 4 }} />}
              </div>
              <button
                onClick={() => onOpen(c.id)}
                style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left', padding: 14, marginBottom: isLast ? 0 : 10, borderRadius: 18, cursor: 'pointer', border: '1px solid var(--color-bg-secondary)', backgroundColor: 'var(--color-bg-secondary)' }}
              >
                <span style={{ fontSize: 28, lineHeight: 1 }}>{c.emoji}</span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ ...label, display: 'block', fontSize: 10 }}>{t(c.audience)}</span>
                  <span style={{ display: 'block', fontFamily: font, fontSize: 16.5, fontWeight: 700, color: 'var(--color-text)', margin: '2px 0 8px' }}>{t(c.title)}</span>
                  <ProgressBar value={done / c.lessons.length} />
                  <span style={{ display: 'block', fontFamily: font, fontSize: 12, color: 'var(--color-text-muted)', marginTop: 5 }}>{t('{n} von {m} Lektionen', { n: done, m: c.lessons.length })}</span>
                </span>
                <ChevronRight size={18} style={{ color: 'var(--color-text-tertiary)', flexShrink: 0 }} />
              </button>
            </div>
          )
        })}
      </div>
    </div>
  )
}

function CourseView({ course, progress, onBack, onOpenLesson, onSummary }) {
  const { t } = useT()
  const done = doneIn(course, progress)
  const nextIdx = course.lessons.findIndex(l => !progress[progressKey(course.id, l.id)])
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <button onClick={onBack} style={{ alignSelf: 'flex-start', background: 'none', border: 'none', padding: 0, cursor: 'pointer', fontFamily: font, fontSize: 13, color: 'var(--color-accent)', fontWeight: 600 }}>
        ← {t('Lernbereich')}
      </button>
      <div>
        <p style={{ ...label, marginBottom: 6 }}>{t(course.audience)}</p>
        <h2 style={h2}>{course.emoji} {t(course.title)}</h2>
        <p style={muted}>{t(course.subtitle)}</p>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {course.goals.map(g => (
          <span key={g} style={{ display: 'flex', alignItems: 'center', gap: 5, padding: '6px 10px', borderRadius: 20, backgroundColor: 'var(--color-bg-secondary)', fontFamily: font, fontSize: 12.5, color: 'var(--color-text-secondary)' }}>
            <Check size={12} strokeWidth={3} style={{ color: 'var(--color-accent)' }} /> {t(g)}
          </span>
        ))}
      </div>
      <div>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
          <p style={label}>{t('Dein Fortschritt')}</p>
          <p style={label}>{done} / {course.lessons.length}</p>
        </div>
        <div style={{ height: 8, borderRadius: 4, backgroundColor: 'var(--color-bg-secondary)', overflow: 'hidden' }}>
          <div style={{ height: '100%', width: `${(done / course.lessons.length) * 100}%`, backgroundColor: 'var(--color-accent)', transition: 'width 0.4s' }} />
        </div>
      </div>
      {done > 0 && (
        <button
          onClick={onSummary}
          style={{ display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left', padding: 14, borderRadius: 16, cursor: 'pointer', border: `1.5px solid ${done === course.lessons.length ? 'var(--color-accent)' : 'var(--color-bg-secondary)'}`, backgroundColor: done === course.lessons.length ? 'var(--color-accent-light)' : 'var(--color-bg)' }}
        >
          <NotebookPen size={20} style={{ color: 'var(--color-accent)', flexShrink: 0 }} />
          <span style={{ flex: 1 }}>
            <span style={{ display: 'block', fontFamily: font, fontSize: 15, fontWeight: 700, color: 'var(--color-text)' }}>{t('Deine Notizen')}</span>
            <span style={{ display: 'block', fontFamily: font, fontSize: 12.5, color: 'var(--color-text-secondary)', marginTop: 2 }}>{t('Übersicht – und mit einem Mentor teilen')}</span>
          </span>
          <ChevronRight size={18} style={{ color: 'var(--color-text-tertiary)' }} />
        </button>
      )}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {course.lessons.map((l, i) => {
          const isDone = !!progress[progressKey(course.id, l.id)]
          const isNext = i === nextIdx
          return (
            <button
              key={l.id}
              onClick={() => onOpenLesson(course.id, i)}
              style={{
                display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left', padding: 14, borderRadius: 16, cursor: 'pointer',
                border: `1.5px solid ${isNext ? 'var(--color-accent)' : 'var(--color-bg-secondary)'}`, backgroundColor: 'var(--color-bg-secondary)',
              }}
            >
              <span style={{
                width: 32, height: 32, borderRadius: 16, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
                backgroundColor: isDone ? 'var(--color-accent)' : 'var(--color-bg)', color: isDone ? '#000' : 'var(--color-text-secondary)', fontFamily: font, fontSize: 14, fontWeight: 700,
              }}>
                {isDone ? <Check size={17} strokeWidth={3} /> : i + 1}
              </span>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: 'block', fontFamily: font, fontSize: 15.5, fontWeight: 700, color: 'var(--color-text)' }}>{t(l.title)}</span>
                <span style={{ display: 'block', fontFamily: font, fontSize: 13, color: 'var(--color-text-secondary)', marginTop: 2 }}>{t(l.teaser)} · {t('{n} Min.', { n: l.minutes })}</span>
              </span>
              <ChevronRight size={18} style={{ color: 'var(--color-text-tertiary)', flexShrink: 0 }} />
            </button>
          )
        })}
      </div>
    </div>
  )
}

// Dritter Home-Tab „Lernbereich“: Bibelstudien im Kopf/Herz/Hand-Format für jede
// Phase – vom Suchenden bis zur Jüngerschaft, Mission und Gemeinde.
export default function LearnTab() {
  const { t } = useT()
  const { showToast } = useToast()
  const { progress, loading, saveLesson, updateAction } = useLearnProgress()
  const [courseId, setCourseId] = useState(null)
  const [open, setOpen] = useState(null) // { courseId, idx }
  const [summary, setSummary] = useState(null) // courseId
  const [params, setParams] = useSearchParams()
  const focus = params.get('mentoring')

  useEffect(() => { if (focus) setCourseId(null) }, [focus])
  function clearFocus() {
    const next = new URLSearchParams(params)
    next.delete('mentoring')
    setParams(next, { replace: true })
  }

  // Letzte Lektion eines Kurses gespeichert → Notizen-Übersicht öffnen
  async function save(cId, lId, data) {
    const course = findCourse(cId)
    const wasComplete = course.lessons.every(l => progress[progressKey(cId, l.id)])
    const ok = await saveLesson(cId, lId, data)
    if (ok && !wasComplete && course.lessons.every(l => l.id === lId || progress[progressKey(cId, l.id)])) setSummary(cId)
    return ok
  }

  const openCourse = open && findCourse(open.courseId)
  const hasProgress = Object.keys(progress).some(k => findCourse(k.split('/')[0]))
  const next = nextLesson(progress)

  async function onStep(item, patch) {
    const ok = await updateAction(item.course.id, item.lesson.id, item.idx, patch)
    if (!ok) showToast(t('Konnte nicht gespeichert werden. Bitte versuche es erneut.'), 'error')
    else if (patch.done) showToast(t('Stark! Schritt erledigt ✓'))
  }

  const player = openCourse && (
    <Suspense fallback={null}>
      <LessonPlayer
        key={`${open.courseId}/${open.idx}`}
        course={openCourse}
        index={open.idx}
        saved={progress[progressKey(open.courseId, openCourse.lessons[open.idx].id)]}
        onSave={save}
        onClose={() => setOpen(null)}
        onNext={open.idx < openCourse.lessons.length - 1 ? () => setOpen({ courseId: open.courseId, idx: open.idx + 1 }) : null}
      />
    </Suspense>
  )
  const summarySheet = summary && (
    <Suspense fallback={null}>
      <CourseSummary course={findCourse(summary)} progress={progress} onClose={() => setSummary(null)} />
    </Suspense>
  )

  if (courseId) {
    return (
      <>
        <CourseView course={findCourse(courseId)} progress={progress} onBack={() => setCourseId(null)} onOpenLesson={(c, idx) => setOpen({ courseId: c, idx })} onSummary={() => setSummary(courseId)} />
        {player}
        {summarySheet}
      </>
    )
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      <div>
        <h2 style={h2}>{t('Lernbereich')}</h2>
        <p style={muted}>{t('Bibelstudien für jeden Schritt: verstehen, berühren lassen, umsetzen. In deinem Tempo.')}</p>
      </div>

      {loading && !hasProgress ? (
        <div style={{ height: 80, borderRadius: 20, backgroundColor: 'var(--color-warm-4)', animation: 'pulse 1.5s ease-in-out infinite' }} />
      ) : hasProgress && next ? (
        <ContinueCard next={next} onOpen={(c, idx) => setOpen({ courseId: c, idx })} />
      ) : hasProgress ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: 16, borderRadius: 20, backgroundColor: 'var(--color-accent-light)', border: '1.5px solid var(--color-accent)' }}>
          <Trophy size={26} style={{ color: 'var(--color-accent)', flexShrink: 0 }} />
          <p style={{ ...muted, color: 'var(--color-text)' }}>{t('Du hast alle Kurse abgeschlossen. Wiederholen lohnt sich – und weitergeben noch mehr!')}</p>
        </div>
      ) : (
        <div>
          <p style={{ ...label, marginBottom: 10 }}>{t('Wo stehst du gerade?')}</p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {START_OPTIONS.map(o => {
              const c = findCourse(o.course)
              return (
                <button
                  key={o.course}
                  onClick={() => setCourseId(o.course)}
                  style={{ display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left', padding: 14, borderRadius: 16, cursor: 'pointer', border: '1.5px solid var(--color-accent)', backgroundColor: 'var(--color-bg)' }}
                >
                  <span style={{ fontSize: 24 }}>{c.emoji}</span>
                  <span style={{ flex: 1 }}>
                    <span style={{ display: 'block', fontFamily: font, fontSize: 15.5, fontWeight: 700, color: 'var(--color-text)' }}>{t(o.text)}</span>
                    <span style={{ display: 'block', fontFamily: font, fontSize: 13, color: 'var(--color-text-secondary)', marginTop: 2 }}>{t(o.sub)}</span>
                  </span>
                  <ChevronRight size={18} style={{ color: 'var(--color-accent)' }} />
                </button>
              )
            })}
          </div>
        </div>
      )}

      <StepsList progress={progress} onUpdate={onStep} />
      <Journey progress={progress} onOpen={setCourseId} />
      <MentoringSection focus={focus} onFocusDone={clearFocus} />

      <p style={{ fontFamily: font, fontSize: 12.5, color: 'var(--color-text-muted)', lineHeight: 1.5, margin: 0, display: 'flex', gap: 6, alignItems: 'flex-start' }}>
        <Lock size={13} style={{ flexShrink: 0, marginTop: 2 }} />
        {t('Deine Antworten und Schritte sind privat und nur für dich sichtbar – außer du teilst sie mit einem Mentor.')}
      </p>
      {player}
      {summarySheet}
    </div>
  )
}
