import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { Play, Pause, SkipBack, SkipForward, LocateFixed } from 'lucide-react'
import { fmtDuration } from '../../lib/media'
import { cueAt } from '../../lib/creedCues'
import { RATE_KEY, RATES, readRate } from '../common/VoicePlayer'
import { haptic } from '../../lib/haptics'
import { seekAudio } from '../../lib/seekAudio'
import { scrollParent } from '../../lib/scrollParent'
import { useT, getLocale } from '../../i18n'

// Höhe, die oben schon von klebenden Leisten der Seite belegt ist (data-sticky-top).
function stickyOffset(el) {
  const bar = scrollParent(el)?.querySelector('[data-sticky-top]')
  return bar ? (parseFloat(getComputedStyle(bar).top) || 0) + bar.offsetHeight : 0
}

// Vorlese-Player mit Mitlesen: bleibt oben stehen, zeigt jedes Bekenntnis als Abschnitt
// der Leiste (antippen = an dessen Anfang) und scrollt den Text darunter mit.
// `onCue(index)` meldet die gerade gesprochene Zeile (-1 = nichts markieren).
const CreedAudioPlayer = forwardRef(function CreedAudioPlayer({ src, cues, linesReady, onCue }, ref) {
  const { t } = useT()
  const { items, sections, total } = cues
  const audioRef = useRef(null)
  const rootRef = useRef(null)
  const barRef = useRef(null)
  const chipsRef = useRef(null)
  const pendingRef = useRef(null)
  const dragRef = useRef(null) // { x, moved }
  const fixingRef = useRef(false)
  const [playing, setPlaying] = useState(false)
  const [started, setStarted] = useState(false)
  const [pos, setPos] = useState(0)
  const [scrub, setScrub] = useState(null)
  const [follow, setFollow] = useState(true)
  const [rate, setRate] = useState(readRate)
  const [failed, setFailed] = useState(false)
  const [top, setTop] = useState(0)

  const shown = scrub ?? pos
  const index = started || scrub != null ? cueAt(items, shown) : -1
  const section = sections[items[Math.max(0, index)]?.section] || sections[0] || null
  const sectionNo = sections.indexOf(section)

  useEffect(() => { onCue(index) }, [index]) // eslint-disable-line
  useEffect(() => { setTop(stickyOffset(rootRef.current)) }, [linesReady])
  useEffect(() => { const el = audioRef.current; return () => el?.pause?.() }, [])

  // Selbst scrollen = Mitlesen anhalten, bis man wieder springt oder „Mitlesen“ tippt.
  useEffect(() => {
    if (!started) return
    const sc = scrollParent(rootRef.current)
    const stop = e => { if (!rootRef.current?.contains(e.target)) setFollow(false) }
    sc.addEventListener('touchmove', stop, { passive: true })
    sc.addEventListener('wheel', stop, { passive: true })
    return () => { sc.removeEventListener('touchmove', stop); sc.removeEventListener('wheel', stop) }
  }, [started])

  useEffect(() => {
    if (!follow || index < 0 || scrub != null) return
    const root = rootRef.current
    const line = root?.parentElement?.querySelector(`[data-cue="${index}"]`)
    if (!line) return
    const sc = scrollParent(root)
    const box = sc.getBoundingClientRect()
    const nav = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--bottom-nav-h')) || 0
    const from = Math.max(0, box.top) + stickyOffset(root) + root.offsetHeight
    const to = Math.min(box.bottom, window.innerHeight - nav)
    const r = line.getBoundingClientRect()
    const delta = r.top - (from + Math.max(0, to - from - r.height) * 0.35)
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (Math.abs(delta) > 4) sc.scrollBy({ top: delta, behavior: reduce ? 'auto' : 'smooth' })
  }, [index, follow, scrub, linesReady])

  // Aktiven Abschnitt in der Chip-Leiste sichtbar halten (nur waagrecht scrollen).
  useEffect(() => {
    const row = chipsRef.current, chip = row?.children[Math.max(0, sectionNo)]
    if (chip) row.scrollTo({ left: chip.offsetLeft - (row.clientWidth - chip.offsetWidth) / 2, behavior: 'smooth' })
  }, [sectionNo])

  function play() {
    const el = audioRef.current
    document.querySelectorAll('audio[data-oikos-media],video[data-oikos-media]').forEach(m => { if (m !== el) m.pause() })
    el.playbackRate = el.defaultPlaybackRate = readRate()
    setRate(readRate()); setStarted(true); setFailed(false)
    el.play().catch(e => { if (e?.name !== 'AbortError' && e?.name !== 'NotAllowedError') setFailed(true) })
  }
  function toggle() {
    haptic('light')
    if (audioRef.current.paused) { setFollow(true); play() } else audioRef.current.pause()
  }
  function seek(sec) {
    const el = audioRef.current
    const to = Math.min(Math.max(0, sec), total - 0.2)
    setPos(to); setFollow(true)
    play()
    if (el.readyState >= 1) seekAudio(el, to, fixingRef)
    else { pendingRef.current = to; el.preload = 'metadata' }
  }
  // 0,15 s Vorlauf, damit das erste Wort nicht angeschnitten wird.
  const seekLine = i => { const it = items[i]; if (it) { haptic('light'); seek(it.start - 0.15) } }
  useImperativeHandle(ref, () => ({ seekLine }))

  function step(dir) {
    const i = cueAt(items, pos)
    if (dir > 0) return seekLine(Math.min(items.length - 1, i + 1))
    seekLine(Math.max(0, i >= 0 && pos - items[i].start > 2 ? i : i - 1))
  }
  function cycleRate() {
    const next = RATES[(RATES.indexOf(rate) + 1) % RATES.length]
    haptic('light'); setRate(next)
    try { localStorage.setItem(RATE_KEY, String(next)) } catch {}
    const el = audioRef.current
    el.playbackRate = el.defaultPlaybackRate = next
  }

  // Antippen springt an den Anfang des getroffenen Bekenntnisses, Ziehen spult frei.
  function secAt(x) {
    const segs = barRef.current.children
    for (let i = 0; i < segs.length; i++) {
      const r = segs[i].getBoundingClientRect()
      if (x < r.right || i === segs.length - 1) {
        const f = Math.min(1, Math.max(0, (x - r.left) / r.width))
        return { i, sec: items[i].start + f * (items[i].end - items[i].start) }
      }
    }
  }

  const skipBtn = { width: 32, height: 32, border: 'none', background: 'none', cursor: 'pointer', color: 'var(--color-text-secondary)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }

  return (
    <div ref={rootRef} data-no-pager-swipe="" data-no-swipe-back="" className="mb-3 rounded-xl"
      style={{ position: 'sticky', top, zIndex: 5, backgroundColor: 'var(--color-bg)', border: '1px solid var(--color-border)', padding: '8px 10px', boxShadow: started ? '0 6px 16px rgba(0,0,0,0.16)' : 'none' }}>
      <audio ref={audioRef} src={src} preload="none" data-oikos-media="1"
        onPlay={() => setPlaying(true)} onPause={() => { if (!fixingRef.current) setPlaying(false) }}
        onEnded={() => { if (fixingRef.current) return; setPlaying(false); setStarted(false); setPos(0); audioRef.current.currentTime = 0 }}
        onError={() => { if (started) setFailed(true) }}
        onTimeUpdate={e => { if (!fixingRef.current) setPos(e.currentTarget.currentTime) }}
        onLoadedMetadata={e => { if (pendingRef.current != null) { seekAudio(e.currentTarget, pendingRef.current, fixingRef); pendingRef.current = null } }} />

      <div className="flex items-center gap-1">
        <button onClick={() => step(-1)} aria-label={t('Vorheriges Bekenntnis')} style={skipBtn}><SkipBack size={17} fill="currentColor" /></button>
        <button onClick={toggle} aria-label={playing ? t('Pause') : t('Abspielen')}
          style={{ width: 40, height: 40, borderRadius: '50%', border: 'none', cursor: 'pointer', flexShrink: 0, backgroundColor: 'var(--color-accent)', color: 'var(--color-on-accent)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          {playing ? <Pause size={18} fill="currentColor" strokeWidth={0} /> : <Play size={18} fill="currentColor" strokeWidth={0} style={{ marginLeft: 2 }} />}
        </button>
        <button onClick={() => step(1)} aria-label={t('Nächstes Bekenntnis')} style={skipBtn}><SkipForward size={17} fill="currentColor" /></button>
        <div className="flex-1 min-w-0 pl-1">
          <p className="line-clamp-2" style={{ fontSize: 12, lineHeight: 1.25, fontWeight: 700, color: 'var(--color-text)' }}>{started || scrub != null ? section?.label || items[Math.max(0, index)].label : t('Vorlesen lassen')}</p>
          <p style={{ fontSize: 11, color: 'var(--color-text-tertiary)', fontVariantNumeric: 'tabular-nums' }}>
            {failed ? t('Nicht abspielbar') : `${fmtDuration(started || scrub != null ? shown : 0)} / ${fmtDuration(total)}`}
          </p>
        </div>
        <button onClick={cycleRate} aria-label={t('Tempo')}
          style={{ minWidth: 40, height: 26, padding: '0 6px', borderRadius: 999, border: 'none', cursor: 'pointer', flexShrink: 0, backgroundColor: 'var(--color-fill)', color: 'var(--color-text)', fontSize: 12, fontWeight: 700 }}>
          {rate.toLocaleString(getLocale())}×
        </button>
      </div>

      <div role="slider" tabIndex={0} aria-label={t('Position')} aria-valuemin={0} aria-valuemax={Math.round(total)} aria-valuenow={Math.round(shown)} aria-valuetext={items[Math.max(0, index)].label}
        data-no-sheet-drag=""
        onKeyDown={e => { if (e.key === 'ArrowRight') { e.preventDefault(); step(1) } else if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1) } }}
        onPointerDown={e => { e.currentTarget.setPointerCapture?.(e.pointerId); dragRef.current = { x: e.clientX, moved: false } }}
        onPointerMove={e => {
          const d = dragRef.current
          if (!d) return
          if (Math.abs(e.clientX - d.x) > 6) d.moved = true
          if (d.moved) setScrub(secAt(e.clientX).sec)
        }}
        onPointerUp={e => {
          const d = dragRef.current
          if (!d) return
          dragRef.current = null; setScrub(null)
          const hit = secAt(e.clientX)
          if (d.moved) seek(hit.sec); else seekLine(hit.i)
        }}
        onPointerCancel={() => { dragRef.current = null; setScrub(null) }}
        style={{ padding: '10px 0', cursor: 'pointer', touchAction: 'pan-y' }}>
        <div ref={barRef} style={{ display: 'flex', alignItems: 'center', height: 10 }}>
          {items.map((it, i) => {
            const fill = started || scrub != null ? Math.min(100, Math.max(0, ((shown - it.start) / (it.end - it.start)) * 100)) : 0
            return (
              <span key={it.i} style={{
                flex: `${it.end - it.start} 1 0`, minWidth: 0, height: i === index ? 10 : 6, borderRadius: 2,
                marginLeft: i === 0 ? 0 : it.isTitle ? 4 : 1,
                background: `linear-gradient(to right, var(--color-accent) ${fill}%, var(--color-wave-muted) ${fill}%)`,
              }} />
            )
          })}
        </div>
      </div>

      {sections.length > 1 && <div ref={chipsRef} className="flex gap-1.5 overflow-x-auto" style={{ position: 'relative', scrollbarWidth: 'none' }}>
        {sections.map((s, i) => {
          const active = started && i === sectionNo
          return (
            <button key={s.first} onClick={() => seekLine(s.first)} aria-current={active || undefined} className="flex-shrink-0"
              style={{ padding: '5px 10px', borderRadius: 999, border: 'none', cursor: 'pointer', whiteSpace: 'nowrap', fontSize: 11.5, fontWeight: 600, backgroundColor: active ? 'var(--color-accent)' : 'var(--color-fill)', color: active ? 'var(--color-on-accent)' : 'var(--color-text-secondary)' }}>
              {s.label}
            </button>
          )
        })}
      </div>}

      {started && !follow && (
        <button onClick={() => setFollow(true)} className="flex items-center gap-1.5"
          style={{ position: 'absolute', top: 'calc(100% + 6px)', left: '50%', transform: 'translateX(-50%)', padding: '6px 12px', borderRadius: 999, border: 'none', cursor: 'pointer', fontSize: 12, fontWeight: 700, whiteSpace: 'nowrap', backgroundColor: 'var(--color-accent)', color: 'var(--color-on-accent)', boxShadow: '0 4px 12px rgba(0,0,0,0.25)' }}>
          <LocateFixed size={13} /> {t('Mitlesen')}
        </button>
      )}
    </div>
  )
})

export default CreedAudioPlayer
