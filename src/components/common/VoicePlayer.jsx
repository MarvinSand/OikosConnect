import { useCallback, useEffect, useRef, useState } from 'react'
import { Play, Pause, Mic } from 'lucide-react'
import { fmtDuration } from '../../lib/media'
import { cachedPeaks, loadPeaks, placeholderPeaks } from '../../lib/waveform'
import { haptic } from '../../lib/haptics'
import { useT, getLocale } from '../../i18n'
import { Waveform } from './Waveform'

export const RATE_KEY = 'oikos-voice-rate'
export const RATES = [1, 1.5, 2]
export function readRate() { const r = Number(localStorage.getItem(RATE_KEY)); return RATES.includes(r) ? r : 1 }

// Echte Wellenform laden, sobald der Player in Sicht kommt; bis dahin Ersatzform.
function usePeaks(src, given, rootRef) {
  const [peaks, setPeaks] = useState(() => given || cachedPeaks(src) || placeholderPeaks(src))
  useEffect(() => {
    if (given) { setPeaks(given); return }
    const hit = cachedPeaks(src)
    if (hit) { setPeaks(hit); return }
    if (!src || navigator.connection?.saveData) return
    let off = false
    const load = () => loadPeaks(src).then(p => { if (p && !off) setPeaks(p) })
    if (typeof IntersectionObserver === 'undefined' || !rootRef.current) { load(); return () => { off = true } }
    const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { io.disconnect(); load() } })
    io.observe(rootRef.current)
    return () => { off = true; io.disconnect() }
  }, [src, given, rootRef])
  return peaks
}

// Sprachnachricht abspielen (Chat, Kommentare, Feed): Wellenform zum Antippen und
// Ziehen, Tempo 1×/1,5×/2×. `avatar` = Profilbild mit Mikrofon wie bei WhatsApp,
// `mirror` stellt es nach links (eigene Nachricht). `footer` steht rechts unter der
// Wellenform (Uhrzeit im Chat). `chain`: danach läuft die direkt folgende weiter.
export default function VoicePlayer({ src, duration, peaks: givenPeaks = null, avatar = null, mirror = false, footer = null, chain = false, maxWidth = 280, color = 'var(--color-accent-dark)' }) {
  const { t } = useT()
  const audioRef = useRef(null)
  const rootRef = useRef(null)
  const waveRef = useRef(null)
  const pendingRef = useRef(null) // gewünschte Position, bevor die Datei geladen ist
  const fixingRef = useRef(false)
  const dragRef = useRef(false)
  const [playing, setPlaying] = useState(false)
  const [started, setStarted] = useState(false)
  const [pos, setPos] = useState(0)
  const [dur, setDur] = useState(duration || 0)
  const [rate, setRate] = useState(readRate)
  const [failed, setFailed] = useState(false)
  const peaks = usePeaks(src, givenPeaks, rootRef)
  const total = duration || dur

  const paint = useCallback((sec) => {
    waveRef.current?.style.setProperty('--p', `${total ? Math.min(100, (sec / total) * 100) : 0}%`)
  }, [total])

  useEffect(() => {
    if (!playing) return
    let raf
    const tick = () => {
      if (!dragRef.current && !fixingRef.current && audioRef.current) paint(audioRef.current.currentTime)
      raf = requestAnimationFrame(tick)
    }
    tick()
    return () => cancelAnimationFrame(raf)
  }, [playing, paint])
  useEffect(() => { const el = audioRef.current; return () => el?.pause?.() }, [])

  function play() {
    const el = audioRef.current
    if (!el) return
    document.querySelectorAll('audio[data-oikos-media],video[data-oikos-media]').forEach(m => { if (m !== el) m.pause() })
    el.playbackRate = el.defaultPlaybackRate = readRate()
    setRate(readRate()); setStarted(true); setFailed(false)
    el.play().catch(e => { if (e?.name !== 'AbortError' && e?.name !== 'NotAllowedError') setFailed(true) })
  }
  function toggle() {
    const el = audioRef.current
    if (!el) return
    haptic('light')
    if (el.paused) play(); else el.pause()
  }

  // Aufnahmen aus Chrome/Android kennen ihre Länge nicht (WebM ohne Kopfdaten) und
  // lassen sich erst spulen, nachdem einmal ans Ende gesprungen wurde.
  function applySeek(sec) {
    const el = audioRef.current
    if (isFinite(el.duration)) { el.currentTime = Math.min(sec, Math.max(0, el.duration - 0.05)); return }
    const wasPlaying = !el.paused
    fixingRef.current = true
    el.pause()
    const done = () => {
      if (!isFinite(el.duration)) return
      el.removeEventListener('durationchange', done)
      fixingRef.current = false
      el.currentTime = Math.min(sec, Math.max(0, el.duration - 0.05))
      if (wasPlaying) el.play().catch(() => {})
    }
    el.addEventListener('durationchange', done)
    el.currentTime = 1e101
  }
  function seek(sec) {
    const el = audioRef.current
    if (!el) return
    setStarted(true); setPos(sec); paint(sec)
    if (el.readyState >= 1) applySeek(sec)
    else { pendingRef.current = sec; el.preload = 'metadata'; el.load() }
  }
  const secAt = e => {
    const r = waveRef.current.getBoundingClientRect()
    return Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * total
  }

  function cycleRate(e) {
    e.stopPropagation()
    const next = RATES[(RATES.indexOf(rate) + 1) % RATES.length]
    haptic('light')
    setRate(next)
    try { localStorage.setItem(RATE_KEY, String(next)) } catch {}
    const el = audioRef.current
    if (el) el.playbackRate = el.defaultPlaybackRate = next
  }

  function onEnded() {
    if (fixingRef.current) return
    setPlaying(false); setStarted(false); setPos(0); paint(0)
    const el = audioRef.current
    el.currentTime = 0
    if (chain) {
      const row = el.closest('[data-chat-row]')
      row?.nextElementSibling?.querySelector?.('audio[data-voice-chain]')?.dispatchEvent(new Event('oikos-play'))
    }
  }
  useEffect(() => {
    const el = audioRef.current
    if (!el || !chain) return
    el.addEventListener('oikos-play', play)
    return () => el.removeEventListener('oikos-play', play)
  }, [chain]) // eslint-disable-line

  if (!src) return null
  const muted = 'var(--color-wave-muted)'
  const stop = e => e.stopPropagation()

  // Rechts bzw. links: Profilbild mit Mikrofon, beim Abspielen der Tempo-Knopf
  const side = started ? (
    <button onClick={cycleRate} aria-label={t('Tempo')} className="voice-rate"
      style={{ minWidth: 42, height: 26, padding: '0 8px', borderRadius: 999, border: 'none', cursor: 'pointer', flexShrink: 0, backgroundColor: 'var(--color-wave-pill)', color: 'inherit', fontSize: 12, fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
      {rate.toLocaleString(getLocale())}×
    </button>
  ) : avatar ? (
    <span style={{ position: 'relative', width: 42, height: 42, flexShrink: 0, display: 'flex' }}>
      {avatar}
      <span style={{ position: 'absolute', bottom: -2, [mirror ? 'right' : 'left']: -4, width: 18, height: 18, borderRadius: '50%', backgroundColor: color, color: 'var(--color-on-accent-dark)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <Mic size={11} strokeWidth={2.6} />
      </span>
    </span>
  ) : null

  return (
    <div ref={rootRef} className="voice-player" style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', minWidth: 0, maxWidth, color: 'inherit' }}>
      <audio ref={audioRef} src={src} preload="none" data-oikos-media="1" {...(chain ? { 'data-voice-chain': '1' } : {})}
        onPlay={() => setPlaying(true)}
        onPause={() => { if (!fixingRef.current) setPlaying(false) }}
        onEnded={onEnded}
        onError={() => { if (started) setFailed(true) }}
        onTimeUpdate={e => { if (!fixingRef.current && !dragRef.current) setPos(e.currentTarget.currentTime) }}
        onLoadedMetadata={e => {
          const d = e.currentTarget.duration
          if (isFinite(d) && d > 0 && !duration) setDur(d)
          if (pendingRef.current != null) { const s = pendingRef.current; pendingRef.current = null; applySeek(s) }
        }} />
      {mirror && side}
      <button onClick={e => { e.stopPropagation(); toggle() }} aria-label={playing ? t('Pause') : t('Abspielen')}
        style={{ width: 40, height: 40, borderRadius: '50%', border: 'none', cursor: 'pointer', flexShrink: 0, backgroundColor: color, color: 'var(--color-on-accent-dark)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        {playing ? <Pause size={18} fill="currentColor" strokeWidth={0} /> : <Play size={18} fill="currentColor" strokeWidth={0} style={{ marginLeft: 2 }} />}
      </button>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div
          role="slider" tabIndex={0} aria-label={t('Position')} aria-valuemin={0} aria-valuemax={Math.round(total)} aria-valuenow={Math.round(pos)} aria-valuetext={fmtDuration(pos)}
          data-no-pager-swipe="" data-no-swipe-back="" data-no-sheet-drag=""
          onTouchStart={stop} onClick={stop}
          onKeyDown={e => {
            if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
            e.preventDefault(); seek(Math.min(total, Math.max(0, pos + (e.key === 'ArrowRight' ? 5 : -5))))
          }}
          onPointerDown={e => { if (!total) return; e.currentTarget.setPointerCapture?.(e.pointerId); dragRef.current = true; const s = secAt(e); setPos(s); paint(s) }}
          onPointerMove={e => { if (!dragRef.current) return; const s = secAt(e); setPos(s); paint(s) }}
          onPointerUp={e => { if (!dragRef.current) return; dragRef.current = false; seek(secAt(e)) }}
          onPointerCancel={() => { dragRef.current = false; paint(audioRef.current?.currentTime || 0) }}
          style={{ padding: '6px 0 4px', cursor: 'pointer', touchAction: 'pan-y' }}
        >
          <Waveform ref={waveRef} peaks={peaks} color={color} muted={muted} height={26} />
        </div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, fontSize: 11, lineHeight: '14px', opacity: 0.75, fontVariantNumeric: 'tabular-nums' }}>
          <span>{failed ? t('Nicht abspielbar') : fmtDuration(started ? pos : total)}</span>
          {footer}
        </div>
      </div>
      {!mirror && side}
    </div>
  )
}
