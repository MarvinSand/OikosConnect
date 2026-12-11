import { COURSES, findCourse, progressKey } from './courses'
import { actionsOf } from '../../hooks/useLearnProgress'
import { tr } from '../../i18n'

// Themen für das Mentor-Matching: die Kurse + allgemeine Lebensthemen.
// Schlüssel stehen in der DB (mentor_profiles.topics / mentorships.topics) → nie umbenennen.
export const MENTOR_TOPICS = [
  ...COURSES.map(c => ({ id: c.id, label: c.title, emoji: c.emoji })),
  { id: 'gebet', label: 'Gebet', emoji: '🙏' },
  { id: 'bibel', label: 'Bibel verstehen', emoji: '📖' },
  { id: 'zweifel', label: 'Zweifel & Leid', emoji: '🌧️' },
  { id: 'familie', label: 'Ehe & Familie', emoji: '🏡' },
  { id: 'beruf', label: 'Glaube im Beruf', emoji: '💼' },
  { id: 'jugend', label: 'Junge Erwachsene', emoji: '🎒' },
]
export const topicOf = id => MENTOR_TOPICS.find(x => x.id === id)

// Notizen eines Kurses (Gedanken zu Kopf-Fragen, Herz-Antworten, Schritte) als
// Schnappschuss – Anzeige in der Zusammenfassung und zum Teilen mit dem Mentor.
export function buildCourseNotes(course, progress) {
  const lessons = []
  for (const l of course.lessons) {
    const row = progress[progressKey(course.id, l.id)]
    if (!row) continue
    const ans = row.answers || {}
    let head, heart
    if (l.blocks) {
      // Baustein-Lektion: Gedanken zu Aufdeck-Karten + Antworten auf persönliche Fragen
      head = l.blocks.filter(b => b.type === 'reveal').map(b => ({ q: b.q, a: ans[`b:${b.id}`] || '' })).filter(x => x.a)
      heart = l.blocks.filter(b => b.type === 'question').map(b => ({ q: b.q, a: ans[`b:${b.id}`] || '' })).filter(x => x.a)
    } else {
      head = l.head.map((h, i) => ({ q: tr(h.q), a: ans[`k${i}`] || '' })).filter(x => x.a)
      heart = l.heart.map((q, i) => ({ q: tr(q), a: ans[`h${i}`] || '' })).filter(x => x.a)
    }
    const steps = actionsOf(row).map(a => ({ text: l.hand?.includes(a.text) ? tr(a.text) : a.text, done: !!a.done_at, note: a.note || '' }))
    lessons.push({ id: l.id, title: tr(l.title), head, heart, steps })
  }
  return { course: course.id, title: tr(course.title), emoji: course.emoji, lessons }
}

export const notesCount = notes =>
  (notes?.lessons || []).reduce((n, l) => n + l.head.length + l.heart.length + l.steps.filter(s => s.note).length, 0)

// notes = shared_notes eines Mentorings (eigene Bibelstudien tragen dort ihren Titel)
export const courseTitle = (id, notes) => (findCourse(id) ? tr(findCourse(id).title)
  : notes?.title || (id?.startsWith('u-') ? tr('Bibelstudium') : id || ''))
