import { useEffect, useRef, useState } from 'react'
import { Play, Pause } from 'lucide-react'
import { fmtDuration } from '../../lib/media'

// Wiedergabe für Audio-/Videonachrichten (Chat + Feed). Video lädt erst beim Antippen.
export default function MediaPlayer({ src, kind, duration, color = 'var(--color-text)', accent = 'var(--color-accent)', maxWidth = 260 }) {
  const ref = useRef(null)
  const [playing, setPlaying] = useState(false)
  const [pos, setPos] = useState(0)
  const [dur, setDur] = useState(duration || 0)

  useEffect(() => () => ref.current?.pause?.(), [])
  if (!src) return null

  function toggle() {
    const el = ref.current
    if (!el) return
    if (el.paused) {
      document.querySelectorAll('audio[data-oikos-media],video[data-oikos-media]').forEach(m => { if (m !== el) m.pause() })
      el.play().catch(() => {})
    } else el.pause()
  }
  const common = {
    ref, src, preload: 'metadata', 'data-oikos-media': '1',
    onPlay: () => setPlaying(true), onPause: () => setPlaying(false), onEnded: () => { setPlaying(false); setPos(0) },
    onTimeUpdate: e => setPos(e.currentTarget.currentTime),
    onLoadedMetadata: e => { const d = e.currentTarget.duration; if (isFinite(d) && d > 0 && !duration) setDur(d) },
  }
  const total = duration || dur
  const pct = total ? Math.min(100, (pos / total) * 100) : 0

  if (kind === 'video') {
    return (
      <video {...common} playsInline controls controlsList="nodownload"
        style={{ width: '100%', maxWidth, maxHeight: 360, borderRadius: 12, display: 'block', backgroundColor: '#000' }} />
    )
  }
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 190, maxWidth }}>
      <audio {...common} />
      <button onClick={toggle} aria-label={playing ? 'Pause' : 'Play'}
        style={{ width: 36, height: 36, borderRadius: '50%', border: 'none', cursor: 'pointer', flexShrink: 0, backgroundColor: accent, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        {playing ? <Pause size={16} fill="#fff" /> : <Play size={16} fill="#fff" style={{ marginLeft: 2 }} />}
      </button>
      <div style={{ flex: 1 }}>
        <div style={{ height: 4, borderRadius: 2, backgroundColor: 'rgba(127,127,127,0.3)', overflow: 'hidden' }}>
          <div style={{ width: `${pct}%`, height: '100%', backgroundColor: accent }} />
        </div>
        <span style={{ fontSize: 11, color, opacity: 0.8, fontVariantNumeric: 'tabular-nums' }}>{fmtDuration(playing || pos ? pos : total)}{(playing || pos) && total ? ` / ${fmtDuration(total)}` : ''}</span>
      </div>
    </div>
  )
}
