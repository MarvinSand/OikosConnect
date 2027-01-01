import { tr } from '../../../i18n'

// Einstellungen des Gebetsmodus, je Gerät gemerkt
const KEY = 'oikos_prayer_mode'
const DEFAULTS = { seconds: 60, minutes: 10, sort: 'random', auto: false, source: null, listId: null, mapId: null, communityId: null }

export function readOptions() {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') } } catch { return { ...DEFAULTS } }
}
export function saveOptions(patch) {
  try { localStorage.setItem(KEY, JSON.stringify({ ...readOptions(), ...patch })) } catch { /* nur Komfort */ }
}

// Wurde schon im Auswahl-Fenster alles eingestellt, startet GuidedPrayerMode direkt.
// Schlüssel ist die übergebene Liste, so bleiben die Aufrufer unverändert.
export const startOptions = new WeakMap()

// Mit Gesamtdauer und Zeit je Anliegen kommen nur so viele, wie hineinpassen
export function limitItems(items, { seconds, minutes }) {
  if (!seconds || !minutes) return items
  return items.slice(0, Math.max(1, Math.floor((minutes * 60) / seconds)))
}

export function amountLabel(count, seconds) {
  const n = count === 1 ? tr('1 Anliegen') : tr('{n} Anliegen', { n: count })
  return seconds ? tr('{n}, etwa {m} Min', { n, m: Math.max(1, Math.round((count * seconds) / 60)) }) : n
}

export const clock = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

export const SECONDS = [
  { key: 30, label: () => tr('30 Sek') }, { key: 60, label: () => tr('1 Min') }, { key: 120, label: () => tr('2 Min') }, { key: 180, label: () => tr('3 Min') }, { key: 0, label: () => tr('Frei') },
]
export const MINUTES = [
  { key: 5, label: () => tr('5 Min') }, { key: 10, label: () => tr('10 Min') }, { key: 15, label: () => tr('15 Min') }, { key: 30, label: () => tr('30 Min') }, { key: 0, label: () => tr('Offen') },
]
export const SORTS = [
  { key: 'random', label: () => tr('Zufällig') }, { key: 'newest', label: () => tr('Neueste') }, { key: 'oldest', label: () => tr('Älteste') },
]
export const FIXED_SORTS = [{ key: 'given', label: () => tr('Der Reihe nach') }, { key: 'random', label: () => tr('Zufällig') }]
export const TOPICS = [
  { key: 'heilung', label: () => tr('Heilung') }, { key: 'weisheit', label: () => tr('Weisheit') }, { key: 'erweckung', label: () => tr('Erweckung') },
  { key: 'wahrheit', label: () => tr('Wahrheit') }, { key: 'liebe', label: () => tr('Liebe') }, { key: 'sonstiges', label: () => tr('Sonstiges') },
]

export function summaryLabel({ seconds, minutes, sort, topics }, { many = true } = {}) {
  const pick = (list, key) => list.find(x => x.key === key)?.label()
  return [
    seconds ? tr('{time} je Anliegen', { time: pick(SECONDS, seconds) }) : tr('Ohne Zeitvorgabe'),
    minutes ? tr('bis {n} Min', { n: minutes }) : null,
    many ? pick([...SORTS, ...FIXED_SORTS], sort) : null,
    topics?.length ? (topics.length === 1 ? pick(TOPICS, topics[0]) : tr('{n} Themen', { n: topics.length })) : null,
  ].filter(Boolean).join(' · ')
}

// Wer steht hinter dem Anliegen? Zeile über dem Titel und Bild im Ring.
export function whoOf(item, userId) {
  const r = item?.request
  if (!r || item.type === 'topic') return { kicker: tr('Wir beten gemeinsam'), person: null, emoji: r?.icon || '🙏' }
  const p = r.profiles
  if (item.type === 'oikos') {
    // Ohne id ist es der Name der Person aus der Map, mit id das Profil des Besitzers
    const name = r.oikos_people?.name || (p && !p.id ? p.full_name : null)
    return { kicker: name ? tr('Für {name}', { name }) : tr('Aus der Oikos Map'), person: name ? { full_name: name } : p?.id ? p : null, name, emoji: '🧡' }
  }
  if (r.owner_id === userId) return { kicker: tr('Dein Anliegen'), person: p, emoji: '🙏' }
  const name = (p?.full_name || p?.username || '').trim().split(/\s+/)[0]
  return { kicker: name ? tr('{name} bittet um Gebet', { name }) : tr('Ein Gebetsanliegen'), person: p, emoji: '🙏' }
}
