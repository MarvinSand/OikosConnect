import { useRef, useState, useCallback, useEffect } from 'react'
import { getStream, createRecorder, MAX_AUDIO_SEC } from '../lib/media'
import { toPeaks } from '../lib/waveform'

const LEVEL_MS = 60 // Abstand der Pegel-Messungen (= ein Balken der Live-Wellenform)

// Sprachaufnahme à la WhatsApp. state: idle | recording | review
// start() beginnt, finish() beendet → { blob, duration, peaks }, cancel() verwirft.
// `levelsRef.current` sammelt laufend Pegel (0–1) für die Live-Wellenform.
export function useVoiceRecorder({ onAutoStop, maxSec = MAX_AUDIO_SEC } = {}) {
  const [state, setState] = useState('idle')
  const [secs, setSecs] = useState(0)
  const [result, setResult] = useState(null) // { blob, url, duration, peaks } im Review
  const recRef = useRef(null)
  const streamRef = useRef(null)
  const chunksRef = useRef([])
  const startRef = useRef(0)
  const timerRef = useRef(null)
  const resolveRef = useRef(null)
  const runRef = useRef(0) // zählt Starts/Abbrüche: verspätete Mikrofon-Freigaben werden so erkannt
  const levelsRef = useRef([])
  const meterRef = useRef(null)

  const stopMeter = useCallback(() => {
    if (!meterRef.current) return
    clearInterval(meterRef.current.timer)
    meterRef.current.ctx.close?.().catch?.(() => {})
    meterRef.current = null
  }, [])

  const startMeter = useCallback((stream) => {
    levelsRef.current = []
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext
      const ctx = new Ctx()
      ctx.resume?.().catch?.(() => {})
      const analyser = ctx.createAnalyser()
      analyser.fftSize = 1024
      ctx.createMediaStreamSource(stream).connect(analyser)
      const buf = new Uint8Array(analyser.fftSize)
      const timer = setInterval(() => {
        analyser.getByteTimeDomainData(buf)
        let sum = 0
        for (let i = 0; i < buf.length; i++) { const v = (buf[i] - 128) / 128; sum += v * v }
        levelsRef.current.push(Math.min(1, Math.sqrt(sum / buf.length) * 3.2))
      }, LEVEL_MS)
      meterRef.current = { ctx, timer }
    } catch { /* ohne Pegel läuft die Aufnahme trotzdem */ }
  }, [])

  const cleanup = useCallback(() => {
    clearInterval(timerRef.current)
    stopMeter()
    streamRef.current?.getTracks().forEach(t => t.stop())
    streamRef.current = null
  }, [stopMeter])

  useEffect(() => () => {
    runRef.current++
    const rec = recRef.current
    try { if (rec && rec.state !== 'inactive') { rec.onstop = null; rec.stop() } } catch {}
    cleanup()
  }, [cleanup])
  useEffect(() => () => { if (result?.url) URL.revokeObjectURL(result.url) }, [result])

  // → 'ok' | 'cancelled' (währenddessen verworfen) | 'denied' (kein Mikrofon)
  const start = useCallback(async () => {
    const run = ++runRef.current
    try {
      const stream = await getStream('audio')
      if (run !== runRef.current) { stream.getTracks().forEach(t => t.stop()); return 'cancelled' }
      streamRef.current = stream
      const rec = createRecorder(stream, 'audio')
      recRef.current = rec
      chunksRef.current = []
      rec.ondataavailable = e => { if (e.data?.size) chunksRef.current.push(e.data) }
      rec.onstop = () => {
        const duration = Math.min((Date.now() - startRef.current) / 1000, maxSec)
        const blob = new Blob(chunksRef.current, { type: rec.mimeType || 'audio/mp4' })
        const peaks = toPeaks(levelsRef.current)
        cleanup()
        resolveRef.current?.({ blob, duration, peaks })
        resolveRef.current = null
      }
      rec.start(1000)
      startRef.current = Date.now()
      startMeter(stream)
      setSecs(0); setResult(null); setState('recording')
      timerRef.current = setInterval(() => {
        const s = (Date.now() - startRef.current) / 1000
        setSecs(s)
        if (s >= maxSec) { clearInterval(timerRef.current); finishToReview(); onAutoStop?.() }
      }, 200)
      return 'ok'
    } catch {
      if (run !== runRef.current) return 'cancelled'
      cleanup(); setState('idle')
      return 'denied'
    }
  }, [cleanup, startMeter, maxSec]) // eslint-disable-line

  // Aufnahme stoppen, Ergebnis zurückgeben (kein State-Wechsel)
  const stop = useCallback(() => new Promise(resolve => {
    const rec = recRef.current
    if (!rec || rec.state === 'inactive') { resolve(null); return }
    resolveRef.current = resolve
    try { rec.stop() } catch { resolve(null) }
  }), [])

  // Pause-Knopf: stoppen und zum Anhören bereitstellen
  const finishToReview = useCallback(async () => {
    const r = await stop()
    if (!r) return
    setResult({ ...r, url: URL.createObjectURL(r.blob) })
    setState('review')
  }, [stop])

  // Loslassen → direkt fertig (zum Senden)
  const finish = useCallback(async () => {
    const r = await stop()
    setState('idle'); setSecs(0)
    return r
  }, [stop])

  const cancel = useCallback(() => {
    runRef.current++
    const rec = recRef.current
    resolveRef.current = null
    try { if (rec && rec.state !== 'inactive') { rec.onstop = null; rec.stop() } } catch {}
    cleanup(); setResult(null); setSecs(0); setState('idle')
  }, [cleanup])

  const takeResult = useCallback(() => {
    const r = result
    setResult(null); setState('idle'); setSecs(0)
    return r && { blob: r.blob, duration: r.duration, peaks: r.peaks }
  }, [result])

  return { state, secs, result, levelsRef, start, finish, finishToReview, cancel, takeResult }
}
