// Lernbereich (Home → dritter Tab): Kurse in empfohlener Reihenfolge.
// Deutsch ist Quellsprache (i18n-Schlüssel). Bibeltext steht nie im Code, nur Verweise.
// Kurs-`id` = `discover_progress.path`, Lektions-`id` = `.unit` → nie umbenennen.
//
// Lektion: { id, title, teaser, minutes, hook, goal, read[], context[], head[{q,a}],
//   quiz{q, options[], correct, explain}, aha, heart[], hand[], memory, more[], prayer, decision? }
import fragen from './fragen'
import jesus from './jesus'
import nachfolge from './nachfolge'
import mission from './mission'
import gemeinde from './gemeinde'

export const COURSES = [
  {
    id: 'fragen',
    emoji: '🧭',
    title: 'Große Fragen',
    audience: 'Für Suchende',
    subtitle: 'Gibt es Gott? Warum Leid? Wer ist Jesus? Ehrliche Antworten aus der Bibel.',
    goals: ['Spuren Gottes erkennen', 'Mit Leid und Zweifel ehrlich umgehen', 'Prüfen, wer Jesus wirklich ist'],
    lessons: fragen,
  },
  {
    id: 'jesus',
    emoji: '✨',
    title: 'Jesus begegnen',
    audience: 'Gott persönlich kennenlernen',
    subtitle: 'Wie Gott wirklich ist – in Begegnungen mit Jesus. Mit der Einladung, ihm zu folgen.',
    goals: ['Gottes Herz für Verlorene sehen', 'Verstehen, was am Kreuz geschah', 'Eine eigene Antwort geben'],
    lessons: jesus,
  },
  {
    id: 'nachfolge',
    emoji: '🌱',
    title: 'Mit Jesus leben',
    audience: 'Erste Schritte als Christ',
    subtitle: 'Jüngerschaft: beten, auf Gottes Wort bauen, vergeben, dem Heiligen Geist vertrauen.',
    goals: ['Ein stabiles Fundament bauen', 'Beten und Bibellesen lernen', 'Versuchung und Vergebung meistern'],
    lessons: nachfolge,
  },
  {
    id: 'mission',
    emoji: '🔥',
    title: 'Weitersagen',
    audience: 'Evangelisation & Zeugnis',
    subtitle: 'Wie Jesus Menschen erreicht hat – und wie du deinen Oikos mit dem Evangelium erreichst.',
    goals: ['Den Missionsbefehl verstehen', 'Die eigene Geschichte erzählen', 'Gute Glaubensgespräche führen'],
    lessons: mission,
  },
  {
    id: 'gemeinde',
    emoji: '🤝',
    title: 'Gemeinde leben',
    audience: 'Gemeinschaft nach Gottes Plan',
    subtitle: 'Wie Gemeinde nach dem Neuen Testament funktioniert und welchen Platz du darin hast.',
    goals: ['Die Grundpfeiler der Gemeinde kennen', 'Die eigene Gabe einsetzen', 'Konflikte biblisch lösen'],
    lessons: gemeinde,
  },
]

export const findCourse = id => COURSES.find(c => c.id === id)
export const progressKey = (courseId, lessonId) => `${courseId}/${lessonId}`

// Nächste offene Lektion: zuerst im zuletzt bearbeiteten Kurs, dann in Kursreihenfolge.
export function nextLesson(progress) {
  let latest = null
  for (const row of Object.values(progress)) {
    if (!latest || (row.updated_at || '') > (latest.updated_at || '')) latest = row
  }
  const order = latest ? [findCourse(latest.path), ...COURSES].filter(Boolean) : COURSES
  for (const course of order) {
    const idx = course.lessons.findIndex(l => !progress[progressKey(course.id, l.id)])
    if (idx >= 0) return { course, idx }
  }
  return null
}
