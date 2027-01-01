import { useCallback, useEffect, useRef, useState } from 'react'
import { Play, Pause, FastForward, LocateFixed, Loader2, X } from 'lucide-react'
import { loadBibleAudio, audioCueAt, readAudioRate, saveAudioRate, readAutoNext, saveAutoNext, readCompact, saveCompact, saveVoice } from '../../lib/bibleAudio'
import { formatReferenceLabel } from '../../lib/bibleLink'
import { fmtDuration } from '../../lib/media'
import { haptic } from '../../lib/haptics'
import { scrollParent } from '../../lib/scrollParent'
import { useT, getLang } from '../../i18n'
import BibleAudioPanel from './BibleAudioPanel'
import './bibleAudio.css'

const JUMP = 15 // Sekunden, wenn die Aufnahme keine Verszeiten hat

// Übersetzungen mit vollständiger Aufnahme als Vorschlag, wenn es für die offene keine gibt
const WITH_AUDIO = {
  de: [{ id: '73', name: 'Hoffnung für alle' }, { id: '51', name: 'Luther 1912' }],
  en: [{ id: '3034', name: 'Berean Standard Bible' }],
}

const PROBLEMS = {
  no_audio: 'Für diese Übersetzung gibt es noch keine Aufnahme.',
  no_chapter: 'Für dieses Kapitel gibt es keine Aufnahme.',
  busy: 'YouVersion macht gerade eine kurze Pause. Versuch es in ein paar Minuten noch einmal.',
  failed: 'Die Aufnahme konnte nicht geladen werden.',
}

// Vorlese-Player des Bibel-Lesers: liest das offene Kapitel, markiert den gesprochenen Vers und
// scrollt mit. Er folgt immer dem Kapitel im Leser (auch beim Blättern) und blättert am Ende auf
// Wunsch selbst weiter. Groß (BibleAudioPanel) oder klein als Zeile, umschalten per Tippen oder
// Ziehen. Das <audio> gehört dem Leser, damit es schon im Antippen starten kann.
//   request  { seq, verse } – neuer Startwunsch („Anhören“ oder „Ab hier anhören“)
//   onNext   nächstes Kapitel öffnen, liefert false am Ende der Bibel
export default function BibleAudioPlayer({ audioRef, contentRef, headerRef, bibleId, book, chapter, html, language, request, active = true, onNext, onPrev, onPickVersion, onClose }) {
  const { t } = useT()
  const [track, setTrack] = useState(null) // { key, url, duration, cues, recording, recordings }
  const [want, setWant] = useState(true) // soll gerade gespielt werden (auch während es noch lädt)
  const [busy, setBusy] = useState(false) // lädt oder puffert
  const [problem, setProblem] = useState(null)
  const [pos, setPos] = useState(0)
  const [scrub, setScrub] = useState(null)
  const [follow, setFollow] = useState(true)
  const [rate, setRate] = useState(readAudioRate)
  const [autoNext, setAutoNext] = useState(readAutoNext)
  const [sleep, setSleep] = useState(null) // null | 'chapter' | { min, until }
  const [compact, setCompact] = useState(readCompact)
  const rootRef = useRef(null)
  const barRef = useRef(null)
  const wantRef = useRef(true)
  const tokenRef = useRef(0)
  const pendingRef = useRef(null) // Sekunde, an die nach dem Laden gesprungen wird
  const retriedRef = useRef(0) // Zeitpunkt des letzten automatischen Neuladens
  const draggingRef = useRef(false)
  const pullRef = useRef(null) // Ziehen am Griff: { y, by, moved }
  const voicesRef = useRef({}) // Aufnahmen der Übersetzung, damit die Karte beim Blättern nicht springt

  const key = `${bibleId}|${book}.${chapter}`
  const ready = track?.key === key ? track : null
  const cues = ready?.cues || []
  const total = ready?.duration || 0
  const shown = scrub ?? pos
  const index = ready ? audioCueAt(cues, shown) : -1
  const cue = cues[index] || null

  const intend = v => { wantRef.current = v; setWant(v) }
  const isLive = el => !!el && el.dataset.track === key

  function play() {
    const el = audioRef.current
    if (!el) return
    document.querySelectorAll('audio[data-oikos-media],video[data-oikos-media]').forEach(m => { if (m !== el) m.pause() })
    el.playbackRate = el.defaultPlaybackRate = rate
    el.play().catch(e => {
      if (!isLive(el) || e?.name === 'AbortError') return
      // NotAllowedError: Browser verlangt ein weiteres Antippen, alles andere meldet das error-Ereignis
      if (e?.name === 'NotAllowedError') { intend(false); setBusy(false) }
    })
  }

  function seek(sec) {
    const el = audioRef.current
    const to = Math.max(0, total ? Math.min(sec, total - 0.3) : sec)
    setPos(to)
    if (isLive(el) && el.readyState >= 1) el.currentTime = to
    else pendingRef.current = to
  }
  // 0,1 s Vorlauf, damit das erste Wort nicht angeschnitten wird. Vers 1 mit der Überschrift davor.
  const secOf = (list, verse) => {
    if (verse == null || verse <= 1) return 0
    const hit = [...list].reverse().find(c => c.verse <= verse)
    return hit ? Math.max(0, hit.start - 0.1) : 0
  }

  async function begin({ verse = null, at = null, fresh = false } = {}) {
    const el = audioRef.current
    if (!el) return
    const my = ++tokenRef.current
    setProblem(null)
    if (!fresh && ready && isLive(el) && !el.error) {
      if (verse != null) seek(secOf(cues, verse))
      return play()
    }
    setBusy(true)
    if (isLive(el)) el.pause()
    el.dataset.track = ''
    let data
    try {
      data = await loadBibleAudio(bibleId, book, chapter, { fresh })
    } catch (e) {
      if (my !== tokenRef.current) return
      setTrack(null); setBusy(false); intend(false); setProblem(PROBLEMS[e.message] ? e.message : 'failed')
      return
    }
    if (my !== tokenRef.current) return
    const from = at ?? secOf(data.cues, verse)
    setTrack({ key, ...data })
    setPos(from)
    pendingRef.current = from || null
    el.dataset.track = key
    el.preload = 'auto'
    el.src = data.url
    el.playbackRate = el.defaultPlaybackRate = rate
    if (wantRef.current) play()
    else setBusy(false)
  }

  // Startwunsch vom Leser (auch der allererste)
  useEffect(() => {
    intend(true); setFollow(true)
    begin({ verse: request.verse })
  }, [request.seq]) // eslint-disable-line react-hooks/exhaustive-deps

  // Anderes Kapitel oder andere Übersetzung im Leser: läuft es gerade, direkt weiterlesen.
  const keyRef = useRef(key)
  useEffect(() => {
    if (keyRef.current === key) return
    keyRef.current = key
    const el = audioRef.current
    if (el) { el.pause(); el.dataset.track = '' }
    tokenRef.current++
    pendingRef.current = null
    setTrack(null); setPos(0); setScrub(null); setProblem(null); setBusy(false); setFollow(true)
    if (wantRef.current) begin()
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps

  // Reiter „Bibelstudium“ offen: Player ist nicht zu sehen, also auch nicht weiterreden.
  useEffect(() => { if (!active) { intend(false); audioRef.current?.pause() } }, [active]) // eslint-disable-line react-hooks/exhaustive-deps

  function stopForSleep() { setSleep(null); intend(false); audioRef.current?.pause() }

  // Ereignisse des <audio>. Die Stille zum Freischalten hat keine Kennung und zählt nicht.
  const on = useRef({})
  on.current = {
    timeupdate: el => {
      setPos(el.currentTime)
      if (sleep?.until && Date.now() >= sleep.until) stopForSleep()
    },
    loadedmetadata: el => {
      if (pendingRef.current != null) { el.currentTime = pendingRef.current; pendingRef.current = null }
      if (!total && Number.isFinite(el.duration)) setTrack(tr => (tr?.key === key ? { ...tr, duration: el.duration } : tr))
    },
    waiting: () => setBusy(true),
    playing: () => { setBusy(false); setProblem(null); intend(true) },
    canplay: () => setBusy(false),
    pause: el => { if (!el.ended) { setBusy(false); intend(false) } },
    ended: () => {
      setBusy(false)
      if (sleep === 'chapter') return stopForSleep()
      if (autoNext && onNext() !== false) return
      intend(false); seek(0)
    },
    error: el => {
      // Adressen laufen ab (z. B. nach langer Pause): einmal neu holen und an der Stelle weiter
      if (Date.now() - retriedRef.current < 60_000) { retriedRef.current = 0; intend(false); setBusy(false); setProblem('failed'); el.dataset.track = ''; setTrack(null); return }
      retriedRef.current = Date.now()
      begin({ at: pendingRef.current ?? pos, fresh: true })
    },
  }
  const liveRef = useRef(isLive)
  liveRef.current = isLive
  useEffect(() => {
    const el = audioRef.current
    if (!el) return
    const names = Object.keys(on.current)
    const run = e => { if (liveRef.current(el)) on.current[e.type](el) }
    names.forEach(n => el.addEventListener(n, run))
    return () => {
      names.forEach(n => el.removeEventListener(n, run))
      tokenRef.current++
      el.dataset.track = ''
      el.pause()
      el.removeAttribute('src')
      el.load()
    }
  }, [audioRef])

  // Einschlaf-Timer auch dann, wenn gerade keine Zeit gemeldet wird
  useEffect(() => {
    if (!sleep?.until) return
    const id = setTimeout(stopForSleep, Math.max(0, sleep.until - Date.now()))
    return () => clearTimeout(id)
  }, [sleep]) // eslint-disable-line react-hooks/exhaustive-deps

  // Gesprochenen Vers markieren. Zusammengefasste Verse („3-4“) stehen im Text nur unter der ersten Nummer.
  const verse = cue?.verse ?? null
  const spokenEls = useCallback(() => {
    const box = contentRef.current
    if (!box || verse == null) return []
    const all = [...box.querySelectorAll('[data-verse]')]
    const num = el => parseInt(el.getAttribute('data-verse'), 10)
    const best = Math.max(...all.map(num).filter(n => n <= verse))
    return all.filter(el => num(el) === best)
  }, [contentRef, verse, html]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const els = spokenEls()
    els.forEach(el => el.classList.add('is-spoken'))
    return () => els.forEach(el => el.classList.remove('is-spoken'))
  }, [spokenEls])

  // Mitlesen: erst scrollen, wenn der Vers aus dem bequemen Bereich läuft, dann mit etwas Abstand nach oben.
  useEffect(() => {
    if (!follow || !want || !ready || !html || scrub != null || !active) return
    const sc = scrollParent(contentRef.current)
    if (!sc) return
    const behavior = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
    if (verse == null) { if (cues.length && sc.scrollTop > 0) sc.scrollTo({ top: 0, behavior }); return }
    const els = spokenEls()
    if (!els.length) return
    const from = Math.max(sc.getBoundingClientRect().top, headerRef.current?.getBoundingClientRect().bottom || 0)
    const to = rootRef.current?.getBoundingClientRect().top || window.innerHeight
    const top = els[0].getBoundingClientRect().top
    const bottom = els[els.length - 1].getBoundingClientRect().bottom
    if (top >= from + 8 && bottom <= from + (to - from) * 0.75) return
    sc.scrollBy({ top: top - from - (to - from) * 0.18, behavior })
  }, [spokenEls, follow, want, !!ready, scrub, active, compact]) // eslint-disable-line react-hooks/exhaustive-deps

  // Selbst scrollen hält das Mitlesen an, bis man „Mitlesen“ tippt oder springt.
  useEffect(() => {
    const stop = e => { if (contentRef.current?.contains(e.target)) setFollow(false) }
    document.addEventListener('touchmove', stop, { passive: true })
    document.addEventListener('wheel', stop, { passive: true })
    return () => { document.removeEventListener('touchmove', stop); document.removeEventListener('wheel', stop) }
  }, [contentRef])

  function toggle() {
    haptic('light')
    if (want) { intend(false); setBusy(false); audioRef.current?.pause(); return }
    intend(true); setFollow(true); begin()
  }
  function step(dir) {
    if (!ready) return
    haptic('light'); setFollow(true)
    if (!cues.length) return seek(pos + dir * JUMP)
    if (dir > 0) { const next = cues[index + 1]; return next ? seek(next.start - 0.1) : undefined }
    // Wie beim Musikhören: kurz nach Versbeginn zum vorigen, sonst an den Anfang des Verses
    const i = cue && pos - cue.start > 2.5 ? index : index - 1
    seek(i <= 0 ? 0 : cues[i].start - 0.1)
  }
  function changeRate(r) {
    haptic('light'); setRate(r); saveAudioRate(r)
    const el = audioRef.current
    if (el) el.playbackRate = el.defaultPlaybackRate = r
  }
  function chooseVoice(rec) {
    haptic('light'); saveVoice(bibleId, rec.stable_id)
    // An derselben Stelle weiter, jede Aufnahme hat aber eigene Zeiten → über den Vers
    const at = cue?.verse ?? null
    if (audioRef.current) { audioRef.current.pause(); audioRef.current.dataset.track = '' }
    setTrack(null); intend(true)
    begin({ verse: at, fresh: false })
  }

  function resize(small) {
    haptic('light'); setCompact(small); saveCompact(small)
  }
  // Am Griff (bzw. an der kleinen Zeile) ziehen: runter verkleinert, hoch vergrößert. SheetHandle passt
  // hier nicht, der Player klebt im Text und hat keine Abdunklung.
  const grip = {
    onPointerDown: e => { pullRef.current = { y: e.clientY, by: 0, moved: false }; e.currentTarget.setPointerCapture?.(e.pointerId) },
    onPointerMove: e => {
      const p = pullRef.current
      if (!p || !e.buttons) return
      p.by = e.clientY - p.y
      if (!p.moved && Math.abs(p.by) < 6) return
      p.moved = true
      const el = rootRef.current
      el.style.transition = 'none'
      el.style.translate = `0 ${p.by * ((p.by > 0) !== compact ? 0.6 : 0.12)}px`
    },
    onPointerUp: () => {
      const p = pullRef.current
      if (!p?.moved) return
      settle()
      if (compact ? p.by < -30 : p.by > 50) resize(!compact)
    },
    onPointerCancel: () => { settle(); pullRef.current = null },
    onClickCapture: e => { if (pullRef.current?.moved) { e.preventDefault(); e.stopPropagation() } pullRef.current = null },
  }
  function settle() {
    const el = rootRef.current
    if (el) { el.style.transition = 'translate 0.2s ease-out'; el.style.translate = '' }
  }

  const secAt = x => {
    const r = barRef.current.getBoundingClientRect()
    return Math.min(1, Math.max(0, (x - r.left) / r.width)) * total
  }

  // Sperrbildschirm, Kopfhörer und Lautsprecher-Tasten
  const media = useRef({})
  media.current = { play: () => { if (!wantRef.current) toggle() }, pause: () => { if (wantRef.current) toggle() }, previoustrack: () => onPrev(), nexttrack: () => onNext(), seekto: d => { if (d.seekTime != null) seek(d.seekTime) }, seekbackward: () => step(-1), seekforward: () => step(1) }
  const chapterLabel = formatReferenceLabel({ book, chapter })
  const recordingTitle = ready?.recording?.title || ''
  useEffect(() => {
    const ms = navigator.mediaSession
    if (!ms || typeof MediaMetadata === 'undefined') return
    ms.metadata = new MediaMetadata({ title: chapterLabel, artist: recordingTitle, album: 'Oikos Connect', artwork: [{ src: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }] })
    const names = Object.keys(media.current)
    const set = (n, fn) => { try { ms.setActionHandler(n, fn) } catch { /* nicht jede Taste gibt es überall */ } }
    names.forEach(n => set(n, d => media.current[n](d)))
    return () => { names.forEach(n => set(n, null)); ms.metadata = null }
  }, [chapterLabel, recordingTitle])

  const label = cue ? formatReferenceLabel({ book, chapter, verseStart: cue.verse, verseEnd: cue.to }) : chapterLabel
  const cut = label.lastIndexOf(' ') // Auf kleinen Handys wird der Buchname gekürzt, nie die Versnummer
  const offers = WITH_AUDIO[language] || WITH_AUDIO[getLang()] || WITH_AUDIO.en
  const percent = total ? Math.min(100, (shown / total) * 100) : 0

  const title = <p className="bible-audio-title"><span>{label.slice(0, cut)}</span><b>{label.slice(cut)}</b></p>
  const playButton = size => (
    <button className="bible-audio-play" onClick={toggle} aria-label={want ? t('Pause') : t('Abspielen')}>
      {want && busy
        ? <Loader2 size={size * 0.8} className="bible-audio-spin" />
        : want
          ? <Pause size={size} fill="currentColor" strokeWidth={0} />
          : <Play size={size} fill="currentColor" strokeWidth={1.5} />}
    </button>
  )
  const forwardName = cues.length || !ready ? t('Nächster Vers') : t('15 Sekunden vor')
  if (ready) voicesRef.current = { bibleId, recording: ready.recording, recordings: ready.recordings }
  const voices = voicesRef.current.bibleId === bibleId ? voicesRef.current : null
  const large = !compact && !problem

  return (
    <div ref={rootRef} className={`bible-audio${large ? ' is-large' : ''}`} data-no-pager-swipe="" data-no-swipe-back="" role="region" aria-label={t('Vorlesen')}>
      {ready && !follow && want && cues.length > 0 && (
        <button className="bible-audio-follow" onClick={() => { haptic('light'); setFollow(true) }}>
          <LocateFixed size={14} /> {t('Mitlesen')}
        </button>
      )}

      {large ? (
        <BibleAudioPanel
          title={title} playButton={playButton(56)} grip={grip} voices={voices} ready={!!ready}
          back={{ name: cues.length || !ready ? t('Vorheriger Vers') : t('15 Sekunden zurück'), run: () => step(-1) }}
          forward={{ name: forwardName, run: () => step(1) }}
          rate={rate} onRate={changeRate} sleep={sleep} onSleep={s => { haptic('light'); setSleep(s) }}
          autoNext={autoNext} onAutoNext={v => { haptic('light'); setAutoNext(v); saveAutoNext(v) }}
          onVoice={chooseVoice} onShrink={() => resize(true)} onClose={onClose}
        >
          <span>{fmtDuration(shown)}</span>
          <div role="slider" tabIndex={0} className="bible-audio-slider" aria-disabled={!ready} aria-label={t('Position')} aria-valuemin={0} aria-valuemax={Math.round(total)} aria-valuenow={Math.round(shown)} aria-valuetext={`${label}, ${fmtDuration(shown)}`}
            onKeyDown={e => { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); step(e.key === 'ArrowRight' ? 1 : -1) } }}
            onPointerDown={e => { if (!total) return; e.currentTarget.setPointerCapture?.(e.pointerId); draggingRef.current = true; setScrub(secAt(e.clientX)) }}
            onPointerMove={e => { if (draggingRef.current) setScrub(secAt(e.clientX)) }}
            onPointerUp={e => { if (!draggingRef.current) return; draggingRef.current = false; setScrub(null); setFollow(true); seek(secAt(e.clientX)) }}
            onPointerCancel={() => { draggingRef.current = false; setScrub(null) }}>
            <div ref={barRef} className="bible-audio-bar"><span style={{ width: `${percent}%` }} /><i style={{ left: `${percent}%` }} /></div>
          </div>
          <span>{ready ? fmtDuration(total) : '–:––'}</span>
        </BibleAudioPanel>
      ) : <>
        <div className="bible-audio-row">
          {problem !== 'no_audio' && problem !== 'no_chapter' && playButton(26)}
          {problem
            ? <p className="bible-audio-problem" role="status">{t(PROBLEMS[problem])}</p>
            : (
              <button className="bible-audio-text" aria-label={`${label}, ${t('Player vergrößern')}`} onClick={() => resize(false)} {...grip}>
                {title}
                <p className="bible-audio-sub">{ready ? <>{fmtDuration(shown)} / {fmtDuration(total)} · {recordingTitle}</> : busy ? t('Lädt…') : t('Kapitel anhören')}</p>
              </button>
            )}
          {!problem && <button className="bible-audio-icon" onClick={() => step(1)} disabled={!ready} aria-label={forwardName}><FastForward size={22} fill="currentColor" strokeWidth={1} /></button>}
          <button className="bible-audio-icon" onClick={onClose} aria-label={t('Vorlesen beenden')}><X size={20} /></button>
        </div>
        {problem === 'no_audio' && (
          <div className="bible-audio-offers">
            {offers.filter(o => o.id !== String(bibleId)).map(o => (
              <button key={o.id} onClick={() => { haptic('light'); intend(true); onPickVersion(o.id) }}>{t('{name} hören', { name: o.name })}</button>
            ))}
          </div>
        )}
        {!problem && <div className="bible-audio-line" aria-hidden="true"><span style={{ width: `${percent}%` }} /></div>}
      </>}
    </div>
  )
}
