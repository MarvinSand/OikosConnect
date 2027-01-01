// Spracherkennung (Vosk als WebAssembly) in einem eigenen Worker. Läuft ganz auf dem Gerät.
// Ergänzt das Paket um drei Dinge: Fortschritt beim Laden, das Modell im Cache-Speicher
// (gepackt, 32 statt 75 MB) und eine Meldung, welche Wörter das Modell nicht kennt.
import { RecognizerWorker } from '@lichess-org/vosk-browser/dist/vosk.worker.js'

const CACHE = 'oikos-speech'
const realFetch = self.fetch.bind(self)
let total = 0

self.fetch = async (input, init) => {
  const url = typeof input === 'string' ? input : input.url
  if (!url.endsWith('.bin')) return realFetch(input, init)
  // In den Apps liegt das Modell schon auf dem Gerät (capacitor://localhost, https://localhost)
  const store = url.startsWith('http') && new URL(url).hostname !== 'localhost' && self.caches ? await caches.open(CACHE).catch(() => null) : null
  let res = await store?.match(url).catch(() => null)
  const stored = !!res
  if (!res) res = await realFetch(url, { cache: store ? 'no-store' : 'default' })
  if (!res.ok || !res.body) throw new Error(`model ${res.status}`)
  const size = +res.headers.get('content-length') || total
  const parts = []
  let got = 0
  const reader = res.body.getReader()
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    parts.push(value); got += value.length
    self.postMessage({ event: 'progress', value: size ? Math.min(1, got / size) : 0, stored })
  }
  // gzip-Kennung prüfen: Fehlt die Datei, liefert der Server die Startseite aus.
  if (parts[0]?.[0] !== 0x1f || parts[0]?.[1] !== 0x8b) { await store?.delete(url).catch(() => {}); throw new Error('model format') }
  const blob = new Blob(parts)
  if (store && !stored) {
    for (const k of await store.keys().catch(() => [])) if (k.url !== url) await store.delete(k)
    await store.put(url, new Response(blob, { headers: { 'content-length': String(got) } })).catch(() => {}) // kein Platz: beim nächsten Mal neu laden
  }
  return new Response(blob)
}

// Kaldi nennt fehlende Wörter nur als Warnung in der Konsole.
let missing = []
const listen = fn => (...a) => {
  const hit = /missing in vocabulary: '(.+?)'/.exec(String(a[0]))
  if (hit) missing.push(hit[1])
  else if (!/^(LOG|WARNING) \(/.test(String(a[0]))) fn(...a)
}
console.error = listen(console.error.bind(console))
console.warn = listen(console.warn.bind(console))

const proto = RecognizerWorker.prototype
// Kein zweiter, entpackter Abzug in der IndexedDB.
Object.defineProperty(proto, 'module', {
  get() { return this._module },
  set(m) { m.syncFilesystem = async () => {}; this._module = m },
})
const create = proto.createRecognizer
proto.createRecognizer = async function (msg) {
  missing = []
  await create.call(this, msg)
  return { event: 'created', recognizerId: msg.recognizerId, missing }
}

self.addEventListener('message', e => { if (e.data?.total) total = e.data.total })
