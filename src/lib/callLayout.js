// Kachel-Layout im Live-Call. Kacheln sind IMMER 16:9 (auch am Handy) und werden nie beschnitten.
// Regel: Wird die Bibel klein gezogen (viel Platz), sind viele Personen sichtbar; wird sie groß
// (wenig Platz), werden weniger Personen gezeigt – dafür bleiben die Kacheln so groß, dass man
// die Leute klar erkennt. Alle übrigen Personen sind per Pfeil/Wischen auf weiteren Seiten.

export const TILE_ASPECT = 16 / 9
export const TILE_GAP = 10
export const PAGER_W = 88 // Platz für die Pfeile links/rechts, sobald geblättert wird
export const PAGER_H = 20 // Platz für „1 / 3“ unten

// Beste Anordnung von k Kacheln (16:9) in W×H: so groß wie möglich.
export function fitGrid(k, W, H, gap = TILE_GAP) {
  let best = { cols: 1, rows: k, tw: 0 }
  for (let cols = 1; cols <= k; cols++) {
    const rows = Math.ceil(k / cols)
    const cw = (W - gap * (cols - 1)) / cols
    const ch = (H - gap * (rows - 1)) / rows
    const tw = Math.min(cw, ch * TILE_ASPECT)
    if (tw > best.tw) best = { cols, rows, tw }
  }
  return best
}

// Kleinste Kachelbreite, die noch als „klar erkennbar“ gilt (Handy kleiner als Desktop).
export const minTileWidth = W => (W < 600 ? 160 : W < 1000 ? 220 : 260)

// Wie viele Personen passen mit Mindestgröße gleichzeitig? (immer ≥ 1)
function bestCount(n, W, H, minTw) {
  let best = { k: 1, ...fitGrid(1, W, H) }
  for (let k = 2; k <= n; k++) {
    const f = fitGrid(k, W, H)
    if (f.tw < minTw) break // mit mehr Kacheln wird es nur kleiner
    best = { k, ...f }
  }
  return best
}

// → { per, pages, paged, cols, rows, tw, th }
export function planTiles(n, W, H) {
  W = Math.max(W, 1); H = Math.max(H, 1)
  n = Math.max(n, 1)
  const minTw = minTileWidth(W)
  let p = bestCount(n, W, H, minTw)
  let paged = p.k < n
  if (paged) p = bestCount(n, W - (W < 600 ? 0 : PAGER_W), H - PAGER_H, minTw) // Handy: Pfeile liegen über den Kacheln, gewischt wird sowieso
  paged = p.k < n
  const tw = Math.floor(p.tw)
  return { per: p.k, pages: Math.ceil(n / p.k), paged, cols: p.cols, rows: p.rows, tw, th: Math.floor(tw / TILE_ASPECT) }
}
