import { useCallback, useEffect, useRef, useState } from 'react'
import { getStream, createRecorder, mediaSupported, MAX_CREED_AUDIO_SEC } from '../lib/media'
import { creedPhrases, createMatcher } from '../lib/speech/creedMatch'
import { pauseWorshipForRecording } from '../lib/worship'

const EARLY = 8 * 40 // Blöcke zu 1/8 s, also 40 s

// Hört beim lauten Bekennen zu: Mikrofon → Erkennung auf dem Gerät → welche Zeile ist gesprochen.
// state: off | loading | on | paused | error   error: mic | model
// start({ keep }) muss direkt aus einem Tipp heraus aufgerufen werden (iPhone).
// Aufgenommen wird nur mit keep, und auch dann bleibt die Aufnahme im Gerät, bis man sie speichert.
export function useCreedListener({ lines, title, onUpdate }) {
  const [state, setState] = useState('off')
  const [error, setError] = useState(null)
  const [progress, setProgress] = useState(null) // { value, stored }
  const [recording, setRecording] = useState(false)
  const level = useRef(0)
  const r = useRef({}).current // stream, ctx, listener, matcher, rec, chunks, fed, recAt, run
  const update = useRef(onUpdate); update.current = onUpdate

  const teardown = useCallback(() => {
    r.run = (r.run || 0) + 1
    try { r.node?.disconnect(); r.src?.disconnect() } catch { /* schon getrennt */ }
    r.listener?.close(); r.listener = null
    r.stream?.getTracks().forEach(t => { t.onended = null; t.stop() }); r.stream = null
    r.ctx?.close?.().catch(() => {}); r.ctx = null
    r.music?.(); r.music = null
    level.current = 0
  }, [r])

  const pause = useCallback(() => {
    if (!r.ctx || r.held) return
    r.held = true
    r.ctx.suspend?.().catch(() => {})
    r.stream?.getTracks().forEach(t => { t.enabled = false })
    try { if (r.rec?.state === 'recording') r.rec.pause() } catch { /* ohne Aufnahme */ }
    level.current = 0
    setState('paused')
  }, [r])

  // Mikrofon an die Erkennung hängen (beim Start und wenn das System es weggenommen hatte)
  const connect = useCallback(async run => {
    const ctx = r.ctx
    const feed = data => {
      if (r.held || run !== r.run) return
      let sum = 0
      for (let i = 0; i < data.length; i += 4) sum += data[i] * data[i]
      level.current = Math.min(1, Math.sqrt(sum / (data.length / 4)) * 5)
      r.fed += data.length / ctx.sampleRate
      // Wer schon spricht, während das Modell noch lädt, geht nicht verloren
      if (r.listener) r.listener.feed(data)
      else { r.early.push(data); if (r.early.length > EARLY) { r.skipped += r.early.shift().length / ctx.sampleRate } }
    }
    r.src = ctx.createMediaStreamSource(r.stream)
    if (ctx.audioWorklet) {
      await ctx.audioWorklet.addModule('/speech/mic.js')
      if (run !== r.run) return
      r.node = new AudioWorkletNode(ctx, 'oikos-mic', { numberOfOutputs: 1 })
      r.node.port.onmessage = e => feed(e.data)
    } else {
      r.node = ctx.createScriptProcessor(4096, 1, 1)
      r.node.onaudioprocess = e => feed(e.inputBuffer.getChannelData(0).slice())
    }
    r.src.connect(r.node)
    r.node.connect(ctx.destination) // gibt nur Stille aus, hält den Ablauf aber in Gang
    r.stream.getTracks().forEach(t => { t.onended = () => { r.lost = true; pause() } })
  }, [r, pause])

  const startRecorder = useCallback(() => {
    const chunks = r.chunks = [] // eigene Liste je Aufnahme: Nach „Von vorn“ liefert die alte noch ein letztes Stück
    r.recAt = null
    try {
      const rec = r.rec = createRecorder(r.stream, 'audio')
      rec.onstart = () => { r.recAt = r.fed }
      rec.ondataavailable = e => { if (e.data?.size) chunks.push(e.data) }
      rec.start(1000)
      setRecording(true)
    } catch { r.rec = null; setRecording(false) }
  }, [r])

  const start = useCallback(async ({ keep = false } = {}) => {
    teardown()
    const run = r.run
    setError(null); setProgress(null); setRecording(false); setState('loading')
    r.held = false; r.lost = false; r.fed = 0; r.skipped = 0; r.early = []; r.rec = null; r.chunks = []
    const Ctx = window.AudioContext || window.webkitAudioContext
    r.ctx = new Ctx()
    r.ctx.resume?.().catch(() => {})
    r.music = pauseWorshipForRecording()
    try {
      const stream = await getStream('audio')
      if (run !== r.run) { stream.getTracks().forEach(t => t.stop()); return false }
      r.stream = stream
    } catch { if (run === r.run) { teardown(); setError('mic'); setState('error') } return false }
    try {
      await connect(run)
      if (run !== r.run) return false
      if (keep && mediaSupported()) startRecorder()
      const speech = await import('../lib/speech/recognizer')
      await speech.loadSpeech('de', (value, stored) => { if (run === r.run) setProgress({ value, stored }) })
      if (run !== r.run) return false
      const words = e => {
        if (run !== r.run || !r.matcher) return
        const out = r.matcher.push(e)
        update.current?.({ ...out, matcher: r.matcher })
      }
      const listener = await speech.createListener({ phrases: creedPhrases(lines, title), sampleRate: r.ctx.sampleRate, onWords: words })
      if (run !== r.run) { listener.close(); return false }
      r.matcher = createMatcher(lines, { missing: listener.missing })
      r.listener = listener
      r.early.splice(0).forEach(data => listener.feed(data))
      setState(r.held ? 'paused' : 'on')
      return true
    } catch (e) {
      console.error('[creed] speech', e)
      if (run === r.run) { teardown(); setRecording(false); setError('model'); setState('error') }
      return false
    }
  }, [r, lines, title, teardown, connect, startRecorder])

  const resume = useCallback(async () => {
    if (!r.ctx) return
    const run = r.run
    try {
      r.ctx.resume?.().catch(() => {})
      // Anruf oder anderer Dienst hat das Mikrofon übernommen: neu holen. Die Aufnahme hätte dann eine Lücke.
      if (r.lost || r.stream?.getTracks().some(t => t.readyState === 'ended')) {
        const stream = await getStream('audio')
        if (run !== r.run) { stream.getTracks().forEach(t => t.stop()); return }
        try { r.node?.disconnect(); r.src?.disconnect() } catch { /* schon getrennt */ }
        r.stream = stream; r.lost = false
        await connect(run)
        if (r.rec) { r.rec = null; r.chunks = []; r.broken = true; setRecording(false) }
      }
      r.stream.getTracks().forEach(t => { t.enabled = true })
      if (r.rec?.state === 'paused') r.rec.resume()
      r.held = false
      setState(r.listener ? 'on' : 'loading')
    } catch { setError('mic'); setState('error'); teardown() }
  }, [r, connect, teardown])

  // Beenden. Mit Aufnahme: { blob, duration, begun: Map(Zeile → Sekunde in der Aufnahme) }
  const stop = useCallback(async () => {
    const { rec, matcher } = r
    let out = null
    if (rec && rec.state !== 'inactive') {
      const length = r.fed - (r.recAt ?? 0)
      await new Promise(res => { rec.onstop = res; try { rec.stop() } catch { res() } setTimeout(res, 2500) })
      const blob = new Blob(r.chunks, { type: rec.mimeType || 'audio/mp4' })
      if (blob.size > 2000 && length > 1) out = { blob, duration: length, begun: new Map([...(matcher?.begun || [])].map(([line, at]) => [line, Math.max(0, at + r.skipped - (r.recAt ?? 0))])) }
    }
    const broken = !!r.broken
    r.rec = null; r.chunks = []; r.matcher = null; r.broken = false
    teardown()
    setRecording(false); setState('off')
    return { recording: out, broken }
  }, [r, teardown])

  // Zu lange Aufnahme: nach zehn Minuten nur noch zuhören
  useEffect(() => {
    if (!recording) return undefined
    const id = setInterval(() => {
      if (r.rec?.state === 'recording' && r.fed - (r.recAt ?? 0) >= MAX_CREED_AUDIO_SEC) { try { r.rec.stop() } catch { /* schon aus */ } r.rec = null; r.chunks = []; r.broken = true; setRecording(false) }
    }, 1000)
    return () => clearInterval(id)
  }, [recording, r])

  // App im Hintergrund: Mikrofon ruht
  useEffect(() => {
    const hide = () => { if (document.hidden) pause() }
    document.addEventListener('visibilitychange', hide)
    return () => document.removeEventListener('visibilitychange', hide)
  }, [pause])

  useEffect(() => () => {
    try { if (r.rec && r.rec.state !== 'inactive') { r.rec.onstop = null; r.rec.stop() } } catch { /* schon aus */ }
    teardown()
    import('../lib/speech/recognizer').then(m => m.unloadSpeech()).catch(() => {})
  }, [r, teardown])

  // Modell schon vorab laden (nur sinnvoll, wenn es nicht erst heruntergeladen werden muss)
  const prepare = useCallback(() => { import('../lib/speech/recognizer').then(m => m.loadSpeech('de')).catch(() => {}) }, [])
  const moveTo = useCallback(line => r.matcher?.moveTo(line), [r])
  const forget = useCallback(line => { r.matcher?.done.delete(line) }, [r]) // Haken zurückgenommen: darf neu erkannt werden
  return { state, error, progress, recording, level, start, pause, resume, stop, prepare, moveTo, forget }
}
