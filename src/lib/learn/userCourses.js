// Eigene Bibelstudien (Tabelle `learn_courses`, phase130). Lektionen = frei angeordnete
// Bausteine (lib/learn/blocks.js), abgespielt von BlockLessonPlayer. Kurs-`id` im Client = 'u-<uuid>' (= discover_progress.path).
import { findCourse } from './courses'
import { newId, newBlock, normalizeBlock, legacyToBlocks } from './blocks'

export const USER_PREFIX = 'u-'
export const isUserCourseId = id => typeof id === 'string' && id.startsWith(USER_PREFIX)
export const dbIdOf = id => (isUserCourseId(id) ? id.slice(USER_PREFIX.length) : id)
export const courseIdOf = dbId => `${USER_PREFIX}${dbId}`

const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '')
const arr = v => (Array.isArray(v) ? v : [])

export { newId }

// Eigene Lektionen bestehen aus frei angeordneten Bausteinen (lib/learn/blocks.js)
export function emptyLesson() {
  return { id: newId(), title: '', teaser: '', minutes: 10, blocks: [newBlock('text'), newBlock('passage')] }
}

// Lektion aus der DB/dem Entwurf in die feste Form bringen; altes Abschnitts-Format → Blöcke
export function normalizeLesson(l) {
  const blocks = Array.isArray(l?.blocks) ? l.blocks : legacyToBlocks(l || {})
  return {
    id: str(l?.id, 40) || newId(),
    title: str(l?.title, 120),
    teaser: str(l?.teaser, 200),
    minutes: Math.min(Math.max(Number(l?.minutes) || 10, 1), 120),
    blocks: blocks.map(normalizeBlock).filter(Boolean).slice(0, 200),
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
