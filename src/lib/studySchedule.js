import { getLocale } from '../i18n'
import { nextOccurrenceRange } from './recurrence'

// Termine eines Bibelstudiums nutzen dieselbe Logik wie Karten-Events (lib/recurrence.js).
// Ältere Studien mit festem Wochentag (schedule_weekday/-time) werden als Fallback weiter berechnet.

function tzOffset(ts, tz) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(new Date(ts)).map(x => [x.type, x.value]))
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second)
  return asUtc - Math.floor(ts / 1000) * 1000
}

function localParts(ts, tz) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date(ts)).map(x => [x.type, x.value]))
  return { y: +p.year, m: +p.month, d: +p.day }
}

function legacyNext({ schedule_weekday: wd, schedule_time: time, schedule_tz: tz }, from) {
  if (wd == null || !time) return null
  const zone = tz || 'Europe/Berlin'
  const [h, min] = time.split(':').map(Number)
  const limit = from.getTime() - 2 * 3600 * 1000
  for (let i = 0; i <= 8; i++) {
    const { y, m, d } = localParts(from.getTime() + i * 86400000, zone)
    if (new Date(Date.UTC(y, m - 1, d)).getUTCDay() !== wd) continue
    const guess = Date.UTC(y, m - 1, d, h, min)
    let at = guess - tzOffset(guess, zone)
    at = guess - tzOffset(at, zone)
    if (at >= limit) return { start: new Date(at), end: new Date(at + 90 * 60000) }
  }
  return null
}

// Nächster (oder laufender) Termin { start, end } oder null (kein Termin / beendet).
export function nextStudyRange(room, now = new Date()) {
  if (!room.starts_at) return legacyNext(room, now)
  const r = nextOccurrenceRange(room, now)
  if (!r) return null
  const end = r.end || new Date(r.start.getTime() + 2 * 3600 * 1000)
  if (end < now) return null // einmaliger Termin liegt in der Vergangenheit
  return { start: r.start, end }
}

export function nextStudyDate(room, now = new Date()) {
  return nextStudyRange(room, now)?.start || null
}

// Live: 15 Minuten vor Beginn bis Ende des Termins
export function isStudyLive(room, now = new Date()) {
  const r = nextStudyRange(room, now)
  if (!r) return false
  return r.start.getTime() - now.getTime() <= 15 * 60 * 1000 && now <= r.end
}

export function formatStudyDate(date, lang = 'de') {
  return new Intl.DateTimeFormat(getLocale(lang), {
    weekday: 'long', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
  }).format(date)
}
