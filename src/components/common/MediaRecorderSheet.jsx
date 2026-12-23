import { useEffect, useRef, useState } from 'react'
import { Mic, Video, Square, X, Send, RotateCcw, Image as ImageIcon } from 'lucide-react'
import BodyPortal from './BodyPortal'
import { useT } from '../../i18n'
import {
  mediaSupported, getStream, createRecorder, limitFor, fmtDuration, probeDuration,
  compressVideoFile, MAX_VIDEO_SEC, MAX_MEDIA_BYTES,
} from '../../lib/media'
import SheetHandle from './SheetHandle'

// Aufnahme-Sheet für Audio (max. 3 Min.) und Video (max. 1 Min., 720p/~1 Mbit/s).
// onDone({ blob, kind, duration }) → Aufrufer lädt hoch. `kinds` begrenzt die Auswahl.
export default function MediaRecorderSheet({ onClose, onDone, initialKind = 'audio', busy = false }) {
  const { t } = useT()
  const [kind, setKind] = useState(initialKind)
  const [state, setState] = useState('idle') // idle | recording | review | working
  const [secs, setSecs] = useState(0)
  const [result, setResult] = useState(null) // { blob, url, duration }
  const [error, setError] = useState('')
  const [progress, setProgress] = useState(null)
  const streamRef = useRef(null)
  const recRef = useRef(null)
  const chunksRef = useRef([])
  const timerRef = useRef(null)
  const liveRef = useRef(null)
  const startRef = useRef(0)
  const fileRef = useRef(null)
  const cancelledRef = useRef(false)

  const limit = limitFor(kind)

  function stopStream() {
    streamRef.current?.getTracks().forEach(tr => tr.stop())
    streamRef.current = null
  }
  useEffect(() => () => { cancelledRef.current = true; clearInterval(timerRef.current); stopStream() }, [])
  useEffect(() => () => { if (result?.url) URL.revokeObjectURL(result.url) }, [result])

  // Kamera-Vorschau bei Video
  useEffect(() => {
    if (kind !== 'video' || state === 'review' || !mediaSupported()) return
    let off = false
    getStream('video').then(s => {
      if (off) { s.getTracks().forEach(x => x.stop()); return }
      streamRef.current = s
      if (liveRef.current) { liveRef.current.srcObject = s; liveRef.current.play?.().catch(() => {}) }
    }).catch(() => setError(t('Kein Zugriff auf Kamera/Mikrofon. Bitte in den Einstellungen erlauben.')))
    return () => { off = true; stopStream() }
  }, [kind, state === 'review']) // eslint-disable-line

  async function start() {
    setError('')
    try {
      if (!streamRef.current) streamRef.current = await getStream(kind)
      if (kind === 'video' && liveRef.current) liveRef.current.srcObject = streamRef.current
      const rec = createRecorder(streamRef.current, kind)
      recRef.current = rec
      chunksRef.current = []
      rec.ondataavailable = e => { if (e.data?.size) chunksRef.current.push(e.data) }
      rec.onstop = () => {
        clearInterval(timerRef.current)
        if (cancelledRef.current) return
        const duration = Math.min((Date.now() - startRef.current) / 1000, limit)
        const blob = new Blob(chunksRef.current, { type: rec.mimeType || (kind === 'video' ? 'video/mp4' : 'audio/mp4') })
        stopStream()
        setResult({ blob, url: URL.createObjectURL(blob), duration })
        setState('review')
      }
      rec.start(1000)
      startRef.current = Date.now()
      setSecs(0); setState('recording')
      timerRef.current = setInterval(() => {
        const s = (Date.now() - startRef.current) / 1000
        setSecs(s)
        if (s >= limit) stop()
      }, 200)
    } catch {
      setError(t('Kein Zugriff auf Kamera/Mikrofon. Bitte in den Einstellungen erlauben.'))
    }
  }
  function stop() { try { if (recRef.current?.state !== 'inactive') recRef.current.stop() } catch {} }
  function retake() { setResult(null); setSecs(0); setState('idle') }

  // Video aus der Galerie: Länge prüfen, bei Bedarf auf 720p/niedrige Bitrate komprimieren
  async function pickFile(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setError(''); setState('working'); setProgress(0)
    const d = await probeDuration(file, 'video')
    if (d && d > MAX_VIDEO_SEC + 0.5) {
      setError(t('Das Video ist länger als 1 Minute.')); setState('idle'); return
    }
    const out = await compressVideoFile(file, d || MAX_VIDEO_SEC, setProgress)
    if (!out) { setError(t('Das Video ist zu groß. Bitte ein kürzeres wählen.')); setState('idle'); return }
    stopStream()
    setResult({ blob: out, url: URL.createObjectURL(out), duration: Math.min(d || 0, MAX_VIDEO_SEC) })
    setState('review'); setProgress(null)
  }

  const warn = state === 'recording' && limit - secs <= 10

  return (
    <BodyPortal>
      <div onClick={e => { if (e.target === e.currentTarget && state !== 'recording' && !busy) onClose() }}
        style={{ position: 'fixed', inset: 0, zIndex: 300, backgroundColor: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
        <div style={{ width: '100%', maxWidth: 448, backgroundColor: 'var(--color-bg)', borderRadius: '20px 20px 0 0', padding: '16px 16px calc(20px + env(safe-area-inset-bottom, 0px))' }}>
          <SheetHandle onClose={() => { if (state !== 'recording' && !busy) onClose() }} margin="-4px auto 12px" />
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
            <div style={{ display: 'flex', gap: 6 }}>
              {[['audio', Mic, t('Audio')], ['video', Video, t('Video')]].map(([k, Icon, label]) => (
                <button key={k} disabled={state !== 'idle'} onClick={() => { setKind(k); setError('') }}
                  style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '7px 12px', borderRadius: 999, border: 'none', cursor: 'pointer', fontSize: 13, fontWeight: 600,
                    backgroundColor: kind === k ? 'var(--color-accent-light)' : 'var(--color-warm-4)', color: 'var(--color-text)', opacity: state !== 'idle' && kind !== k ? 0.4 : 1 }}>
                  <Icon size={14} />{label}
                </button>
              ))}
            </div>
            <button onClick={() => { if (!busy) onClose() }} disabled={busy} aria-label={t('Schließen')} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-text)' }}><X size={20} /></button>
          </div>

          {kind === 'video' && state !== 'review' && (
            <video ref={liveRef} muted playsInline autoPlay style={{ width: '100%', aspectRatio: '4 / 3', objectFit: 'cover', borderRadius: 14, backgroundColor: '#000', transform: 'scaleX(-1)' }} />
          )}
          {state === 'review' && result && (
            kind === 'video'
              ? <video src={result.url} controls playsInline style={{ width: '100%', maxHeight: 320, borderRadius: 14, backgroundColor: '#000' }} />
              : <audio src={result.url} controls style={{ width: '100%' }} />
          )}
          {kind === 'audio' && state !== 'review' && (
            <div style={{ display: 'flex', justifyContent: 'center', padding: '18px 0' }}>
              <div style={{ width: 84, height: 84, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', backgroundColor: state === 'recording' ? '#E5484D' : 'var(--color-warm-4)', transition: 'background-color .2s' }}>
                <Mic size={34} color={state === 'recording' ? '#fff' : 'var(--color-text)'} />
              </div>
            </div>
          )}

          <p style={{ textAlign: 'center', margin: '10px 0 4px', fontSize: 15, fontWeight: 700, fontVariantNumeric: 'tabular-nums', color: warn ? '#E5484D' : 'var(--color-text)' }}>
            {state === 'review' && result ? fmtDuration(result.duration) : `${fmtDuration(secs)} / ${fmtDuration(limit)}`}
          </p>
          <p style={{ textAlign: 'center', margin: '0 0 12px', fontSize: 11.5, color: 'var(--color-text-muted)' }}>
            {kind === 'video' ? t('Video: max. 1 Minute, wird komprimiert (720p)') : t('Audio: max. 3 Minuten')}
          </p>
          {state === 'working' && <p style={{ textAlign: 'center', fontSize: 12.5, color: 'var(--color-text-muted)', margin: '0 0 10px' }}>{t('Video wird komprimiert …')} {Math.round((progress || 0) * 100)} %</p>}
          {error && <p style={{ textAlign: 'center', fontSize: 12.5, color: '#E5484D', margin: '0 0 10px' }}>{error}</p>}
          {!mediaSupported() && <p style={{ textAlign: 'center', fontSize: 12.5, color: '#E5484D' }}>{t('Aufnahme wird auf diesem Gerät nicht unterstützt.')}</p>}

          <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 16 }}>
            {state === 'idle' && (
              <>
                {kind === 'video' && (
                  <button onClick={() => fileRef.current?.click()} aria-label={t('Aus Galerie')} style={{ width: 48, height: 48, borderRadius: '50%', border: 'none', cursor: 'pointer', backgroundColor: 'var(--color-warm-4)', color: 'var(--color-text)' }}><ImageIcon size={20} /></button>
                )}
                <button onClick={start} disabled={!mediaSupported()} aria-label={t('Aufnahme starten')} style={{ width: 64, height: 64, borderRadius: '50%', border: '4px solid var(--color-warm-3)', cursor: 'pointer', backgroundColor: '#E5484D' }} />
              </>
            )}
            {state === 'recording' && (
              <button onClick={stop} aria-label={t('Aufnahme beenden')} style={{ width: 64, height: 64, borderRadius: '50%', border: '4px solid var(--color-warm-3)', cursor: 'pointer', backgroundColor: 'var(--color-bg)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Square size={22} fill="#E5484D" color="#E5484D" /></button>
            )}
            {state === 'review' && result && (
              <>
                <button onClick={retake} disabled={busy} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '12px 16px', borderRadius: 12, border: '1.5px solid var(--color-warm-3)', cursor: 'pointer', backgroundColor: 'var(--color-bg)', color: 'var(--color-text)', fontWeight: 600 }}><RotateCcw size={16} />{t('Neu aufnehmen')}</button>
                <button onClick={() => {
                  if (result.blob.size > MAX_MEDIA_BYTES) { setError(t('Die Datei ist zu groß.')); return }
                  onDone({ blob: result.blob, kind, duration: Math.max(1, Math.round(result.duration)) })
                }} disabled={busy} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '12px 18px', borderRadius: 12, border: 'none', cursor: 'pointer', backgroundColor: 'var(--color-warm-1)', color: 'var(--color-bg)', fontWeight: 700, opacity: busy ? 0.6 : 1 }}><Send size={16} />{busy ? t('Wird gesendet …') : t('Senden')}</button>
              </>
            )}
          </div>
          <input ref={fileRef} type="file" accept="video/*" onChange={pickFile} style={{ display: 'none' }} />
        </div>
      </div>
    </BodyPortal>
  )
}
