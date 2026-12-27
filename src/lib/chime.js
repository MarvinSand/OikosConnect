// Leiser Glockenton (Web Audio, keine Datei). Auf dem iPhone schweigt er mit dem Stummschalter.
let ctx = null
export function chime(volume = 0.07) {
  try {
    ctx ||= new (window.AudioContext || window.webkitAudioContext)()
    if (ctx.state === 'suspended') ctx.resume()
    const t = ctx.currentTime
    ;[[1, 1, 3.2], [2.005, 0.42, 2.2], [3.01, 0.2, 1.4], [4.17, 0.1, 0.8]].forEach(([ratio, level, len]) => {
      const osc = ctx.createOscillator(); const gain = ctx.createGain()
      osc.frequency.value = 523.25 * ratio
      gain.gain.setValueAtTime(0, t); gain.gain.linearRampToValueAtTime(volume * level, t + 0.012); gain.gain.exponentialRampToValueAtTime(0.0001, t + len)
      osc.connect(gain).connect(ctx.destination); osc.start(t); osc.stop(t + len + 0.05)
    })
  } catch { /* Ton ist nur ein Extra */ }
}
