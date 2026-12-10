import { useRef, useState, useCallback, useEffect } from 'react'
import { getStream, createRecorder, MAX_AUDIO_SEC } from '../lib/media'

// Sprachaufnahme à la WhatsApp. state: idle | recording | review
// start() beginnt, finish() beendet → { blob, duration }, cancel() verwirft.
export function useVoiceRecorder({ onAutoStop } = {}) {
  const [state, setState] = useState('idle')
  const [secs, setSecs] = useState(0)
  const [result, setResult] = useState(null) // { blob, url, duration } im Review
  const recRef = useRef(null)
  const streamRef = useRef(null)
  const chunksRef = useRef([])
  const startRef = useRef(0)
  const timerRef = useRef(null)
  const resolveRef = useRef(null)
  const abortRef = useRef(false)

  const cleanup = useCallback(() => {
    clearInterval(timerRef.current)
    streamRef.current?.getTracks().forEach(t => t.stop())
    streamRef.current = null
  }, [])

  useEffect(() => () => { abortRef.current = true; cleanup() }, [cleanup])
  useEffect(() => () => { if (result?.url) URL.revokeObjectURL(result.url) }, [result])

  const start = useCallback(async () => {
    abortRef.current = false
    try {
      const stream = await getStream('audio')
      if (abortRef.current) { stream.getTracks().forEach(t => t.stop()); return false }
      streamRef.current = stream
      const rec = createRecorder(stream, 'audio')
      recRef.current = rec
      chunksRef.current = []
      rec.ondataavailable = e => { if (e.data?.size) chunksRef.current.push(e.data) }
      rec.onstop = () => {
        const duration = Math.min((Date.now() - startRef.current) / 1000, MAX_AUDIO_SEC)
        const blob = new Blob(chunksRef.current, { type: rec.mimeType || 'audio/mp4' })
        cleanup()
        resolveRef.current?.({ blob, duration })
        resolveRef.current = null
      }
      rec.start(1000)
      startRef.current = Date.now()
      setSecs(0); setResult(null); setState('recording')
      timerRef.current = setInterval(() => {
        const s = (Date.now() - startRef.current) / 1000
        setSecs(s)
        if (s >= MAX_AUDIO_SEC) { finishToReview(); onAutoStop?.() }
      }, 200)
      return true
    } catch {
      cleanup(); setState('idle')
      return false
    }
  }, [cleanup]) // eslint-disable-line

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
    if (!r) { setState('idle'); return }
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
    abortRef.current = true
    const rec = recRef.current
    resolveRef.current = null
    try { if (rec && rec.state !== 'inactive') { rec.onstop = null; rec.stop() } } catch {}
    cleanup(); setResult(null); setSecs(0); setState('idle')
  }, [cleanup])

  const takeResult = useCallback(() => {
    const r = result
    setResult(null); setState('idle'); setSecs(0)
    return r
  }, [result])

  return { state, secs, result, start, finish, finishToReview, cancel, takeResult }
}
