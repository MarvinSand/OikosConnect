// Spracherkennung auf dem Gerät: Die Stimme wird nirgendwohin geschickt.
// Erkannt wird nur der Text, den man mitgibt (Zeilen eines Bekenntnisses), dazu Füllwörter.
import wasmUrl from '@lichess-org/vosk-browser/dist/vosk.wasm?url'

const MODELS = { de: { url: '/speech/vosk-de-1.bin', bytes: 32060252 } }
export const MODEL_MB = 32

export const speechLang = lang => !!MODELS[lang]
export function speechSupported() {
  return typeof WebAssembly === 'object' && typeof Worker !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && !!(window.AudioContext || window.webkitAudioContext)
}

let engine = null // { worker, ready, onProgress, listeners }

// Lädt Programm und Modell (einmal je Sitzung). `onProgress(0…1, schonGespeichert)`.
export function loadSpeech(lang = 'de', onProgress) {
  if (engine) { engine.onProgress = onProgress; return engine.ready }
  const model = MODELS[lang]
  const worker = new Worker(new URL('./speech.worker.js', import.meta.url), { type: 'module' })
  const e = engine = { worker, onProgress, listeners: new Map(), ready: null }
  e.ready = new Promise((resolve, reject) => {
    worker.onerror = err => reject(new Error(err.message || 'worker'))
    worker.onmessage = ({ data }) => {
      if (!data) return
      if (data.event === 'progress') e.onProgress?.(data.value, data.stored)
      else if (data.event === 'load') resolve()
      else if (data.recognizerId) e.listeners.get(data.recognizerId)?.(data)
      else if (data.event === 'error') reject(new Error(data.error))
    }
    worker.postMessage({ action: 'load', modelUrl: new URL(model.url, location.href).href, wasmUrl: new URL(wasmUrl, location.href).href, total: model.bytes })
  })
  e.ready.catch(() => { worker.terminate(); if (engine === e) engine = null })
  return e.ready
}

// Gibt den Speicher wieder frei (das Modell braucht entpackt rund 150 MB).
export function unloadSpeech() {
  engine?.worker.terminate()
  engine = null
}

let nr = 0
// Neue Erkennung mit eigener Wortauswahl. `onWords({ final, words: [{ word, start, end }] })`.
export async function createListener({ phrases, sampleRate, onWords }) {
  const { worker, listeners } = engine
  const recognizerId = `r${++nr}`
  let missing
  await new Promise((resolve, reject) => {
    listeners.set(recognizerId, msg => {
      if (msg.event === 'created') { missing = msg.missing; resolve() }
      else if (msg.event === 'error') reject(new Error(msg.error))
      else if (msg.event === 'result') onWords({ final: true, words: msg.result.result || [] })
      else if (msg.event === 'partialresult') onWords({ final: false, words: msg.result.partial_result || [] })
    })
    worker.postMessage({ action: 'create', recognizerId, sampleRate, grammar: JSON.stringify(phrases) })
  })
  worker.postMessage({ action: 'set', recognizerId, key: 'words', value: true })
  return {
    missing,
    feed: data => {
      for (let i = 0; i < data.length; i++) data[i] *= 32768 // Kaldi rechnet mit 16-Bit-Werten
      worker.postMessage({ action: 'audioChunk', recognizerId, data, sampleRate }, [data.buffer])
    },
    flush: () => worker.postMessage({ action: 'retrieveFinalResult', recognizerId }),
    close: () => { listeners.delete(recognizerId); worker.postMessage({ action: 'remove', recognizerId }) },
  }
}
