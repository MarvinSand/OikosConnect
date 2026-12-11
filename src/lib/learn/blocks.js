// Baustein-Format für eigene Lektionen: lesson.blocks = [{ id, type, ...felder }].
// Die Reihenfolge bestimmt der Ersteller frei; Blöcke vom Typ `page` teilen die
// Lektion in Seiten (= Schritte mit Fortschrittsleiste im Player).
// Antworten liegen in discover_progress.answers unter `b:<blockId>`.

export const newId = () => Math.random().toString(36).slice(2, 10)

const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '')
const arr = v => (Array.isArray(v) ? v : [])
export const ref = r => (r && r.book && r.chapter
  ? { book: String(r.book), chapter: Number(r.chapter), verseStart: r.verseStart ? Number(r.verseStart) : null, verseEnd: r.verseEnd ? Number(r.verseEnd) : null }
  : null)

// Reihenfolge = Reihenfolge in der Baustein-Auswahl
export const BLOCK_TYPES = [
  { type: 'page', label: 'Neue Seite', hint: 'Teilt die Lektion in Schritte' },
  { type: 'heading', label: 'Überschrift', hint: 'Gliedert eine Seite' },
  { type: 'text', label: 'Text', hint: 'Absatz, Geschichte, Erklärung' },
  { type: 'passage', label: 'Bibelstelle', hint: 'Mit Text in der gewählten Übersetzung' },
  { type: 'info', label: 'Info-Karte', hint: 'Hintergrund, „Gut zu wissen“' },
  { type: 'highlight', label: 'Kernsatz', hint: 'Hervorgehobener Aha-Satz' },
  { type: 'reveal', label: 'Aufdeck-Karte', hint: 'Frage – erst überlegen, dann aufdecken' },
  { type: 'quiz', label: 'Quizfrage', hint: 'Mehrere Antworten, eine richtig' },
  { type: 'question', label: 'Persönliche Frage', hint: 'Antwort sieht nur die lesende Person' },
  { type: 'memory', label: 'Merkvers', hint: 'Vers für die Woche' },
  { type: 'links', label: 'Zum Weiterlesen', hint: 'Mehrere Bibelstellen als Chips' },
  { type: 'steps', label: 'Schritte für die Woche', hint: 'Zum Auswählen und Abhaken' },
  { type: 'prayer', label: 'Gebet', hint: 'Zum Mitbeten' },
]

export function newBlock(type) {
  const id = newId()
  switch (type) {
    case 'page': return { id, type, title: '' }
    case 'passage': case 'memory': return { id, type, ref: null }
    case 'links': return { id, type, refs: [] }
    case 'info': return { id, type, title: '', text: '' }
    case 'reveal': return { id, type, q: '', a: '' }
    case 'quiz': return { id, type, q: '', options: ['', '', ''], correct: 0, explain: '' }
    case 'question': return { id, type, q: '' }
    case 'steps': return { id, type, options: [''], custom: true }
    default: return { id, type, text: '' }
  }
}

export function normalizeBlock(b) {
  if (!b || !BLOCK_TYPES.some(x => x.type === b.type)) return null
  const id = str(b.id, 40) || newId()
  switch (b.type) {
    case 'page': return { id, type: 'page', title: str(b.title, 120) }
    case 'passage': case 'memory': return { id, type: b.type, ref: ref(b.ref) }
    case 'links': return { id, type: 'links', refs: arr(b.refs).map(ref).filter(Boolean).slice(0, 20) }
    case 'info': return { id, type: 'info', title: str(b.title, 120), text: str(b.text, 3000) }
    case 'reveal': return { id, type: 'reveal', q: str(b.q, 500), a: str(b.a, 3000) }
    case 'quiz': {
      const options = arr(b.options).map(o => str(o, 200)).slice(0, 6)
      return { id, type: 'quiz', q: str(b.q, 500), options, correct: Math.min(Math.max(Number(b.correct) || 0, 0), Math.max(options.length - 1, 0)), explain: str(b.explain, 1000) }
    }
    case 'question': return { id, type: 'question', q: str(b.q, 500) }
    case 'steps': return { id, type: 'steps', options: arr(b.options).map(o => str(o, 500)).slice(0, 12), custom: b.custom !== false }
    default: return { id, type: b.type, text: str(b.text, b.type === 'heading' ? 200 : 6000) }
  }
}

// Ist der Block inhaltlich leer? (Leere Blöcke zeigt der Player nicht.)
export function isEmptyBlock(b) {
  switch (b.type) {
    case 'page': return false
    case 'passage': case 'memory': return !b.ref
    case 'links': return !b.refs.length
    case 'info': return !b.text.trim() && !b.title.trim()
    case 'reveal': case 'question': return !b.q.trim()
    case 'quiz': return !b.q.trim() || b.options.filter(o => o.trim()).length < 2
    case 'steps': return !b.options.some(o => o.trim()) && !b.custom
    default: return !b.text.trim()
  }
}

// Für Speichern/Anzeige: leere Felder entfernen
export function cleanBlock(b) {
  if (b.type === 'quiz') {
    const keep = b.options.map((o, i) => [o.trim(), i]).filter(([o]) => o)
    const correct = Math.max(0, keep.findIndex(([, i]) => i === b.correct))
    return { ...b, options: keep.map(([o]) => o), correct }
  }
  if (b.type === 'steps') return { ...b, options: b.options.map(o => o.trim()).filter(Boolean) }
  return b
}

// Altes Abschnitts-Format (Einstieg/Lesen/Kopf/Aha/Herz/Hand/Gebet) → Blöcke
export function legacyToBlocks(l) {
  const out = []
  const page = title => out.push({ id: newId(), type: 'page', title })
  if (l.hook) out.push({ id: newId(), type: 'text', text: l.hook })
  if (l.goal) out.push({ id: newId(), type: 'info', title: 'Darum geht’s', text: l.goal })
  const read = arr(l.read), context = arr(l.context)
  if (read.length || context.length) {
    page('Lies den Text')
    read.forEach(r => out.push({ id: newId(), type: 'passage', ref: r }))
    context.forEach(c => out.push({ id: newId(), type: 'info', title: 'Gut zu wissen', text: c }))
  }
  const head = arr(l.head), quizzes = arr(l.quizzes).length ? arr(l.quizzes) : l.quiz ? [l.quiz] : []
  if (head.length || quizzes.length) {
    page('Kopf: Verstehen')
    head.forEach(h => out.push({ id: newId(), type: 'reveal', q: h.q || '', a: h.a || '' }))
    quizzes.forEach(q => out.push({ id: newId(), type: 'quiz', q: q.q || '', options: arr(q.options), correct: q.correct || 0, explain: q.explain || '' }))
  }
  if (l.aha || l.memory || arr(l.more).length) {
    page('Der Aha-Moment')
    if (l.aha) out.push({ id: newId(), type: 'highlight', text: l.aha })
    if (l.memory) out.push({ id: newId(), type: 'memory', ref: l.memory })
    if (arr(l.more).length) out.push({ id: newId(), type: 'links', refs: l.more })
  }
  if (arr(l.heart).length) {
    page('Herz: Fühlen')
    l.heart.forEach(q => out.push({ id: newId(), type: 'question', q }))
  }
  if (arr(l.hand).length) {
    page('Hand: Tun')
    out.push({ id: newId(), type: 'steps', options: l.hand, custom: true })
  }
  if (l.prayer) {
    page('Gebet')
    out.push({ id: newId(), type: 'prayer', text: l.prayer })
  }
  return out
}

// Blöcke → Seiten. Die erste Seite trägt Titel/Kurzbeschreibung der Lektion.
export function splitPages(blocks) {
  const pages = [{ title: '', blocks: [], first: true }]
  for (const b of blocks) {
    if (b.type === 'page') {
      const cur = pages[pages.length - 1]
      // Seitenumbruch direkt am Anfang/doppelt → nur Titel übernehmen
      if (!cur.blocks.length && !cur.title) cur.title = b.title
      else pages.push({ title: b.title, blocks: [] })
    } else if (!isEmptyBlock(b)) {
      pages[pages.length - 1].blocks.push(cleanBlock(b))
    }
  }
  // Leere Seiten (nur Titel) am Ende/zwischendrin weglassen, die erste bleibt
  return pages.filter(p => p.first || p.blocks.length)
}

// Alle Schritt-Vorschläge einer Block-Lektion
export const blockStepOptions = lesson => arr(lesson.blocks).filter(b => b.type === 'steps').flatMap(b => b.options.filter(o => o.trim()))
