// ─── Kommentare als Gespräch ordnen (Beiträge und Gebete) ───
// Kommentare kommen als flache Liste mit `parent_id`.

/** Kommentar samt allen Antworten darunter entfernen (so löscht auch die Datenbank). */
export function withoutThread(list, id, parentKey = 'parent_id') {
  const gone = new Set([id])
  for (let size = 0; size !== gone.size;) {
    size = gone.size
    for (const c of list) if (gone.has(c[parentKey])) gone.add(c.id)
  }
  return list.filter(c => !gone.has(c.id))
}

/** Alle Antworten unter einem Kommentar, in Lesereihenfolge: jede direkt unter dem, worauf sie antwortet. */
export function repliesBelow(list, id) {
  return list.filter(c => c.parent_id === id).flatMap(c => [c, ...repliesBelow(list, c.id)])
}

/** Der Weg vom obersten Kommentar bis vor diesen. */
export function ancestorsOf(list, comment) {
  const parent = comment?.parent_id && list.find(c => c.id === comment.parent_id)
  return parent ? [...ancestorsOf(list, parent), parent] : []
}

/** Oberste Kommentare. Antworten auf Unsichtbares (z. B. „nur Ersteller“) stehen für sich. */
export function topLevel(list) {
  const ids = new Set(list.map(c => c.id))
  return list.filter(c => !ids.has(c.parent_id))
}
