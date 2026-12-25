import { useEffect, useRef } from 'react'
import VoicePlayer from './VoicePlayer'

// Wiedergabe für Audio-/Videonachrichten (Chat, Feed, Kommentare).
// Audio = VoicePlayer mit Wellenform; Video lädt erst beim Antippen.
export default function MediaPlayer({ src, kind, duration, maxWidth = 280, ...voice }) {
  const ref = useRef(null)
  useEffect(() => { const el = ref.current; return () => el?.pause?.() }, [])
  if (!src) return null
  if (kind !== 'video') return <VoicePlayer src={src} duration={duration} maxWidth={maxWidth} {...voice} />
  return (
    // „#t“: iPhone zeigt damit das erste Bild statt einer schwarzen Fläche.
    <video ref={ref} src={`${src}#t=0.01`} preload="metadata" data-oikos-media="1" playsInline controls controlsList="nodownload"
      onPlay={e => document.querySelectorAll('audio[data-oikos-media],video[data-oikos-media]').forEach(m => { if (m !== e.currentTarget) m.pause() })}
      style={{ width: '100%', maxWidth, maxHeight: 360, borderRadius: 14, display: 'block', backgroundColor: '#000' }} />
  )
}
