import { Suspense, lazy, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ChevronLeft, ChevronRight, Compass } from 'lucide-react'
import { GROUPS, getFeatures, isNew } from '../../lib/features'
import { openEngage } from '../../lib/engage'
import { haptic } from '../../lib/haptics'
import { useT } from '../../i18n'
import '../engage/engage.css'
import './welcome/welcome.css'

const Scene = lazy(() => import('./welcome/Scene'))

const AUTO_MS = 5000 // so lange steht eine Karte
const REST_MS = 9000 // Ruhe nach eigenem Wischen

// „Willkommen“ auf der Startseite: alle Bereiche als Bildkarten, die von selbst
// weiterschieben. Texte: lib/features.js, Bilder: welcome/scenes.jsx.
export default function WelcomeBanner() {
  const { t, lang } = useT()
  const navigate = useNavigate()
  const features = useMemo(getFeatures, [lang]) // eslint-disable-line react-hooks/exhaustive-deps
  const [idx, setIdx] = useState(0)
  const [near, setNear] = useState(false) // Bilder erst laden, wenn der Bereich in Sicht kommt
  const [seen, setSeen] = useState(false)
  const row = useRef(null)
  const auto = useRef(0) // bis wann das Scrollen von uns selbst kommt
  const rest = useRef(0) // bis wann Ruhe ist
  const hold = useRef(false) // Maus darüber, Finger drauf oder Tastatur-Fokus

  const goal = i => {
    const el = row.current
    const card = el.children[i]
    return Math.min(card.offsetLeft - el.children[0].offsetLeft, el.scrollWidth - el.clientWidth)
  }
  function go(i, smooth = true) {
    const el = row.current
    if (!el) return
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const back = i === 0 && el.scrollLeft > el.clientWidth * 2
    setIdx(i)
    auto.current = Date.now() + 900
    if (back && !reduce) { // vom Ende zum Anfang: kurz ausblenden statt an allen Karten vorbeizurasen
      el.style.opacity = 0
      setTimeout(() => { el.scrollLeft = 0; el.style.opacity = '' }, 220)
    } else el.scrollTo({ left: goal(i), behavior: smooth && !reduce ? 'smooth' : 'auto' })
  }
  const jump = i => { rest.current = Date.now() + REST_MS; haptic('light'); go(i) }

  function onScroll() {
    if (Date.now() < auto.current) return
    const el = row.current
    const at = features.map((_, i) => Math.abs(goal(i) - el.scrollLeft))
    const best = Math.min(...at)
    rest.current = Date.now() + REST_MS
    // Am PC passen mehrere Karten nebeneinander: Die letzten teilen sich dieselbe Position.
    if (at[idx] > best + 2) setIdx(at.indexOf(best))
  }

  useLayoutEffect(() => {
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) setNear(true) }, { rootMargin: '500px' })
    const vis = new IntersectionObserver(([e]) => setSeen(e.isIntersecting), { threshold: 0.6 })
    io.observe(row.current); vis.observe(row.current)
    return () => { io.disconnect(); vis.disconnect() }
  }, [])

  useEffect(() => {
    if (!seen || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return undefined
    let left = AUTO_MS
    const id = setInterval(() => {
      if (document.hidden || hold.current || Date.now() < rest.current) return
      left -= 250
      if (left <= 0) go((idx + 1) % features.length)
    }, 250)
    return () => clearInterval(id)
  }, [seen, idx, features]) // eslint-disable-line react-hooks/exhaustive-deps

  const group = features[idx].group
  return (
    <section className="wl" aria-labelledby="wl-title">
      <div className="wl-head">
        <div style={{ flex: 1, minWidth: 0 }}>
          <h2 id="wl-title" className="wl-title">{t('Willkommen bei Oikos Connect')}</h2>
          <p className="wl-sub">{t('Das kannst du hier entdecken')}</p>
        </div>
        <div className="wl-arrows">
          <button type="button" onClick={() => jump((idx || features.length) - 1)} aria-label={t('Zurück')}><ChevronLeft size={20} /></button>
          <button type="button" onClick={() => jump((idx + 1) % features.length)} aria-label={t('Weiter')}><ChevronRight size={20} /></button>
        </div>
      </div>

      <div className="wl-chips hide-scrollbar" data-no-pager-swipe="">
        {GROUPS.map(g => (
          <button key={g.key} type="button" aria-pressed={g.key === group} className={g.key === group ? 'on' : ''} onClick={() => jump(features.findIndex(f => f.group === g.key))}>{g.label}</button>
        ))}
      </div>

      <div
        ref={row} className="wl-row" data-no-pager-swipe="" onScroll={onScroll}
        onPointerEnter={e => { if (e.pointerType === 'mouse') hold.current = true }}
        onPointerLeave={e => { if (e.pointerType === 'mouse') hold.current = false }}
        onTouchStart={() => { hold.current = true; auto.current = 0 }}
        onTouchEnd={() => { hold.current = false; rest.current = Date.now() + REST_MS }}
        onTouchCancel={() => { hold.current = false; rest.current = Date.now() + REST_MS }}
        onFocus={e => { if (e.target.matches(':focus-visible')) hold.current = true }}
        onBlur={() => { hold.current = false }}
      >
        {features.map((f, i) => (
          <article key={f.key} className={`wl-card${i === idx ? ' on' : ''}`} onClick={() => openEngage('feature', { id: f.key })}>
            <div className="wl-pic">
              {near && <Suspense fallback={null}><Scene id={f.key} /></Suspense>}
            </div>
            <div className="wl-body">
              <h3>{f.title}{isNew(f) && <span className="wl-new">{t('Neu')}</span>}</h3>
              <p>{f.text}</p>
              <div className="wl-act">
                <button type="button" className="eg-btn press-scale" onClick={e => { e.stopPropagation(); navigate(f.to) }} aria-label={f.cta}>{t('Öffnen')}</button>
                <button type="button" className="wl-more" onClick={e => { e.stopPropagation(); openEngage('feature', { id: f.key }) }} aria-label={t('Mehr lesen über {title}', { title: f.title })}>{t('Mehr lesen')}</button>
              </div>
            </div>
          </article>
        ))}
      </div>
      <div className="wl-dots" aria-hidden="true">{features.map((f, i) => <i key={f.key} className={i === idx ? 'on' : ''} />)}</div>

      <button type="button" className="wl-tour press-scale" onClick={() => openEngage('tour')}>
        <span className="wl-tour-ic"><Compass size={22} /></span>
        <span style={{ flex: 1, minWidth: 0 }}><b>{t('Tour durch die App')}</b><small>{t('In zwei Minuten alles kennenlernen')}</small></span>
        <ChevronRight size={18} color="var(--color-text-secondary)" />
      </button>
    </section>
  )
}
