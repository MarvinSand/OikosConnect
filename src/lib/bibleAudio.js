import { fetchBiblePath } from './youversion'

// Audio-Bibeln von YouVersion (über den Proxy bible-api, der App-Key bleibt am Server).
// Die Antworten sind „private“ (Liste 60 s, Kapitel mindestens 1 h gültig): deshalb nur im
// Speicher dieses Geräts halten, nie in einem gemeinsamen Server-Cache.

const CHAPTER_TTL = 50 * 60 * 1000
const VOICE_KEY = 'oikos-bible-audio-voice' // { <bibleId>: <stable_id> }
const RATE_KEY = 'oikos-bible-audio-rate'
const AUTO_KEY = 'oikos-bible-audio-autonext'
const COMPACT_KEY = 'oikos-bible-audio-compact'

export const AUDIO_RATES = [0.75, 1, 1.25, 1.5, 2]

const read = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback } catch { return fallback } }
const write = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)) } catch { /* nur Komfort */ } }

export const readAudioRate = () => { const r = Number(read(RATE_KEY, 1)); return AUDIO_RATES.includes(r) ? r : 1 }
export const saveAudioRate = r => write(RATE_KEY, r)
export const readAutoNext = () => read(AUTO_KEY, true) !== false
export const saveAutoNext = on => write(AUTO_KEY, !!on)
// Auf kleinen Handys startet der Player klein, sonst bliebe kaum Text zum Mitlesen
export const readCompact = () => read(COMPACT_KEY, window.innerHeight < 700) === true
export const saveCompact = on => write(COMPACT_KEY, !!on)
export const readVoice = bibleId => read(VOICE_KEY, {})?.[bibleId] ?? null
export const saveVoice = (bibleId, stableId) => write(VOICE_KEY, { ...read(VOICE_KEY, {}), [bibleId]: stableId })

const statusOf = e => Number(/bible_api_(\d+)/.exec(e?.message || '')?.[1]) || 0

// Aufnahmen einer Übersetzung. Die `id` ist nur für den laufenden Abruf gedacht und kann sich
// ändern (dauerhaft ist nur `stable_id`), deshalb wird die Liste nach einem Fehler neu geholt.
let listing = { bibleId: null, promise: null, at: 0 }
function recordings(bibleId, fresh = false) {
  if (fresh || listing.bibleId !== String(bibleId)) {
    const promise = fetchBiblePath(`/v1/audio-bibles?bible_id=${encodeURIComponent(bibleId)}`).then(r => r?.data || [])
    listing = { bibleId: String(bibleId), promise, at: Date.now() }
    promise.catch(() => { if (listing.promise === promise) listing = { bibleId: null, promise: null, at: 0 } })
  }
  return listing.promise
}

// "JHN.3.16", "JHN.3.16-17" oder "JHN.3.16+JHN.3.18" → erste Versnummer
const firstVerse = id => Number(/^[^.]+\.[^.]+\.(\d+)/.exec(id || '')?.[1]) || null

function toCues(timings) {
  const cues = []
  const list = (timings || []).filter(t => Number.isFinite(t?.start_ms)).sort((a, b) => a.start_ms - b.start_ms)
  for (const t of list) {
    const verse = firstVerse(t.passage_id)
    if (!verse) continue
    const last = cues[cues.length - 1]
    // Zusammengefasste Verse („3-4“) stehen einzeln mit gleicher Startzeit drin.
    if (last && last.start === t.start_ms / 1000) { last.to = Math.max(last.to, verse); continue }
    cues.push({ verse, to: verse, start: t.start_ms / 1000, end: t.end_ms / 1000 })
  }
  return cues
}

let hlsOk
const playsHls = () => (hlsOk ??= !!document.createElement('audio').canPlayType('application/vnd.apple.mpegurl'))

const chapters = new Map() // Schlüssel → { at, data }
const chapterKey = (bibleId, stableId, book, chapter) => `${bibleId}|${stableId}|${book}.${chapter}`

async function loadChapter(bibleId, rec, book, chapter) {
  const key = chapterKey(bibleId, rec.stable_id, book, chapter)
  const hit = chapters.get(key)
  if (hit && Date.now() - hit.at < CHAPTER_TTL) return hit.data
  const c = await fetchBiblePath(`/v1/audio-bibles/${encodeURIComponent(rec.id)}/books/${book}/chapters/${chapter}`)
  const src = c?.playback_sources?.find(s => s.format === 'mp3') || (playsHls() ? c?.playback_sources?.find(s => s.format === 'hls') : null)
  if (!src?.url) throw new Error('bible_api_404')
  const data = { url: src.url, duration: (c.duration_ms || 0) / 1000, cues: toCues(c.timings), recording: rec }
  chapters.set(key, { at: Date.now(), data })
  if (chapters.size > 12) chapters.delete(chapters.keys().next().value)
  return data
}

// Abspielbares Kapitel: { url, duration, cues, recording, recordings }
// Fehler: 'no_audio' (Übersetzung ohne Aufnahme), 'no_chapter' (dieses Kapitel fehlt),
// 'busy' (YouVersion bremst gerade) oder 'failed'. `fresh` umgeht alles Gemerkte.
export async function loadBibleAudio(bibleId, book, chapter, { fresh = false } = {}) {
  if (fresh) for (const k of [...chapters.keys()]) if (k.startsWith(`${bibleId}|`) && k.endsWith(`|${book}.${chapter}`)) chapters.delete(k)
  try {
    for (let round = fresh ? 1 : 0; round < 2; round++) {
      // Zweiter Versuch nur mit einer neuen Liste: Die Ids darin gelten höchstens eine Minute sicher.
      if (round && !fresh && Date.now() - listing.at < 60_000) break
      const list = await recordings(bibleId, round > 0)
      if (!list.length) throw new Error('no_audio')
      const voice = readVoice(bibleId)
      // Gewählte Stimme zuerst; hat sie das Kapitel nicht (z. B. nur Neues Testament), die nächste.
      const order = [...list].sort((a, b) => (b.stable_id === voice) - (a.stable_id === voice)).slice(0, 4)
      for (const rec of order) {
        try {
          return { ...await loadChapter(bibleId, rec, book, chapter), recordings: list }
        } catch (e) {
          if (![403, 404].includes(statusOf(e))) throw e
        }
      }
    }
    throw new Error('no_chapter')
  } catch (e) {
    if (e?.message === 'no_audio' || e?.message === 'no_chapter') throw e
    throw new Error(statusOf(e) === 429 ? 'busy' : 'failed')
  }
}

// Index der gerade gelesenen Stelle (-1 = noch bei der Überschrift)
export function audioCueAt(cues, sec) {
  let hit = -1
  for (let i = 0; i < cues.length && cues[i].start <= sec + 0.05; i++) hit = i
  return hit
}

// Kürzeste gültige WAV-Datei ohne Ton: iPhones erlauben das Abspielen nur, wenn es direkt im
// Antippen beginnt. Die Aufnahme kommt aber erst nach zwei Abrufen, deshalb schaltet diese
// Stille den Player sofort frei.
export const SILENCE = 'data:audio/wav;base64,UklGRiwAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQgAAACAgICAgICAgA=='
