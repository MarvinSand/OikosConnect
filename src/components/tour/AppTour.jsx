import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ChevronDown, X } from 'lucide-react'
import BodyPortal from '../common/BodyPortal'
import Confetti from '../ui/Confetti'
import Scene from '../home/welcome/Scene'
import Verse from '../home/welcome/Verse'
import { useAuth } from '../../hooks/useAuth'
import { haptic } from '../../lib/haptics'
import { useT } from '../../i18n'
import { getEnd, getSteps, getWelcome } from './steps'
import '../engage/engage.css'
import '../home/welcome/welcome.css'
import './tour.css'

const GAP = 10 // Abstand zwischen Ausschnitt und Karte
const PHONE = '(max-width: 767px)'

const same = (a, b) => (!a && !b) || (a && b && ['x', 'y', 'w', 'h'].every(k => Math.abs(a[k] - b[k]) < 1))
const visible = sel => [...document.querySelectorAll(sel)].find(el => el.getClientRects().length)

function scroller(el) {
  for (let n = el.parentElement; n; n = n.parentElement) {
    if (n.scrollHeight > n.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(n).overflowY)) return n
  }
  return null
}

// Findet das hervorzuhebende Element, rückt es ins Bild und liefert den Ausschnitt.
// Läuft fortlaufend, weil Seiten nachladen und sich dabei verschieben.
function measure(step, card) {
  const page = visible('[data-tour="page"]')
  if (!page) return { hole: null, tab: null }
  const phone = window.matchMedia(PHONE).matches
  const p = page.getBoundingClientRect()
  const floor = phone && card ? card.getBoundingClientRect().top - GAP : window.innerHeight
  let hole = { x: p.left, y: p.top, w: p.width, h: Math.min(p.bottom, floor) - p.top, r: 0 }

  const el = step.target && visible(step.target)
  if (el) {
    const box = scroller(el)
    if (box) {
      const top = el.getBoundingClientRect().top
      const ceil = box.getBoundingClientRect().top
      const want = step.page ? ceil + 64 : ceil + Math.max(12, (floor - ceil - el.offsetHeight) / 2)
      if (Math.abs(top - want) > 2) box.scrollTop += top - want
    }
    const r = el.getBoundingClientRect()
    if (step.page) hole = { ...hole, y: r.top, h: Math.min(p.bottom, floor) - r.top }
    else {
      const pad = 6
      const y = Math.max(p.top, r.top - pad)
      hole = { x: Math.max(4, r.left - pad), y, w: Math.min(r.width + pad * 2, window.innerWidth - 8), h: Math.min(r.bottom + pad, floor) - y, r: Math.min(26, r.height / 2 + pad), ring: true }
    }
  }
  const t = step.tab && visible(`[data-tour-tab="${step.tab}"]`)?.getBoundingClientRect()
  const slim = t && phone ? Math.max(0, (t.width - 54) / 2) : 0
  return { hole: hole.h > 24 ? hole : null, tab: t ? { x: t.left + slim, y: t.top + 2, w: t.width - slim * 2, h: t.height - 4, r: 16 } : null }
}

// Geführte Tour: springt durch die Bereiche der App und erklärt je Station, wofür sie
// da ist, welche Vision dahintersteht und was die Bibel dazu sagt. Inhalte: steps.js
export default function AppTour({ first = false, onClose }) {
  const { t, lang } = useT()
  const { user } = useAuth()
  const navigate = useNavigate()
  const steps = useMemo(getSteps, [lang]) // eslint-disable-line react-hooks/exhaustive-deps
  const [i, setI] = useState(-1) // -1 = Begrüßung, steps.length = Abschluss
  const [more, setMore] = useState(false)
  const [spot, setSpot] = useState({ hole: null, tab: null })
  const card = useRef(null)
  const step = steps[i]

  function to(n) {
    haptic(n === steps.length ? 'success' : 'light')
    setMore(false)
    setSpot({ hole: null, tab: null }) // Ausschnitt schließt sich, während die Seite wechselt
    setI(n)
    if (steps[n]) navigate(steps[n].path, { replace: true })
  }
  const finish = () => { onClose(); navigate('/', { replace: true }) }

  // Die App dahinter ist nur Kulisse: nicht bedienbar, nicht per Tastatur erreichbar
  useEffect(() => {
    const root = document.getElementById('root')
    root?.setAttribute('inert', '')
    return () => root?.removeAttribute('inert')
  }, [])

  useEffect(() => {
    if (!step) return undefined
    const tick = () => setSpot(old => { const next = measure(step, card.current); return same(old.hole, next.hole) && same(old.tab, next.tab) ? old : next })
    let id
    const wait = setTimeout(() => {
      if (step.top) document.querySelectorAll('[data-tour="page"] *').forEach(el => { if (el.scrollTop > 0) el.scrollTop = 0 })
      tick()
      id = setInterval(tick, 120)
    }, 420)
    return () => { clearTimeout(wait); clearInterval(id) }
  }, [step])

  useEffect(() => { card.current?.focus({ preventScroll: true }) }, [i])
  useEffect(() => {
    const onKey = e => {
      if (e.key === 'Escape') finish()
      else if (e.key === 'ArrowRight' && i < steps.length) to(i + 1)
      else if (e.key === 'ArrowLeft' && i > 0) to(i - 1)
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
            <Verse verse={c.verse} />
          </div>
          <div className="tour-full-foot">
            <button type="button" className="eg-btn wide press-scale" onClick={() => (end ? finish() : to(0))}>{end ? t('Los geht’s') : t('Tour starten')}</button>
            {end
              ? <p>{t('Die Tour findest du jederzeit wieder in den Einstellungen.')}</p>
              : <button type="button" className="tour-skip" onClick={finish}>{t('Überspringen')}</button>}
          </div>
        </div>
      </BodyPortal>
    )
  }

  const { hole, tab } = spot
  const box = r => ({ transform: `translate(${r.x}px, ${r.y}px)`, width: r.w, height: r.h, borderRadius: r.r })
  return (
    <BodyPortal>
      <div className="tour" role="dialog" aria-modal="true" aria-labelledby="tour-title">
        <svg className="tour-shade" aria-hidden="true">
          <mask id="tour-mask">
            <rect width="100%" height="100%" fill="#fff" />
            {hole && <rect className="tour-hole" x={hole.x} y={hole.y} width={hole.w} height={hole.h} rx={hole.r} />}
            {tab && <rect className="tour-hole" x={tab.x} y={tab.y} width={tab.w} height={tab.h} rx={tab.r} />}
          </mask>
          <rect width="100%" height="100%" mask="url(#tour-mask)" />
        </svg>
        {hole?.ring && <span className="tour-ring" style={box(hole)} />}
        {tab && <span className="tour-ring" style={box(tab)} />}

        <section ref={card} tabIndex={-1} className="tour-card">
          <div className="tour-bar" aria-hidden="true">{steps.map((s, n) => <i key={s.key} className={n <= i ? 'on' : ''} />)}</div>
          <button type="button" className="tour-x" onClick={finish} aria-label={t('Tour beenden')}><X size={19} /></button>
          <div className="tour-body hide-scrollbar" key={step.key}>
            <p className="tour-step">{t('{n} von {all}', { n: i + 1, all: steps.length })}</p>
            <h2 id="tour-title">{step.title}</h2>
            <p className="tour-text">{step.text}</p>
            {more && (
              <div className="tour-why">
                <h3>{t('Unsere Vision')}</h3>
                <p>{step.vision}</p>
                <h3>{t('Was die Bibel dazu sagt')}</h3>
                <p>{step.why}</p>
              </div>
            )}
            {more && <Verse verse={step.verse} />}
            <button type="button" className="tour-more" aria-expanded={more} onClick={() => setMore(m => !m)}>
              {more ? t('Weniger anzeigen') : t('Vision und Bibelstelle dazu')}<ChevronDown size={17} style={{ transform: more ? 'rotate(180deg)' : 'none' }} />
            </button>
          </div>
          <div className="tour-nav">
            <button type="button" className="eg-btn soft press-scale" onClick={() => to(i - 1)}>{t('Zurück')}</button>
            <button type="button" className="eg-btn press-scale" onClick={() => to(i + 1)}>{i === steps.length - 1 ? t('Fertig') : t('Weiter')}</button>
          </div>
        </section>
      </div>
    </BodyPortal>
  )
}
