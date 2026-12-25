// Wellenform für Sprachnachrichten: aus der Audiodatei berechnet und pro Datei
// auf dem Gerät gemerkt. Lässt sich eine Datei nicht lesen, gibt es eine
// gleichbleibende Ersatzform, damit die Nachricht nie „leer“ aussieht.
export const WAVE_BARS = 44
const STORE_KEY = 'oikos-waveforms'
const STORE_MAX = 150
const MIN = 0.08

let store = null // Map<Dateiname, number[]>
function getStore() {
  if (store) return store
  try { store = new Map(JSON.parse(localStorage.getItem(STORE_KEY) || '[]')) } catch { store = new Map() }
  return store
}

// Dateiname reicht als Schlüssel (Zeitstempel im Pfad) und bleibt gleich,
// auch wenn sich die Basis-URL ändert.
const keyOf = src => String(src || '').split('?')[0].split('/').slice(-3).join('/')

export function rememberPeaks(src, peaks) {
  if (!src || !peaks?.length || src.startsWith('blob:')) return
  const s = getStore()
  s.delete(keyOf(src)); s.set(keyOf(src), peaks)
  while (s.size > STORE_MAX) s.delete(s.keys().next().value)
  try { localStorage.setItem(STORE_KEY, JSON.stringify([...s])) } catch { /* Speicher voll: nur im RAM */ }
}

// Beliebig viele Pegel (0–1) auf n Balken bringen, lautester Balken = 1.
export function toPeaks(levels, n = WAVE_BARS) {
  if (!levels?.length) return null
  const out = Array.from({ length: n }, (_, i) => {
    const a = Math.floor(i * levels.length / n), b = Math.max(a + 1, Math.floor((i + 1) * levels.length / n))
    let sum = 0
    for (let j = a; j < b; j++) sum += levels[j] || 0
    return sum / (b - a)
  })
  const max = Math.max(...out)
  if (max < 0.005) return out.map(() => MIN)
  return out.map(v => Math.round(Math.max(MIN, Math.pow(v / max, 0.8)) * 100) / 100)
}

export function placeholderPeaks(src, n = WAVE_BARS) {
  let h = 2166136261
  for (const c of keyOf(src)) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  return Array.from({ length: n }, (_, i) => {
    h = Math.imul(h ^ (h >>> 13), 1540483477) + i | 0
    const r = ((h >>> 0) % 1000) / 1000
    return Math.max(0.15, Math.min(0.8, (0.35 + 0.3 * Math.sin(i / 3.1 + r * 2)) * (0.6 + r * 0.7)))
  })
}

let queue = Promise.resolve() // nacheinander, damit ein langer Chat das Handy nicht ausbremst
const pending = new Map()

export function cachedPeaks(src) { return getStore().get(keyOf(src)) || null }

export function loadPeaks(src) {
  const hit = cachedPeaks(src)
  if (hit) return Promise.resolve(hit)
  if (pending.has(src)) return pending.get(src)
  const job = queue.then(async () => {
    const Ctx = window.OfflineAudioContext || window.webkitOfflineAudioContext
    if (!Ctx) return null
    const res = await fetch(src)
    if (!res.ok) return null
    const audio = await new Ctx(1, 1, 44100).decodeAudioData(await res.arrayBuffer())
    const data = audio.getChannelData(0)
    const step = Math.max(1, Math.floor(data.length / 2000))
    const levels = []
    for (let i = 0; i < data.length; i += step) {
      let max = 0
      for (let j = i; j < Math.min(i + step, data.length); j += 8) max = Math.max(max, Math.abs(data[j]))
      levels.push(max)
    }
    const peaks = toPeaks(levels)
    rememberPeaks(src, peaks)
    return peaks
  }).catch(() => null).finally(() => pending.delete(src))
  queue = job
  pending.set(src, job)
  return job
}
