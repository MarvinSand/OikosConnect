// Tage als 'YYYY-MM-DD' (so liefert sie der Server, bereits in der Zeitzone des
// Nutzers). Gerechnet wird mittags, damit Sommerzeit-Wechsel nichts verschieben.
import { getLocale } from '../i18n'

export const userTimeZone = () => {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Berlin' } catch { return 'Europe/Berlin' }
}
export const toDate = day => new Date(`${day}T12:00:00`)
export const toDay = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
export const addDays = (day, n) => { const d = toDate(day); d.setDate(d.getDate() + n); return toDay(d) }
export const daysBetween = (a, b) => Math.round((toDate(b) - toDate(a)) / 86400000)
export const mondayOf = day => addDays(day, -((toDate(day).getDay() + 6) % 7))

// Mo–So: kurze Wochentage in der App-Sprache
export function weekdayNames(style = 'short') {
  const fmt = new Intl.DateTimeFormat(getLocale(), { weekday: style })
  return Array.from({ length: 7 }, (_, i) => fmt.format(new Date(2024, 0, 1 + i, 12)).replace('.', ''))
}

// Zustand je Tag der laufenden Woche: done | bridged (Schutztag) | open (heute, noch offen) | missed | future
export function weekStates({ today, days = [], bridged = [] }) {
  const prayed = new Set(days.filter(d => d.prayers > 0).map(d => d.day))
  const saved = new Set(bridged)
  const monday = mondayOf(today)
  return Array.from({ length: 7 }, (_, i) => {
    const day = addDays(monday, i)
    const state = prayed.has(day) ? 'done' : saved.has(day) ? 'bridged' : day === today ? 'open' : day < today ? 'missed' : 'future'
    return { day, state, isToday: day === today }
  })
}

// Alle Tage des Monats von `today`, mit leeren Feldern bis zum ersten Montag
export function monthCells({ month, today, days = [] }) {
  const byDay = new Map(days.map(d => [d.day, d]))
  const first = `${month}-01`
  const lead = (toDate(first).getDay() + 6) % 7
  const cells = Array.from({ length: lead }, (_, i) => ({ key: `x${i}`, empty: true }))
  for (let day = first; day.startsWith(month); day = addDays(day, 1)) {
    const d = byDay.get(day)
    cells.push({ key: day, day, num: toDate(day).getDate(), prayers: d?.prayers || 0, seconds: d?.seconds || 0, future: day > today, isToday: day === today })
  }
  return cells
}
export const heatLevel = n => (n <= 0 ? 0 : n < 3 ? 1 : n < 6 ? 2 : 3)
