// Ordnet erkannte Wörter den Zeilen eines Bekenntnisses zu. Ohne React und ohne Browser,
// damit es sich in Node prüfen lässt.
//
// Verfahren: eine Spur durch den Text. Für jedes Wort des Textes steht fest, wie gut eine Lesart
// ist, die dort endet. Weiterlesen kostet nichts, Auslassen etwas, Springen an eine andere Stelle
// viel. So bleibt die Spur bei Versprechern stehen, folgt aber, wenn jemand eine Zeile überspringt
// oder noch einmal von vorn beginnt.

const TITLE = /^§\s*/
// Häufige Wörter zusätzlich anbieten: Sonst presst die Erkennung jedes Gespräch in den Text des Bekenntnisses.
const FILLER = 'ja nein also und oder aber dann doch noch schon mal hier da dort was wer wie wo warum wenn weil dass das der die den dem des ein eine einen einem einer eines kein keine ich du er sie es wir ihr mich dich uns euch mir dir ihm ihnen mein dein sein unser euer bin bist ist sind seid war waren wird werden wurde habe hast hat haben hatte kann können muss müssen soll will möchte gehen gehe geht gegangen kommen kommt gekommen machen macht gemacht sagen sagt gesagt sehen sieht gesehen geben gibt gegeben heute morgen gestern abend tag woche jahr zeit mal hause arbeit leute kinder mann frau haus stadt welt menschen freunde familie mutter vater bruder schwester gott jesus herr danke bitte gut schön groß klein neu alt viel wenig mehr sehr ganz auch nur nicht nichts immer wieder jetzt nach vor mit ohne für gegen von zu zum zur bei aus auf in im an am um über unter durch zwischen bis seit ob als so wie man alle alles jeder etwas eins zwei drei vier fünf sechs sieben acht neun zehn hundert okay genau stimmt einfach wirklich vielleicht natürlich eigentlich zusammen'.split(' ')

export const words = text => String(text || '').normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ').filter(Boolean)
export const isTitle = line => line.bible_reference == null && TITLE.test(line.body || '')
export const plain = body => String(body || '').replace(TITLE, '')

// Wörter mit Anzeige-Text: „Herr,“ → { show: 'Herr,', key: 'herr' } (Satzzeichen ohne Wort hängen am vorigen).
export function tokens(body) {
  const out = []
  for (const part of plain(body).split(/\s+/).filter(Boolean)) {
    const keys = words(part)
    if (keys.length) out.push({ show: part, keys })
    else if (out.length) out[out.length - 1].show += ' ' + part
  }
  return out
}

// Was die Erkennung überhaupt hören darf.
export function creedPhrases(lines, title) {
  const list = [title, ...lines.map(l => plain(l.body))].map(x => words(x).join(' ')).filter(Boolean)
  return [...new Set([...list, ...FILLER, '[unk]'])]
}

const fold = w => w.replace(/ß/g, 'ss')
function near(a, b) {
  if (a === b) return 1
  a = fold(a); b = fold(b)
  if (a === b) return 1
  const n = Math.min(a.length, b.length)
  if (n < 4 || Math.abs(a.length - b.length) > 2) return 0
  let p = 0
  while (p < n && a[p] === b[p]) p++
  // „seine/seinen“, „geheilt/geheilte“: gleicher Stamm, andere Endung
  return p >= 4 && p >= Math.max(a.length, b.length) - 2 ? 0.7 : 0
}
const weight = w => 0.5 + Math.min(w.length, 8) / 8

const SKIP_MAX = 7     // so viele Wörter am Stück dürfen fehlen
const SKIP = 0.35      // je ausgelassenem Wort
const JUMP = 4         // Sprung an eine andere Stelle
const EXTRA = 0.25     // gesprochenes Wort, das nicht im Text steht
const NEED = 0.62      // Anteil einer Zeile, der erkannt sein muss

export function createMatcher(lines, { missing = [] } = {}) {
  const unknown = new Set(missing)
  const ref = [] // { w, line, tok, known, cum }
  const info = lines.map(l => ({ title: isTitle(l), sum: 0, first: -1, last: -1 }))
  let cum = 0
  lines.forEach((l, line) => tokens(l.body).forEach((t, tok) => t.keys.forEach(w => {
    const known = !unknown.has(w)
    const it = info[line]
    if (it.first < 0) it.first = ref.length
    it.last = ref.length
    if (known) it.sum += weight(w)
    // Überschriften und Wörter, die das Modell nicht kennt, darf man auslassen.
    if (known && !it.title) cum++
    ref.push({ w, line, tok, known, cum })
  })))
  const n = ref.length
  const START = n // Zustand vor dem ersten Wort
  const cumAt = j => (j === START ? 0 : ref[j].cum)

  // Zustand: Punktzahl und Spur (verkettete Liste) je Endstelle
  let base = { score: new Float64Array(n + 1).fill(-1e9), path: new Array(n + 1).fill(null) }
  base.score[START] = 0
  const done = new Map()   // Zeile → Sekunde, in der sie fertig war
  const begun = new Map()  // Zeile → Sekunde, in der sie begann
  const heard = new Set()  // erkannte Wörter (Index in ref)
  let here = START

  function step(st, { word, start, end }) {
    const score = new Float64Array(n + 1), path = st.path.slice()
    const quiet = word === '[unk]'
    let top = START
    for (let j = 0; j <= n; j++) {
      if (st.score[j] > st.score[top]) top = j
      score[j] = st.score[j] - (quiet ? 0.05 : EXTRA)
    }
    if (quiet) return { score, path }
    for (let j = 0; j < n; j++) {
      const q = near(ref[j].w, word)
      if (!q) continue
      let best = -1e9, from = null
      const look = i => {
        const gap = ref[j].cum - cumAt(i) - (ref[j].known && !info[ref[j].line].title ? 1 : 0)
        if (gap > SKIP_MAX) return false
        const s = st.score[i] - gap * SKIP
        if (s > best) { best = s; from = i }
        return true
      }
      let open = true
      for (let i = j - 1; i >= 0 && open; i--) open = look(i)
      if (open) look(START)
      if (st.score[top] - JUMP > best) { best = st.score[top] - JUMP; from = top }
      const s = best + weight(word) * q
      if (s > score[j]) { score[j] = s; path[j] = { j, start, end, prev: st.path[from] } }
    }
    // Nach langem Reden ohne Treffer nicht ins Bodenlose fallen, sonst fände die Spur nicht zurück.
    let max = -1e9
    for (let j = 0; j <= n; j++) max = Math.max(max, score[j])
    for (let j = 0; j <= n; j++) score[j] = Math.max(score[j] - max, -12)
    return { score, path }
  }

  function best(st) { let b = START; for (let j = 0; j <= n; j++) if (st.score[j] > st.score[b]) b = j; return b }

  // Wertet die beste Spur aus: Zeilen, die zu Ende gesprochen sind, und die Stelle, an der man ist.
  function read(st) {
    const end = best(st)
    const hits = new Map() // Zeile → [{ j, start, end }]
    let stop = false
    for (let p = st.path[end], k = 0; p && !stop; p = p.prev, k++) {
      const line = ref[p.j].line
      if (!hits.has(line)) hits.set(line, [])
      const list = hits.get(line)
      // Steht dieselbe Zeile weiter hinten schon in der Spur, ist das ein früherer Durchgang.
      if (list.some(h => h.j <= p.j)) { if (k > 60) stop = true; continue }
      list.push(p)
      if (k > 90) stop = true
    }
    here = end
    const now = end === START ? null : ref[end]
    const fresh = []
    const spoken = new Set()
    for (const [line, list] of hits) {
      const it = info[line]
      const got = list.reduce((a, h) => a + (ref[h.j].known ? weight(ref[h.j].w) : 0), 0) / (it.sum || 1)
      for (const h of list) spoken.add(h.j)
      const lastHit = Math.max(...list.map(h => h.j))
      let tail = it.last
      for (let k = 0; tail > it.first && (!ref[tail].known || k < 1); tail--) if (ref[tail].known) k++
      const over = lastHit >= tail || (now && now.line > line)
      if (got >= NEED && over) {
        const first = Math.min(...list.map(h => h.start)), last = Math.max(...list.map(h => h.end))
        if (!done.has(line)) fresh.push(line)
        done.set(line, last)
        if (!begun.has(line)) begun.set(line, first)
      }
    }
    return { fresh: fresh.sort((a, b) => a - b), spoken, line: now?.line ?? -1 }
  }

  return {
    done, begun, ref,
    // Ergebnis der Erkennung verarbeiten. Liefert neu fertige Zeilen und die gerade gesprochenen Wörter.
    push({ final, words: list }) {
      let st = base
      for (const w of list) if (w.word) st = step(st, w)
      const out = read(st)
      if (final) base = st
      for (const j of out.spoken) heard.add(j)
      return { ...out, at: here === START ? -1 : here }
    },
    // Von Hand weitergesprungen: dort weiterhören.
    moveTo(line) {
      const j = line > 0 ? info[line - 1].last : START
      base = { score: new Float64Array(n + 1).fill(-4), path: new Array(n + 1).fill(null) }
      base.score[j] = 0
    },
  }
}
