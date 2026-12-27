import {
  LAND, LAND_EU, BORDERS, COASTS, BORDERS_EU, COASTS_EU,
} from './worldGeo'

// Entpackte Geodaten für die Weltkugeln (Landingpage, Live-Gebet)
const D2R = Math.PI / 180

// ── Geodaten entpacken ────────────────────────────────────────────────
export function toXYZ(lat, lon) {
  const p = lat * D2R
  const l = lon * D2R
  return [Math.cos(p) * Math.sin(l), Math.sin(p), Math.cos(p) * Math.cos(l)]
}

const inEuWindow = (lat, lon) => lat >= 30 && lat <= 66 && lon >= -15 && lon <= 40

// Zeilenweise gepackte Punktraster → xyz + Ton (Länderfärbung) + „liegt im Europa-Fenster“
function decodeLand(arr) {
  const pts = []
  let i = 0
  while (i < arr.length) {
    const lat = arr[i++] / 10
    const n = arr[i++]
    let lon = -1800
    for (let k = 0; k < n; k++) {
      const v = arr[i++]
      lon += v >> 2
      pts.push([lat, lon / 10, v & 3])
    }
  }
  pts.sort((a, b) => a[2] - b[2])
  const xyz = new Float32Array(pts.length * 3)
  const tone = new Uint8Array(pts.length)
  const eu = new Uint8Array(pts.length)
  pts.forEach(([lat, lon, t], j) => {
    xyz.set(toXYZ(lat, lon), j * 3)
    tone[j] = t
    eu[j] = inEuWindow(lat, lon) ? 1 : 0
  })
  return { xyz, tone, eu, n: pts.length }
}

// Delta-codierte Polylinien (0,05°) → xyz-Puffer + Startindizes
function decodeLines(lines) {
  let total = 0
  lines.forEach(l => { total += l.length / 2 })
  const xyz = new Float32Array(total * 3)
  const win = new Uint8Array(total)
  const starts = []
  let c = 0
  lines.forEach(l => {
    starts.push(c)
    let lat = 0
    let lon = 0
    for (let i = 0; i < l.length; i += 2) {
      lat += l[i]
      lon += l[i + 1]
      const la = lat / 20, lo = lon / 20
      xyz.set(toXYZ(la, lo), c * 3)
      win[c] = inEuWindow(la, lo) ? 1 : 0
      c++
    }
  })
  starts.push(c)
  return { xyz, win, starts }
}

export const LAND_W = decodeLand(LAND)
export const LAND_E = decodeLand(LAND_EU)
export const LINES = {
  coast: decodeLines(COASTS),
  border: decodeLines(BORDERS),
  coastEu: decodeLines(COASTS_EU),
  borderEu: decodeLines(BORDERS_EU),
}
