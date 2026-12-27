// Ziele aus fremden Daten (Benachrichtigung, Push, gemerkter Link) nur öffnen, wenn sie
// innerhalb der App liegen: „//host“, „/\host“ und alles mit Backslash oder Leerzeichen
// könnten auf eine fremde Adresse führen.
export function safePath(value, fallback = null) {
  return typeof value === 'string' && /^\/(?![/\\])[^\s\\]*$/.test(value) ? value : fallback
}
