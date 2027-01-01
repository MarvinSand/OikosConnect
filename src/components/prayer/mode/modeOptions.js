import { tr } from '../../../i18n'
import { prayerContext } from '../../../lib/prayerModel'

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

// Wer steht hinter dem Anliegen? Zeile über dem Titel (`kicker`, Tipp öffnet `to`), Bild im Ring,
// `sub` = zweite Zeile, `poster` = Vorname der Person, die es gepostet hat (bei eigenen leer).
// prayer: dasselbe Anliegen mit Herkunft (useModePrayers), fehlt, solange es lädt.
export function whoOf(item, userId, prayer = item?.prayer) {
  const r = item?.request
  if (!r || item.type === 'topic') return { kicker: tr('Wir beten gemeinsam'), person: null, emoji: r?.icon || '🙏', poster: '' }
  const own = r.owner_id === userId
  const oikos = item.type === 'oikos'
  // Bei Oikos-Anliegen ist ein Profil ohne id nur der Name der Person aus der Map
  const named = oikos && r.profiles && !r.profiles.id ? r.profiles.full_name : null
  const author = (named ? null : r.profiles) || prayer?.author || null
  const poster = own ? '' : (author?.full_name || author?.username || '').trim().split(/\s+/)[0]
  if (oikos) {
    const name = prayer?.personName || r.oikos_people?.name || named
    if (name) return { kicker: tr('Für {name}', { name }), to: prayer ? prayerContext(prayer)?.to : null, map: true, sub: poster ? tr('Anliegen von {name}', { name: poster }) : null, person: { full_name: name }, name, poster, emoji: '🧡' }
    if (own || !poster) return { kicker: tr('Aus der Oikos Map'), person: null, name: null, poster, emoji: '🧡' }
  }
  if (own) return { kicker: tr('Dein Anliegen'), sub: prayer?.communityName, person: author, poster, emoji: '🙏' }
  return { kicker: poster ? tr('{name} bittet um Gebet', { name: poster }) : tr('Ein Gebetsanliegen'), to: poster ? `/user/${r.owner_id}` : null, sub: prayer?.communityName, person: author, poster, emoji: '🙏' }
}
