import { useState, useEffect, lazy, Suspense } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Check, ChevronRight, Lock, Play, Trophy, NotebookPen, Pencil, Share2, Search, Plus, BadgeCheck, Compass, BookOpen } from 'lucide-react'
import { COURSES, findCourse, progressKey, nextLesson } from '../../lib/learn/courses'
import { useLearnProgress } from '../../hooks/useLearnProgress'
import { useToast } from '../../context/ToastContext'
import { useAuth } from '../../hooks/useAuth'
import { useUserCourses, useLearnCourseList, reloadUserCourse } from '../../hooks/useLearnCourses'
import { anyCourse, isUserCourseId } from '../../lib/learn/userCourses'
import SegmentedTabs from '../layout/SegmentedTabs'
import CourseCard, { VisibilityBadge } from './CourseCard'
import { useT } from '../../i18n'

import StepsList from './StepsList'
import MentoringSection from './mentoring/MentoringSection'

const LessonPlayer = lazy(() => import('./LessonPlayer'))
const CourseSummary = lazy(() => import('./mentoring/CourseSummary'))
const ShareCourseSheet = lazy(() => import('./ShareCourseSheet'))
const CourseBuilder = lazy(() => import('./builder/CourseBuilder'))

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

function CourseView({ course, progress, isAuthor, onBack, onOpenLesson, onSummary, onShare, onEdit, onStep }) {
  const { t } = useT()
  const back = (
    <button onClick={onBack} style={{ alignSelf: 'flex-start', background: 'none', border: 'none', padding: 0, cursor: 'pointer', fontFamily: font, fontSize: 13, color: 'var(--color-accent)', fontWeight: 600 }}>
      ← {t('Lernbereich')}
    </button>
  )
  if (!course || course.missing || !course.lessons) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
        {back}
        {course?.missing
          ? <p style={muted}>{t('Dieses Bibelstudium gibt es nicht mehr oder es ist nicht für dich freigegeben.')}</p>
          : <div style={{ height: 120, borderRadius: 20, backgroundColor: 'var(--color-warm-4)', animation: 'pulse 1.5s ease-in-out infinite' }} />}
      </div>
    )
  }
  const total = course.lessons.length
  const done = doneIn(course, progress)
  const nextIdx = course.lessons.findIndex(l => !progress[progressKey(course.id, l.id)])
  const iconBtn = { width: 38, height: 38, borderRadius: 19, display: 'flex', alignItems: 'center', justifyContent: 'center', border: 'none', cursor: 'pointer', backgroundColor: 'var(--color-bg-secondary)', color: 'var(--color-text)', flexShrink: 0 }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <div style={{ flex: 1 }}>{back}</div>
        {isAuthor && <button onClick={onEdit} aria-label={t('Bearbeiten')} style={iconBtn}><Pencil size={17} /></button>}
        {(!course.userMade || course.visibility !== 'private' || isAuthor) && (
          <button onClick={onShare} aria-label={t('Teilen')} style={iconBtn}><Share2 size={17} /></button>
        )}
      </div>
      <div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
          <VisibilityBadge course={course} />
          {course.audience && <p style={{ ...label, margin: 0 }}>{t(course.audience)}</p>}
        </div>
        <h2 style={h2}>{course.emoji} {t(course.title)}</h2>
        {course.subtitle && <p style={muted}>{t(course.subtitle)}</p>}
        {course.userMade && course.authorName && (
          <p style={{ ...muted, fontSize: 13, marginTop: 6, color: 'var(--color-text-muted)' }}>{t('Erstellt von {name}', { name: course.authorName })}</p>
        )}
      </div>
      {/* Challenges (Wochenschritte) aus diesem Kurs: offen + erledigt */}
      <StepsList progress={progress} onUpdate={onStep} course={course} />
      {course.goals?.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {course.goals.map(g => (
            <span key={g} style={{ display: 'flex', alignItems: 'center', gap: 5, padding: '6px 10px', borderRadius: 20, backgroundColor: 'var(--color-bg-secondary)', fontFamily: font, fontSize: 12.5, color: 'var(--color-text-secondary)' }}>
              <Check size={12} strokeWidth={3} style={{ color: 'var(--color-accent)' }} /> {t(g)}
            </span>
          ))}
        </div>
      )}
      {total > 0 && (
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
            <p style={label}>{t('Dein Fortschritt')}</p>
            <p style={label}>{done} / {total}</p>
          </div>
          <div style={{ height: 8, borderRadius: 4, backgroundColor: 'var(--color-bg-secondary)', overflow: 'hidden' }}>
            <div style={{ height: '100%', width: `${(done / total) * 100}%`, backgroundColor: 'var(--color-accent)', transition: 'width 0.4s' }} />
          </div>
        </div>
      )}
      {done > 0 && (
        <button
          onClick={onSummary}
          style={{ display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left', padding: 14, borderRadius: 16, cursor: 'pointer', border: `1.5px solid ${done === total ? 'var(--color-accent)' : 'var(--color-bg-secondary)'}`, backgroundColor: done === total ? 'var(--color-accent-light)' : 'var(--color-bg)' }}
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
                <span style={{ display: 'block', fontFamily: font, fontSize: 13, color: 'var(--color-text-secondary)', marginTop: 2 }}>{l.teaser ? `${t(l.teaser)} · ` : ''}{t('{n} Min.', { n: l.minutes })}</span>
              </span>
              <ChevronRight size={18} style={{ color: 'var(--color-text-tertiary)', flexShrink: 0 }} />
            </button>
          )
        })}
      </div>
    </div>
  )
}

function Empty({ children }) {
  return <p style={{ ...muted, fontSize: 13.5, padding: '18px 16px', borderRadius: 16, backgroundColor: 'var(--color-bg-secondary)', textAlign: 'center' }}>{children}</p>
}

function Skeleton() {
  return <div style={{ height: 74, borderRadius: 18, backgroundColor: 'var(--color-warm-4)', animation: 'pulse 1.5s ease-in-out infinite' }} />
}

function CourseList({ items, loading, progress, onOpen, empty }) {
  if (loading) return <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}><Skeleton /><Skeleton /></div>
  if (!items.length) return <Empty>{empty}</Empty>
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {items.map(c => (
        <CourseCard key={c.id} course={c} onOpen={onOpen}
          done={Object.values(progress).filter(r => r.path === c.id).length} />
      ))}
    </div>
  )
}

// „Entdecken“: Bibelstudien anderer – öffentlich, aus meinen Communities, mit mir geteilt
const FILTERS = [
  { key: 'discover', label: 'Alle' },
  { key: 'public', label: 'Öffentlich' },
  { key: 'community', label: 'Communities' },
  { key: 'shared', label: 'Geschwister & für dich' },
]

function DiscoverPanel({ progress, onOpen }) {
  const { t } = useT()
  const [filter, setFilter] = useState('discover')
  const [query, setQuery] = useState('')
  const scope = filter === 'public' ? 'discover' : filter
  const { items, loading } = useLearnCourseList(scope, query.trim())
  const shown = filter === 'public' ? items.filter(c => c.visibility === 'public') : items
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <p style={muted}>{t('Bibelstudien, die Geschwister erstellt haben – öffentlich, in deinen Communities oder mit dir geteilt.')}</p>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 14px', borderRadius: 14, backgroundColor: 'var(--color-bg-secondary)' }}>
        <Search size={16} style={{ color: 'var(--color-text-muted)', flexShrink: 0 }} />
        <input
          value={query}
          onChange={e => setQuery(e.target.value)}
          placeholder={t('Bibelstudien suchen …')}
          style={{ flex: 1, minWidth: 0, border: 'none', outline: 'none', background: 'transparent', fontFamily: font, fontSize: 15, color: 'var(--color-text)' }}
        />
      </div>
      <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 2 }}>
        {FILTERS.map(f => {
          const active = f.key === filter
          return (
            <button key={f.key} onClick={() => setFilter(f.key)} style={{
              flexShrink: 0, padding: '7px 13px', borderRadius: 18, cursor: 'pointer', fontFamily: font, fontSize: 13, fontWeight: 600,
              border: `1.5px solid ${active ? 'var(--color-accent)' : 'var(--color-bg-secondary)'}`,
              backgroundColor: active ? 'var(--color-accent-light)' : 'var(--color-bg)',
              color: active ? 'var(--color-accent-dark, var(--color-accent))' : 'var(--color-text-secondary)',
            }}>{t(f.label)}</button>
          )
        })}
      </div>
      <CourseList items={shown} loading={loading} progress={progress} onOpen={onOpen}
        empty={query ? t('Nichts gefunden.') : t('Noch keine Bibelstudien hier. Erstelle das erste unter „Meine“!')} />
    </div>
  )
}

// „Meine“: selbst erstellte + begonnene Bibelstudien anderer
function MinePanel({ progress, startedIds, userCourses, onOpen, onCreate, reloadKey }) {
  const { t } = useT()
  const { items, loading, reload } = useLearnCourseList('mine')
  useEffect(() => { if (reloadKey) reload() }, [reloadKey]) // eslint-disable-line react-hooks/exhaustive-deps
  const mineIds = new Set(items.map(c => c.id))
  const started = startedIds.filter(id => !mineIds.has(id)).map(id => userCourses[id]).filter(c => c?.lessons)
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <button
        onClick={onCreate}
        style={{ display: 'flex', alignItems: 'center', gap: 14, width: '100%', textAlign: 'left', padding: 16, borderRadius: 20, cursor: 'pointer', border: '1.5px dashed var(--color-accent)', backgroundColor: 'var(--color-accent-light)' }}
      >
        <span style={{ width: 44, height: 44, borderRadius: 22, flexShrink: 0, backgroundColor: 'var(--color-accent)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Plus size={22} style={{ color: '#000' }} />
        </span>
        <span style={{ flex: 1 }}>
          <span style={{ display: 'block', fontFamily: font, fontSize: 16, fontWeight: 700, color: 'var(--color-text)' }}>{t('Bibelstudium erstellen')}</span>
          <span style={{ display: 'block', fontFamily: font, fontSize: 13, color: 'var(--color-text-secondary)', marginTop: 2 }}>{t('Mit dem Baukasten: Bibelstellen, Aufdeck-Karten, Quiz, Fragen und Schritte')}</span>
        </span>
      </button>
      <div>
        <p style={{ ...label, marginBottom: 10 }}>{t('Von dir erstellt')}</p>
        <CourseList items={items} loading={loading} progress={progress} onOpen={onOpen} empty={t('Du hast noch kein eigenes Bibelstudium erstellt.')} />
      </div>
      {started.length > 0 && (
        <div>
          <p style={{ ...label, marginBottom: 10 }}>{t('Begonnen')}</p>
          <CourseList items={started} loading={false} progress={progress} onOpen={onOpen} />
        </div>
      )}
    </div>
  )
}

// Dritter Home-Tab „Lernbereich“: offizielle Kurse (Kopf/Herz/Hand) + Bibelstudien,
// die jeder selbst im Baukasten erstellen und teilen kann.
export default function LearnTab() {
  const { t } = useT()
  const { user } = useAuth()
  const { showToast } = useToast()
  const { progress, loading, saveLesson, updateAction } = useLearnProgress()
  const [tab, setTab] = useState('official')
  const [courseId, setCourseId] = useState(null)
  const [open, setOpen] = useState(null) // { courseId, idx }
  const [summary, setSummary] = useState(null) // courseId
  const [share, setShare] = useState(null) // course
  const [builder, setBuilder] = useState(null) // { course? }
  const [reloadKey, setReloadKey] = useState(0)
  const [params, setParams] = useSearchParams()
  const focus = params.get('mentoring')
  const kurs = params.get('kurs')

  useEffect(() => { if (focus) setCourseId(null) }, [focus])
  // Deep-Link ?kurs=<id> (geteilte Links, Karten in Chat/Feed)
  useEffect(() => {
    if (!kurs) return
    setCourseId(kurs)
    if (isUserCourseId(kurs)) reloadUserCourse(kurs)
    const next = new URLSearchParams(params)
    next.delete('kurs')
    setParams(next, { replace: true })
  }, [kurs]) // eslint-disable-line react-hooks/exhaustive-deps
  function clearFocus() {
    const next = new URLSearchParams(params)
    next.delete('mentoring')
    setParams(next, { replace: true })
  }

  // Eigene Bibelstudien, die gebraucht werden: begonnene + gerade geöffnete
  const startedIds = [...new Set(Object.values(progress).map(r => r.path).filter(isUserCourseId))]
  const neededIds = [...startedIds, courseId, open?.courseId, summary].filter(isUserCourseId)
  const userCourses = useUserCourses(neededIds)
  const getCourse = id => anyCourse(id, userCourses)
  const extraCourses = startedIds.map(id => userCourses[id]).filter(c => c?.lessons)

  // Letzte Lektion eines Kurses gespeichert → Notizen-Übersicht öffnen
  async function save(cId, lId, data) {
    const course = getCourse(cId)
    const wasComplete = course.lessons.every(l => progress[progressKey(cId, l.id)])
    const ok = await saveLesson(cId, lId, data)
    if (ok && !wasComplete && course.lessons.every(l => l.id === lId || progress[progressKey(cId, l.id)])) setSummary(cId)
    return ok
  }

  const openCourse = open && getCourse(open.courseId)
  const hasProgress = Object.keys(progress).some(k => findCourse(k.split('/')[0]))
  const next = nextLesson(progress)

  async function onStep(item, patch) {
    const ok = await updateAction(item.course.id, item.lesson.id, item.idx, patch)
    if (!ok) showToast(t('Konnte nicht gespeichert werden. Bitte versuche es erneut.'), 'error')
    else if (patch.done) showToast(t('Stark! Schritt erledigt ✓'))
  }

  const overlays = (
    <>
      {openCourse?.lessons?.[open.idx] && (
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
      )}
      {summary && getCourse(summary)?.lessons && (
        <Suspense fallback={null}>
          <CourseSummary course={getCourse(summary)} progress={progress} onClose={() => setSummary(null)} />
        </Suspense>
      )}
      {share && (
        <Suspense fallback={null}>
          <ShareCourseSheet course={share} onClose={() => setShare(null)} />
        </Suspense>
      )}
      {builder && (
        <Suspense fallback={null}>
          <CourseBuilder
            course={builder.course}
            onClose={() => setBuilder(null)}
            onSaved={c => {
              setBuilder(null)
              setReloadKey(k => k + 1)
              if (c) { reloadUserCourse(c.id); setCourseId(c.id) } else setCourseId(null)
            }}
          />
        </Suspense>
      )}
    </>
  )

  if (courseId) {
    const course = getCourse(courseId)
    return (
      <>
        <CourseView
          course={course}
          progress={progress}
          isAuthor={!!course?.userMade && course.authorId === user?.id}
          onBack={() => setCourseId(null)}
          onOpenLesson={(c, idx) => setOpen({ courseId: c, idx })}
          onSummary={() => setSummary(courseId)}
          onShare={() => setShare(course)}
          onEdit={() => setBuilder({ course })}
          onStep={onStep}
        />
        {overlays}
      </>
    )
  }

  const TABS = [
    { key: 'official', label: t('Offiziell'), icon: BadgeCheck },
    { key: 'discover', label: t('Entdecken'), icon: Compass },
    { key: 'mine', label: t('Meine'), icon: BookOpen },
  ]

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      <div>
        <h2 style={h2}>{t('Lernbereich')}</h2>
        <p style={muted}>{t('Bibelstudien für jeden Schritt: verstehen, berühren lassen, umsetzen. In deinem Tempo.')}</p>
      </div>
      <SegmentedTabs tabs={TABS} active={tab} onSelect={setTab} />

      {tab === 'discover' && <DiscoverPanel progress={progress} onOpen={setCourseId} />}
      {tab === 'mine' && (
        <MinePanel progress={progress} startedIds={startedIds} userCourses={userCourses} onOpen={setCourseId}
          onCreate={() => setBuilder({})} reloadKey={reloadKey} />
      )}

      {tab === 'official' && (
        <>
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

          <StepsList progress={progress} onUpdate={onStep} extraCourses={extraCourses} />
          <Journey progress={progress} onOpen={setCourseId} />
          <MentoringSection focus={focus} onFocusDone={clearFocus} />
        </>
      )}

      <p style={{ fontFamily: font, fontSize: 12.5, color: 'var(--color-text-muted)', lineHeight: 1.5, margin: 0, display: 'flex', gap: 6, alignItems: 'flex-start' }}>
        <Lock size={13} style={{ flexShrink: 0, marginTop: 2 }} />
        {t('Deine Antworten und Schritte sind privat und nur für dich sichtbar – außer du teilst sie mit einem Mentor.')}
      </p>
      {overlays}
    </div>
  )
}
