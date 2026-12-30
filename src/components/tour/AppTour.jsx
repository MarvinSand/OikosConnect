import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Check, ChevronLeft, Pointer, X } from 'lucide-react'
import BodyPortal from '../common/BodyPortal'
import Confetti from '../ui/Confetti'
import Scene from '../home/welcome/Scene'
import Verse from '../home/welcome/Verse'
import { useAuth } from '../../hooks/useAuth'
import { haptic } from '../../lib/haptics'
import { useT } from '../../i18n'
import TourMapTask from './TourMapTask'
import { getEnd, getSteps, getWelcome } from './steps'
import '../engage/engage.css'
import '../home/welcome/welcome.css'
import './tour.css'

const GAP = 10 // Abstand zwischen Ausschnitt und Karte
const PHONE = '(max-width: 767px)'
const VERSE_BAR = '.verse-action-bar' // Fenster zum angetippten Vers

const same = (a, b) => (!a && !b) || (a && b && ['x', 'y', 'w', 'h'].every(k => Math.abs(a[k] - b[k]) < 1))
const visible = sel => [...document.querySelectorAll(sel)].find(el => el.getClientRects().length)

function scroller(el) {
  for (let n = el.parentElement; n; n = n.parentElement) {
    if (n.scrollHeight > n.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(n).overflowY)) return n
  }
  return null
}

// Die Seite, die in der Mitte des Bildschirms gerade scrollt (Nachbarseiten im Wisch-Pager zählen nicht)
function pageScroller() {
  const page = visible('[data-tour="page"]')
  if (!page) return null
  const p = page.getBoundingClientRect()
  const el = document.elementFromPoint(p.left + p.width / 2, p.top + p.height * 0.45)
  return el && page.contains(el) ? scroller(el) : null
}

// Findet das hervorzuhebende Element und liefert den Ausschnitt. Mit `align` wird es vorher
// ins Bild gerückt. Läuft fortlaufend, weil Seiten nachladen und sich dabei verschieben.
function measure(step, card, align) {
  const page = visible('[data-tour="page"]')
  if (!page) return { hole: null, tab: null }
  const phone = window.matchMedia(PHONE).matches
  const floor = phone && card ? card.getBoundingClientRect().top - GAP : window.innerHeight
  let hole = null

  const el = step.target && visible(step.target)
  if (el) {
    const box = scroller(el)
    if (box && align) {
      const top = el.getBoundingClientRect().top
      const ceil = box.getBoundingClientRect().top
      const want = step.page ? ceil + 64 : ceil + Math.max(12, (floor - ceil - el.offsetHeight) / 2)
      if (Math.abs(top - want) > 2) box.scrollTop += top - want
    }
    if (!step.page) {
      const pad = 6
      const r = el.getBoundingClientRect()
      hole = { x: Math.max(4, r.left - pad), y: r.top - pad, w: Math.min(r.width + pad * 2, window.innerWidth - 8), h: r.height + pad * 2, r: Math.min(26, r.height / 2 + pad) }
    }
  }
  const t = step.tab && visible(`[data-tour-tab="${step.tab}"]`)?.getBoundingClientRect()
  const slim = t && phone ? Math.max(0, (t.width - 54) / 2) : 0
  return { hole, tab: t ? { x: t.left + slim, y: t.top + 2, w: t.width - slim * 2, h: t.height - 4, r: 16 } : null }
}

// Fährt die Seite einmal hinunter und wieder hoch, bis jemand selbst scrollt
function panPage() {
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return () => {}
  const box = pageScroller()
  const far = box ? Math.min(box.scrollHeight - box.clientHeight, box.clientHeight * 1.1) : 0
  if (far < 60) return () => {}
  const ease = x => (x < 0.5 ? 2 * x * x : 1 - (2 - 2 * x) ** 2 / 2)
  const start = performance.now()
  let id = requestAnimationFrame(function run(now) {
    const s = (now - start) / 1000
    box.scrollTop = s < 2.8 ? far * ease(s / 2.8) : s < 3.3 ? far : far * (1 - ease(Math.min(1, (s - 3.3) / 1.5)))
    if (s < 4.8) id = requestAnimationFrame(run)
  })
  return () => cancelAnimationFrame(id)
}

// Geführte Tour zum Mitmachen: zeigt je Station die echte Seite und erklärt, wofür sie da
// ist. Zwischendurch tippt man selbst (Navigation, Vers, erste Oikos Map). Inhalte: steps.js
export default function AppTour({ first = false, onClose }) {
  const { t, lang } = useT()
  const { user } = useAuth()
  const navigate = useNavigate()
  const steps = useMemo(getSteps, [lang]) // eslint-disable-line react-hooks/exhaustive-deps
  const [i, setI] = useState(-1) // -1 = Begrüßung, steps.length = Abschluss
  const [phase, setPhase] = useState('show') // go = erst selbst hintippen, task = eigenes Fenster, done = geschafft
  const [did, setDid] = useState([]) // geschaffte Mitmach-Schritte für den Abschluss
  const [more, setMore] = useState(false)
  const [spot, setSpot] = useState({ hole: null, tab: null })
  const card = useRef(null)
  const step = steps[i]
  const onPage = !!step && phase !== 'task' // App dahinter sichtbar (sonst Vollbild)

  function enter(n, ph = 'show', path = steps[n]?.path) {
    haptic(n === steps.length || ph === 'done' ? 'success' : 'light')
    setMore(false)
    setSpot({ hole: null, tab: null })
    setI(n)
    setPhase(ph)
    if (path && ph !== 'go') navigate(path, { replace: true })
  }
  const next = () => {
    if (phase === 'go') enter(i)
    else if (phase === 'show' && step?.task === 'map') { haptic('light'); setPhase('task') }
    else skip()
  }
  const skip = () => enter(i + 1, steps[i + 1]?.go ? 'go' : 'show')
  const back = () => enter(phase === 'done' ? i : i - 1)
  const finish = () => { onClose(); navigate('/', { replace: true }) }
  const achieve = key => setDid(d => (d.includes(key) ? d : [...d, key]))

  // Auf den Stationen lässt sich die Seite ansehen und scrollen, aber nur antippen, was
  // gerade dran ist. Vollbild-Schritte sperren die App dahinter ganz.
  const click = useRef(null)
  click.current = e => {
    const root = document.getElementById('root')
    if (!onPage || !root?.contains(e.target)) return
    if (step.free && phase !== 'go' && e.target.closest(step.free)) return
    e.preventDefault()
    e.stopPropagation()
    if (phase === 'go' ? e.target.closest(`[data-tour-tab="${step.tab}"]`) : step.target && !step.page && e.target.closest(step.target)) next()
  }
  useEffect(() => {
    const onClick = e => click.current(e)
    document.addEventListener('click', onClick, true)
    return () => document.removeEventListener('click', onClick, true)
  }, [])
  useEffect(() => {
    const root = document.getElementById('root')
    const off = onPage ? ['data-no-pager-swipe', 'data-no-swipe-back'] : ['inert']
    off.forEach(a => root?.setAttribute(a, ''))
    return () => off.forEach(a => root?.removeAttribute(a))
  }, [onPage])

  useEffect(() => {
    if (!onPage) return undefined
    let align = phase === 'show' // nur am Anfang ausrichten, danach scrollt der Mensch
    let stopPan = () => {}
    let id
    const tick = () => {
      setSpot(old => { const now = measure(step, card.current, align); return same(old.hole, now.hole) && same(old.tab, now.tab) ? old : now })
      if (phase === 'show' && step.task === 'verse' && visible(VERSE_BAR)) { achieve(step.key); haptic('success'); setPhase('done') }
    }
    const mine = () => { align = false; stopPan() }
    const wait = setTimeout(() => {
      if (phase === 'show' && !step.target) { const box = pageScroller(); if (box) box.scrollTop = 0 }
      tick()
      id = setInterval(tick, 100)
    }, phase === 'go' ? 60 : 420)
    const pan = step.pan && phase === 'show' ? setTimeout(() => { stopPan = panPage() }, 1500) : 0
    const settle = setTimeout(() => { align = false }, 3500)
    window.addEventListener('touchstart', mine, { passive: true })
    window.addEventListener('wheel', mine, { passive: true })
    return () => {
      [wait, pan, settle].forEach(clearTimeout)
      clearInterval(id)
      stopPan()
      window.removeEventListener('touchstart', mine)
      window.removeEventListener('wheel', mine)
    }
  }, [step, phase, onPage])

  useEffect(() => { card.current?.focus({ preventScroll: true }) }, [i, phase])
  useEffect(() => {
    const onKey = e => {
      if (e.target.closest?.('input, textarea')) return
      if (e.key === 'Escape') finish()
      else if (!onPage && i >= 0) return
      else if (e.key === 'ArrowRight' && i < steps.length) next()
      else if (e.key === 'ArrowLeft' && i > 0) back()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  if (!step) {
    const end = i === steps.length
    const c = end ? getEnd() : getWelcome()
    const name = (user?.user_metadata?.full_name || '').trim().split(/\s+/)[0]
    return (
      <BodyPortal>
        <div ref={card} tabIndex={-1} className="tour-full" role="dialog" aria-modal="true" aria-labelledby="tour-title" key={end ? 'end' : 'start'}>
          {end && <Confetti show />}
          <div className="tour-full-in hide-scrollbar">
            <div className="wl-pic on tour-pic"><Scene id={end ? 'live' : 'map'} /></div>
            <h1 id="tour-title">{end ? t('Schön, dass du da bist!') : first && name ? t('Willkommen, {name}!', { name }) : t('Willkommen bei Oikos Connect')}</h1>
            <p>{c.text}</p>
            {end && did.length > 0 && (
              <ul className="tour-did">{steps.filter(s => did.includes(s.key)).map(s => <li key={s.key}><Check size={16} strokeWidth={3} />{s.done.chip}</li>)}</ul>
            )}
            <Verse verse={c.verse} />
          </div>
          <div className="tour-full-foot">
            <button type="button" className="eg-btn wide press-scale" onClick={() => (end ? finish() : enter(0))}>{end ? t('Los geht’s') : t('Tour starten')}</button>
            {end
              ? <p>{t('Die Tour findest du jederzeit wieder in den Einstellungen.')}</p>
              : <button type="button" className="tour-skip" onClick={finish}>{t('Überspringen')}</button>}
          </div>
        </div>
      </BodyPortal>
    )
  }

  if (phase === 'task') {
    return (
      <BodyPortal>
        <div ref={card} tabIndex={-1} className="tour-full" role="dialog" aria-modal="true" aria-labelledby="tour-title">
          <TourMapTask onLater={skip} onDone={mapId => { achieve(step.key); enter(i, 'done', `/map/${mapId}`) }} />
        </div>
      </BodyPortal>
    )
  }

  const { hole, tab } = spot
  const go = phase === 'go'
  const now = phase === 'done' ? step.done : step
  const hint = go ? t('Tippe in der Leiste auf das leuchtende Symbol.') : phase === 'show' && step.hint
  const box = r => ({ transform: `translate(${r.x}px, ${r.y}px)`, width: r.w, height: r.h, borderRadius: r.r })
  return (
    <BodyPortal>
      <div className="tour" role="dialog" aria-labelledby="tour-title">
        {(go || hole) && (
          <svg className={`tour-shade${go ? ' go' : ''}`} aria-hidden="true">
            <mask id="tour-mask">
              <rect width="100%" height="100%" fill="#fff" />
              {hole && !go && <rect x={hole.x} y={hole.y} width={hole.w} height={hole.h} rx={hole.r} />}
              {tab && <rect x={tab.x} y={tab.y} width={tab.w} height={tab.h} rx={tab.r} />}
            </mask>
            <rect width="100%" height="100%" mask="url(#tour-mask)" />
          </svg>
        )}
        {hole && !go && <span className="tour-ring" style={box(hole)} />}
        {tab && <span className={`tour-ring${go ? ' go' : ''}`} style={box(tab)} />}

        <section ref={card} tabIndex={-1} key={`${i}${phase}`} className={`tour-card${phase === 'show' ? ' late' : ''}${phase !== 'go' && step.lift ? ' lift' : ''}${phase === 'done' && step.task === 'verse' ? ' up' : ''}`}>
          <div className="tour-bar" aria-hidden="true">{steps.map((s, n) => <i key={s.key} className={n < i || (n === i && !go) ? 'on' : ''} />)}</div>
          <button type="button" className="tour-x" onClick={finish} aria-label={t('Tour beenden')}><X size={19} /></button>
          <div className="tour-body hide-scrollbar">
            <p className="tour-step">{go ? t('Als Nächstes') : phase === 'done' ? t('Geschafft') : t('{n} von {all}', { n: i + 1, all: steps.length })}</p>
            <h2 id="tour-title">{now.title}</h2>
            {!go && (
              <p className="tour-text">
                {now.text}{' '}
                {phase === 'show' && !more && <button type="button" className="tour-more" onClick={() => setMore(true)}>{t('Mehr dazu')}</button>}
              </p>
            )}
            {hint && <p className="tour-hint"><Pointer size={18} />{hint}</p>}
            {more && (
              <div className="tour-why">
                <h3>{t('Unsere Vision')}</h3>
                <p>{step.vision}</p>
                <h3>{t('Was die Bibel dazu sagt')}</h3>
                <p>{step.why}</p>
                <Verse verse={step.verse} />
              </div>
            )}
          </div>
          <div className="tour-nav">
            {i > 0 && <button type="button" className="tour-back" onClick={back} aria-label={t('Zurück')}><ChevronLeft size={23} /></button>}
            {step.task === 'map' && phase === 'show' && <button type="button" className="eg-btn soft press-scale" onClick={skip}>{t('Später')}</button>}
            <button type="button" className={`eg-btn press-scale${go || (hint && step.task) ? ' soft' : ''}`} onClick={next}>
              {phase === 'show' && step.task === 'map' ? t('Jetzt anlegen') : i === steps.length - 1 ? t('Fertig') : t('Weiter')}
            </button>
          </div>
        </section>
      </div>
    </BodyPortal>
  )
}
