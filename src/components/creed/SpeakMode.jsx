import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Check, Mic, Pause, RotateCcw, X } from 'lucide-react'
import { useT } from '../../i18n'
import { useCreedListener } from '../../hooks/useCreedListener'
import { detectLang } from '../../lib/detectLang'
import { haptic } from '../../lib/haptics'
import { mediaSupported } from '../../lib/media'
import { isNativeApp } from '../../lib/platform'
import { isTitle, plain, tokens } from '../../lib/speech/creedMatch'
import BodyPortal from '../common/BodyPortal'
import VoicePlayer from '../common/VoicePlayer'
import HeavenLight from './HeavenLight'
import '../prayer/mode/mode.css'
import './speak.css'

const canListen = () => typeof WebAssembly === 'object' && typeof Worker !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && !!(window.AudioContext || window.webkitAudioContext)

// Eine Zeile. Wörter werden beim Sprechen golden; ist sie fertig, löst sich der Satz und steigt ins Licht.
const Line = memo(function Line({ line, index, state, lit, fresh, onTap }) {
  const { t } = useT()
  const parts = useMemo(() => tokens(line.body), [line.body])
  const on = useMemo(() => new Set(lit ? lit.split(',').map(Number) : []), [lit])
  if (isTitle(line)) return <h2 className={`cs-title${state === 'done' ? ' done' : ''}`} data-line={index}>{plain(line.body)}</h2>
  const done = state === 'done'
  return (
    <div className={`cs-line ${state}${fresh ? ' fresh' : ''}`} data-line={index} role="checkbox" aria-checked={done} tabIndex={0}
      onClick={() => onTap(index)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onTap(index) } }}>
      <span className="cs-body">
        <span className="cs-text">{parts.map((p, i) => <span key={i} data-w={`${index}:${i}`} className={on.has(i) ? 'lit' : undefined}>{p.show}{' '}</span>)}</span>
        {fresh && <span className="cs-ghost" aria-hidden="true">{plain(line.body)}</span>}
        {line.bible_reference && <small className="cs-ref">{line.bible_reference}</small>}
      </span>
      <i className="cs-tick" aria-hidden="true" title={t('Abhaken')}><Check size={17} strokeWidth={3} /></i>
    </div>
  )
})

// „Laut bekennen“: Zeile für Zeile aussprechen, das Gesprochene wird erkannt und abgehakt,
// und der Himmel darüber geht mit jeder Zeile weiter auf.
//   ticks     Haken dieses Bekenntnisses (useCreedTicks)
//   count     wie oft schon bekannt
//   onSave    optional: async ({ blob, duration, begun }) speichert die eigene Aufnahme
//   hasVoice  es gibt schon eine eigene Aufnahme
export default function SpeakMode({ creed, lines, ticks, count, hasVoice, onSave, onClose }) {
  const { t } = useT()
  const [phase, setPhase] = useState('intro') // intro | run | end
  const [keep, setKeep] = useState(false)
  const [byHand, setByHand] = useState(false)
  const [here, setHere] = useState(-1) // Zeile, in der die Stimme gerade ist
  const [lit, setLit] = useState({}) // Zeile → erkannte Wörter
  const [fresh, setFresh] = useState(() => new Set())
  const [cached, setCached] = useState(true)
  const [result, setResult] = useState(null) // { recording, broken, seconds, have, all }
  const sky = useRef(null)
  const rootRef = useRef(null)
  const scrollRef = useRef(null)
  const startedAt = useRef(0)
  const ending = useRef(false)

  const { ticked, have, need, tick, untick, reset } = ticks
  const real = useMemo(() => lines.map((l, i) => (isTitle(l) ? -1 : i)).filter(i => i >= 0), [lines])
  const german = useMemo(() => { const l = detectLang(lines.map(x => plain(x.body)).join(' ')); return !l || l === 'de' }, [lines])
  const able = german && canListen()
  const doneAt = i => ticked.has(lines[i].id)

  // Die helle Zeile: dort, wo die Stimme ist. Ist sie fertig, die nächste offene.
  const current = useMemo(() => {
    const open = real.filter(i => !ticked.has(lines[i].id))
    if (here >= 0 && open.includes(here)) return here
    return open.find(i => i > here) ?? open[0] ?? -1
  }, [real, ticked, lines, here])
  const live = useRef({}); live.current = { ticked, current, phase }

  // Zeile ist ausgesprochen
  const complete = useCallback(list => {
    const { ticked: before } = live.current
    const fresh = list.filter(i => !isTitle(lines[i]) && !before.has(lines[i].id))
    if (!fresh.length) return
    const now = new Set([...before, ...fresh.map(i => lines[i].id)])
    for (const i of fresh) {
      const el = scrollRef.current?.querySelector(`[data-line="${i}"] .cs-text`)
      // Letzte Zeile eines Abschnitts: der Himmel reißt weiter auf
      let a = i; while (a > 0 && !isTitle(lines[a])) a--
      let b = i; while (b + 1 < lines.length && !isTitle(lines[b + 1])) b++
      const section = lines.slice(a, b + 1).every(l => isTitle(l) || now.has(l.id))
      if (el) sky.current?.line(el.getBoundingClientRect(), section)
    }
    haptic(now.size >= real.length ? 'success' : 'light')
    setFresh(new Set(fresh))
    tick(fresh.map(i => lines[i].id))
  }, [lines, real, tick])

  const onUpdate = useCallback(({ fresh, spoken, at, matcher }) => {
    const { ref } = matcher
    const byLine = {}
    for (const j of spoken) (byLine[ref[j].line] ||= new Set()).add(ref[j].tok)
    const line = at >= 0 ? ref[at].line : -1
    setLit(prev => {
      const next = { ...prev }
      let changed = false
      for (const [l, set] of Object.entries(byLine)) {
        const v = [...set].sort((a, b) => a - b).join(',')
        if (next[l] !== v) { next[l] = v; changed = true }
      }
      return changed ? next : prev
    })
    if (line >= 0) {
      setHere(line)
      const w = scrollRef.current?.querySelector(`[data-w="${line}:${ref[at].tok}"]`)
      if (w && w !== live.current.word) { live.current.word = w; const b = w.getBoundingClientRect(); sky.current?.word(b.left + b.width / 2, b.top + b.height / 2) }
    }
    if (fresh.length) complete(fresh)
  }, [complete])

  const mic = useCreedListener({ lines, title: creed.title, onUpdate })

  function begin(voice, again) {
    if (again || have === need) { reset(); setLit({}) }
    setHere(-1); setFresh(new Set()); setByHand(!voice)
    startedAt.current = Date.now(); ending.current = false
    setPhase('run')
    if (voice) mic.start({ keep })
  }

  async function finish() {
    if (ending.current) return
    ending.current = true
    const out = await mic.stop()
    const n = live.current.ticked.size
    if (!n && !out.recording) { onClose(); return }
    setResult({ ...out, seconds: (Date.now() - startedAt.current) / 1000, have: n, all: n >= need })
    setPhase('end')
  }

  // Alles gesprochen: das Licht noch wirken lassen, dann der Abschluss
  const full = phase === 'run' && have === need && need > 0
  useEffect(() => {
    if (!full) return undefined
    const id = setTimeout(finish, 2600)
    return () => clearTimeout(id)
  }, [full]) // eslint-disable-line

  const tap = useCallback(i => {
    if (live.current.phase !== 'run') return
    if (live.current.ticked.has(lines[i].id)) { untick(lines[i].id); mic.forget(i); setHere(i); setLit(p => ({ ...p, [i]: '' })); return }
    complete([i])
    setHere(i)
    const next = lines.findIndex((l, k) => k > i && !isTitle(l))
    if (next > 0) mic.moveTo(next)
  }, [lines, complete, untick, mic.forget, mic.moveTo]) // eslint-disable-line

  function restart() {
    reset(); setLit({}); setHere(-1); setFresh(new Set()); startedAt.current = Date.now()
    if (mic.state !== 'off' && mic.state !== 'error') mic.start({ keep })
  }

  // Helle Zeile in die Mitte rollen, außer man blättert gerade selbst
  const touched = useRef(0)
  const roll = useCallback((smooth = true) => {
    const box = scrollRef.current
    const el = box?.querySelector(`[data-line="${live.current.current}"]`)
    if (!el || Date.now() - touched.current < 3500) return
    const b = box.getBoundingClientRect(), r = el.getBoundingClientRect()
    box.scrollBy({ top: r.top - b.top - b.height * 0.52 + Math.min(r.height, b.height * 0.4) / 2, behavior: smooth && !window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'auto' })
  }, [])
  useLayoutEffect(() => { if (phase === 'run') { touched.current = 0; roll(false) } }, [phase, roll])
  useEffect(() => { if (phase === 'run') roll() }, [current, phase, roll])

  // Bildschirm anlassen
  useEffect(() => {
    if (phase !== 'run') return undefined
    let lock = null, gone = false
    const get = async () => {
      if (document.hidden) return
      try { const l = await navigator.wakeLock?.request('screen'); if (gone) l?.release(); else lock = l } catch { /* nicht überall erlaubt */ }
    }
    get()
    document.addEventListener('visibilitychange', get)
    return () => { gone = true; document.removeEventListener('visibilitychange', get); lock?.release?.().catch(() => {}) }
  }, [phase])

  // Lautstärke am Mikrofon-Knopf
  const listening = mic.state === 'on'
  useEffect(() => {
    if (!listening) return undefined
    let raf
    const loop = () => { raf = requestAnimationFrame(loop); rootRef.current?.style.setProperty('--lvl', mic.level.current.toFixed(2)) }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [listening, mic.level])

  useEffect(() => {
    if (!able) return
    if (isNativeApp) { mic.prepare(); return }
    window.caches?.open('oikos-speech').then(c => c.keys()).then(k => { setCached(k.length > 0); if (k.length) mic.prepare() }).catch(() => {})
  }, []) // eslint-disable-line

  const quit = () => { if (phase === 'run' && (have > 0 || mic.recording) && !byHand) finish(); else onClose() }
  const esc = useRef(quit); esc.current = quit
  useEffect(() => {
    const key = e => { if (e.key === 'Escape') { e.stopPropagation(); esc.current() } }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [])

  const open = phase === 'intro' ? 0.05 : phase === 'end' ? (result.all ? 1.16 : 0.06 + 0.85 * (have / need)) : full ? 1.16 : 0.05 + 0.87 * (have / (need || 1))
  const part = have > 0 && have < need

  return (
    <BodyPortal>
      <div ref={rootRef} className={`pm cs ${phase}`} role="dialog" aria-modal="true" aria-label={t('Laut bekennen')} data-no-swipe-back data-no-pager-swipe>
        <HeavenLight ref={sky} open={open} levelRef={mic.level} />
        <header className="pm-top cs-top">
          <button type="button" className="pm-round" aria-label={t('Schließen')} onClick={quit}><X size={21} /></button>
          {phase === 'run' && <p className="pm-count">{t('{n} von {m}', { n: have, m: need })}<small className="cs-name">{creed.title}</small></p>}
          <span style={{ width: 44, flexShrink: 0 }}>
            {phase === 'run' && have > 0 && !full && <button type="button" className="pm-round" aria-label={t('Von vorn')} title={t('Von vorn')} onClick={restart}><RotateCcw size={19} /></button>}
          </span>
        </header>

        {phase === 'intro' && (
          <div className="pm-scroll hide-scrollbar cs-low">
            <div className="pm-col cs-pad">
              <h1 className="pm-h1">{t('Laut bekennen')}</h1>
              <p className="pm-lead">{able ? t('Lies „{title}“ laut vor. Jede Zeile, die du aussprichst, wird erkannt und abgehakt.', { title: creed.title }) : t('Sprich „{title}“ laut aus und tippe jede Zeile an, die du bekannt hast.', { title: creed.title })}</p>
              <blockquote className="cs-verse">{t('„Tod und Leben steht in der Zunge Gewalt …“')}<cite>{t('Sprüche 18,21')}</cite></blockquote>
              {!german && <p className="cs-hint">{t('Automatisch abhaken geht bisher nur bei deutschen Texten.')}</p>}
              {able && onSave && mediaSupported() && (
                <label className="cs-switch">
                  <span><b>{t('Aufnahme behalten')}</b><small>{t('Dann kann dir später deine eigene Stimme vorlesen.')}</small></span>
                  <input type="checkbox" role="switch" checked={keep} onChange={e => setKeep(e.target.checked)} /><i aria-hidden="true" />
                </label>
              )}
              <div className="cs-go">
                {part && !keep && <button type="button" className="pm-gold" onClick={() => begin(able)}>{t('Weitermachen')}<small>{t('{n} von {m} heute schon bekannt', { n: have, m: need })}</small></button>}
                <button type="button" className={part && !keep ? 'cs-plain' : 'pm-gold'} onClick={() => begin(able, true)}>{part && !keep ? t('Von vorn beginnen') : t('Beginnen')}</button>
                {able && <button type="button" className="cs-plain" onClick={() => begin(false)}>{t('Ohne Mikrofon, selbst abhaken')}</button>}
              </div>
              {able && <p className="cs-hint">{keep ? t('Deine Stimme wird nur auf deinem Gerät erkannt. Die Aufnahme wird erst gespeichert, wenn du es am Ende bestätigst.') : t('Deine Stimme wird nur auf deinem Gerät erkannt und nirgendwohin gesendet.')}{!cached && !isNativeApp ? ` ${t('Beim ersten Mal werden dafür einmalig 32 MB geladen.')}` : ''}</p>}
            </div>
          </div>
        )}

        {phase === 'run' && (
          <>
            <div ref={scrollRef} className="cs-scroll hide-scrollbar" onTouchMove={() => { touched.current = Date.now() }} onWheel={() => { touched.current = Date.now() }}>
              <div className="cs-lines">
                {lines.map((l, i) => {
                  const section = isTitle(l)
                  let state
                  if (section) { let b = i + 1; while (b < lines.length && !isTitle(lines[b]) && doneAt(b)) b++; state = b > i + 1 && (b === lines.length || isTitle(lines[b])) ? 'done' : '' } else state = doneAt(i) ? 'done' : i === current ? 'now' : 'todo'
                  return <Line key={l.id} line={l} index={i} state={state} lit={lit[i]} fresh={fresh.has(i)} onTap={tap} />
                })}
              </div>
            </div>
            <footer className={`cs-foot${full ? ' gone' : ''}`}>
              <p className="cs-say" role="status">{say({ t, mic, byHand })}</p>
              <div className="cs-bar">
                <span className="cs-side">{mic.recording && <span className="cs-rec"><i />{t('Aufnahme')}</span>}</span>
                {byHand
                  ? <button type="button" className="cs-mic tickit" aria-label={t('Zeile abhaken')} disabled={current < 0} onClick={() => tap(current)}><Check size={32} strokeWidth={2.8} /></button>
                  : (
                    <button type="button" className={`cs-mic ${mic.state}`} disabled={mic.state === 'loading'}
                      aria-label={listening ? t('Pausieren') : t('Weiter zuhören')}
                      onClick={() => (listening ? mic.pause() : mic.state === 'paused' ? mic.resume() : mic.start({ keep }))}>
                      {mic.state === 'loading' && <span className="pm-spin" />}
                      {mic.state !== 'loading' && (listening ? <Pause size={27} fill="currentColor" strokeWidth={0} /> : <Mic size={28} />)}
                    </button>
                  )}
                <span className="cs-side right"><button type="button" className="cs-plain" onClick={finish}>{t('Fertig')}</button></span>
              </div>
            </footer>
          </>
        )}

        {phase === 'end' && <End t={t} result={result} need={need} count={count} hasVoice={hasVoice} onSave={onSave} onClose={onClose} onGo={() => begin(!byHand && !!able)} />}
      </div>
    </BodyPortal>
  )
}

function say({ t, mic, byHand }) {
  if (byHand) return t('Sprich die helle Zeile aus und hake sie ab.')
  if (mic.state === 'loading') return mic.progress && !mic.progress.stored && mic.progress.value < 1 ? t('Spracherkennung wird geladen … {n} %', { n: Math.round(mic.progress.value * 100) }) : t('Einen Moment …')
  if (mic.state === 'paused') return t('Pausiert')
  if (mic.error === 'mic') return t('Kein Zugriff auf das Mikrofon. Du kannst die Zeilen auch antippen.')
  if (mic.error === 'model') return t('Die Spracherkennung konnte nicht geladen werden. Du kannst die Zeilen auch antippen.')
  return t('Ich höre zu. Nicht erkannt? Zeile antippen.')
}

function End({ t, result, need, count, hasVoice, onSave, onClose, onGo }) {
  const { recording, broken, seconds, have, all } = result
  const [saving, setSaving] = useState(null) // null | busy | done | error
  const url = useMemo(() => (recording ? URL.createObjectURL(recording.blob) : null), [recording])
  useEffect(() => () => { if (url) URL.revokeObjectURL(url) }, [url])
  const minutes = Math.max(1, Math.round(seconds / 60))
  async function save() {
    setSaving('busy')
    try { await onSave(recording); setSaving('done'); haptic('success') } catch (e) { console.error('[creed] save voice', e); setSaving('error') }
  }
  return (
    <div className="pm-scroll hide-scrollbar cs-low">
      <div className="pm-col cs-pad cs-end">
        <h1 className="pm-h1">{all ? t('Amen') : t('{n} von {m} bekannt', { n: have, m: need })}</h1>
        {all && <p className="pm-lead">{need === 1 ? t('1 Zeile laut bekannt') : t('{n} Zeilen laut bekannt', { n: need })} · {minutes === 1 ? t('1 Minute') : t('{n} Minuten', { n: minutes })}{count > 0 ? ` · ${t('{n}× bekannt', { n: count })}` : ''}</p>}
        <blockquote className="cs-verse">{t('„… also soll das Wort, so aus meinem Munde geht, auch sein. Es soll nicht wieder zu mir leer kommen, sondern tun, was mir gefällt, und soll ihm gelingen, dazu ich’s sende.“')}<cite>{t('Jesaja 55,11')}</cite></blockquote>
        {recording && saving !== 'done' && (
          <div className="cs-card">
            <b>{t('Deine Aufnahme')}</b>
            <VoicePlayer src={url} duration={recording.duration} maxWidth="100%" color="#FFCE73" />
            <p className="cs-hint">{hasVoice ? t('Sie ersetzt deine bisherige Aufnahme. Nur du kannst sie hören.') : t('Nur du kannst diese Aufnahme hören.')}{!all ? ` ${t('Es fehlen noch Zeilen.')}` : ''}</p>
            {saving === 'error' && <p className="cs-hint" role="alert">{t('Speichern hat nicht geklappt. Bitte versuch es noch einmal.')}</p>}
            <button type="button" className="pm-gold" disabled={saving === 'busy'} onClick={save}>{saving === 'busy' ? t('Wird gespeichert …') : t('Aufnahme speichern')}</button>
          </div>
        )}
        {saving === 'done' && <p className="cs-saved" role="status"><Check size={17} strokeWidth={3} /> {t('Gespeichert. Beim Vorlesen kannst du jetzt „Meine Stimme“ wählen.')}</p>}
        {broken && <p className="cs-hint">{t('Die Aufnahme wurde unterbrochen und nicht behalten.')}</p>}
        <div className="cs-go">
          {!all && !recording && <button type="button" className="pm-gold" onClick={onGo}>{t('Weitermachen')}</button>}
          <button type="button" className={recording && saving !== 'done' ? 'cs-plain' : all || recording ? 'pm-gold' : 'cs-plain'} onClick={onClose}>{recording && saving !== 'done' ? t('Aufnahme verwerfen') : t('Fertig')}</button>
        </div>
      </div>
    </div>
  )
}
