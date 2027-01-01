// Aufnahmen aus Chrome/Android kennen ihre Länge nicht (WebM ohne Kopfdaten) und
// lassen sich erst spulen, nachdem einmal ans Ende gesprungen wurde.
// `fixing.current` ist so lange true (Anzeige dann nicht mitlaufen lassen).
export function seekAudio(el, sec, fixing = {}) {
  const go = () => { el.currentTime = Math.min(sec, Math.max(0, el.duration - 0.05)) }
  if (isFinite(el.duration)) { go(); return }
  const wasPlaying = !el.paused
  fixing.current = true
  el.pause()
  const done = () => {
    if (!isFinite(el.duration)) return
    el.removeEventListener('durationchange', done)
    fixing.current = false
    go()
    if (wasPlaying) el.play().catch(() => {})
  }
  el.addEventListener('durationchange', done)
  el.currentTime = 1e101
}
