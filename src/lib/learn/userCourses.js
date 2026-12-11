// Eigene Bibelstudien (Tabelle `learn_courses`, phase130). Gleiches Lektionsformat wie die
// offiziellen Kurse (siehe courses.js), damit LessonPlayer, Schritte, Notizen und Mentoring
// unverändert funktionieren. Kurs-`id` im Client = 'u-<uuid>' (= discover_progress.path).
import { findCourse } from './courses'

export const USER_PREFIX = 'u-'
export const isUserCourseId = id => typeof id === 'string' && id.startsWith(USER_PREFIX)
export const dbIdOf = id => (isUserCourseId(id) ? id.slice(USER_PREFIX.length) : id)
export const courseIdOf = dbId => `${USER_PREFIX}${dbId}`

const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '')
const arr = v => (Array.isArray(v) ? v : [])
const ref = r => (r && r.book && r.chapter ? { book: String(r.book), chapter: Number(r.chapter), verseStart: r.verseStart ? Number(r.verseStart) : null, verseEnd: r.verseEnd ? Number(r.verseEnd) : null } : null)

export const newId = () => Math.random().toString(36).slice(2, 10)

export function emptyLesson() {
  return { id: newId(), title: '', teaser: '', minutes: 10, hook: '', goal: '', read: [], context: [], head: [], quizzes: [], aha: '', heart: [], hand: [], memory: null, more: [], prayer: '' }
}

// Lektion aus der DB in die feste Form bringen (fehlende Felder → leer)
export function normalizeLesson(l) {
  const quizzes = arr(l?.quizzes).length ? arr(l.quizzes) : l?.quiz ? [l.quiz] : []
  return {
    id: str(l?.id, 40) || newId(),
    title: str(l?.title, 120),
    teaser: str(l?.teaser, 200),
    minutes: Math.min(Math.max(Number(l?.minutes) || 10, 1), 120),
    hook: str(l?.hook, 3000),
    goal: str(l?.goal, 1000),
    read: arr(l?.read).map(ref).filter(Boolean),
    context: arr(l?.context).map(c => str(c, 2000)).filter(Boolean),
    head: arr(l?.head).map(h => ({ q: str(h?.q, 500), a: str(h?.a, 2000) })).filter(h => h.q),
    quizzes: quizzes.map(q => ({
      q: str(q?.q, 500),
      options: arr(q?.options).map(o => str(o, 200)).filter(Boolean).slice(0, 5),
      correct: Number(q?.correct) || 0,
      explain: str(q?.explain, 1000),
    })).filter(q => q.q && q.options.length >= 2),
    aha: str(l?.aha, 600),
    heart: arr(l?.heart).map(q => str(q, 500)).filter(Boolean),
    hand: arr(l?.hand).map(q => str(q, 500)).filter(Boolean),
    memory: ref(l?.memory),
    more: arr(l?.more).map(ref).filter(Boolean),
    prayer: str(l?.prayer, 2000),
  }
}

export function courseFromRow(row) {
  if (!row) return null
  return {
    id: courseIdOf(row.id),
    dbId: row.id,
    userMade: true,
    authorId: row.author_id,
    authorName: row.author_name || row.author?.full_name || row.author?.username || '',
    authorAvatar: row.author_avatar || row.author?.avatar_url || null,
    emoji: row.emoji || '📘',
    title: row.title || '',
    subtitle: row.subtitle || '',
    audience: row.audience || '',
    goals: [],
    visibility: row.visibility,
    communityId: row.community_id,
    sharedUserIds: row.shared_user_ids || [],
    lessons: arr(row.lessons).map(normalizeLesson),
    updatedAt: row.updated_at,
  }
}

// Für die DB: leere Lektionen weglassen
export function lessonsForDb(lessons) {
  return lessons.map(normalizeLesson).filter(l => l.title.trim())
}

// Offiziell oder eigener (bereits geladener) Kurs
export function anyCourse(id, userCourses = {}) {
  return findCourse(id) || userCourses[id] || null
}

// Welche Schritte hat eine Lektion? (leere Abschnitte überspringt der Player)
export function lessonSteps(lesson) {
  return {
    start: true,
    read: lesson.read?.length > 0 || lesson.context?.length > 0,
    head: lesson.head?.length > 0 || !!lesson.quiz || lesson.quizzes?.length > 0,
    aha: !!lesson.aha || !!lesson.memory || lesson.more?.length > 0,
    heart: lesson.heart?.length > 0,
    hand: lesson.hand?.length > 0,
    finish: true,
  }
}
