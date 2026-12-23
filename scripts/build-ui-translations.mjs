// Erzeugt die App-Wörterbücher public/i18n/<code>.json für alle Sprachen aus i18n/en.* (Quelle:
// deutscher Schlüssel, Übersetzung aus dem Englischen → bessere Qualität als aus dem Deutschen).
// Nutzung:  GOOGLE_TRANSLATE_API_KEY=… node scripts/build-ui-translations.mjs [code …]
// Ohne Codes werden alle Sprachen aus src/i18n/index.jsx (außer de/en) erzeugt. Bereits
// übersetzte Einträge bleiben erhalten (nur neue/fehlende Schlüssel kosten Zeichen).
// Platzhalter {name} werden per translate="no" geschützt.
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..')
const KEY = process.env.GOOGLE_TRANSLATE_API_KEY
if (!KEY) { console.error('GOOGLE_TRANSLATE_API_KEY fehlt'); process.exit(1) }

const idx = fs.readFileSync(path.join(root, 'src/i18n/index.jsx'), 'utf8')
const GOOGLE = { he: 'iw', zh: 'zh-CN' }
const all = [...idx.matchAll(/\{ code: '([a-z]{2})'/g)].map(m => m[1]).filter(c => c !== 'de' && c !== 'en')
const codes = process.argv.slice(2).length ? process.argv.slice(2) : all

const en = (await import(pathToFileURL(path.join(root, 'src/i18n/en.js')).href)).default
const entries = Object.entries(en)

const protect = s => s.replace(/\{(\w+)\}/g, '<span translate="no">{$1}</span>')
const unprotect = s => s.replace(/<span translate="no">(\{\w+\})<\/span>/g, '$1')
const decode = s => s.replace(/&(#x?[0-9a-f]+|amp|lt|gt|quot|apos|#39);/gi, (m, e) => {
  const l = e.toLowerCase()
  return ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#39': "'" })[l] ?? (l.startsWith('#x') ? String.fromCodePoint(parseInt(l.slice(2), 16)) : String.fromCodePoint(parseInt(l.slice(1), 10)))
})

async function translateBatch(texts, target) {
  const res = await fetch(`https://translation.googleapis.com/language/translate/v2?key=${KEY}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ q: texts.map(protect), source: 'en', target, format: 'html' }),
  })
  if (!res.ok) throw new Error(`${res.status} ${await res.text()}`)
  const j = await res.json()
  return j.data.translations.map(t => unprotect(decode(t.translatedText)))
}

fs.mkdirSync(path.join(root, 'public/i18n'), { recursive: true })
for (const code of codes) {
  const file = path.join(root, `public/i18n/${code}.json`)
  const done = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {}
  const todo = entries.filter(([k]) => !(k in done))
  console.log(`${code}: ${todo.length} neue Einträge`)
  for (let i = 0; i < todo.length; i += 100) {
    const chunk = todo.slice(i, i + 100)
    const out = await translateBatch(chunk.map(([, v]) => v), GOOGLE[code] || code)
    chunk.forEach(([k], n) => { done[k] = out[n] })
  }
  fs.writeFileSync(file, JSON.stringify(done))
}
