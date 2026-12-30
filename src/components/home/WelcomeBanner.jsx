import { Suspense, lazy, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ChevronDown, ChevronRight, Compass, X } from 'lucide-react'
import { GROUPS, getFeatures, isNew } from '../../lib/features'
import { openEngage } from '../../lib/engage'
import { haptic } from '../../lib/haptics'
import { useT } from '../../i18n'
import '../engage/engage.css'
import './welcome/welcome.css'

const Scene = lazy(() => import('./welcome/Scene'))
const TOP = ['map', 'live', 'study'] // große Karten zum Wischen, alles andere unter „Mehr anzeigen“

// „Willkommen“ auf der Startseite: drei große Bildkarten, darunter klappt „Mehr anzeigen“
// alle Funktionen als Liste auf. Mit `onHide` (neue Konten, ganz oben) lässt es sich wegtippen.
// Texte: lib/features.js, Bilder: welcome/scenes.jsx.
export default function WelcomeBanner({ onHide }) {
  const { t, lang } = useT()
  const navigate = useNavigate()
  const features = useMemo(getFeatures, [lang]) // eslint-disable-line react-hooks/exhaustive-deps
  const top = TOP.map(k => features.find(f => f.key === k))
  const [idx, setIdx] = useState(0)
  const [near, setNear] = useState(false) // Bilder erst laden, wenn der Bereich in Sicht kommt
  const [open, setOpen] = useState(false)
  const root = useRef(null)
  const row = useRef(null)

  useLayoutEffect(() => {
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) setNear(true) }, { rootMargin: '500px' })
    io.observe(row.current)
    return () => io.disconnect()
  }, [])

  const goal = i => Math.min(row.current.children[i].offsetLeft - row.current.children[0].offsetLeft, row.current.scrollWidth - row.current.clientWidth)
  function onScroll() {
    const at = top.map((_, i) => Math.abs(goal(i) - row.current.scrollLeft))
    const best = Math.min(...at)
    if (at[idx] > best + 2) setIdx(at.indexOf(best))
  }
  function toggle() {
    haptic('light')
    setOpen(o => !o)
    if (open) requestAnimationFrame(() => root.current?.scrollIntoView({ block: 'start' }))
  }
  const read = id => openEngage('feature', { id })
  const pic = id => near && <Suspense fallback={null}><Scene id={id} /></Suspense>

  return (
    <section ref={root} className="wl" aria-labelledby="wl-title">
      <div className="wl-head">
        <div style={{ flex: 1, minWidth: 0 }}>
          <h2 id="wl-title" className="wl-title">{t('Willkommen bei Oikos Connect')}</h2>
          <p className="wl-sub">{t('Das kannst du hier entdecken')}</p>
        </div>
        {onHide && <button type="button" className="wl-x" onClick={onHide} aria-label={t('Ausblenden')}><X size={19} /></button>}
      </div>

      <div ref={row} className="wl-row" data-no-pager-swipe="" onScroll={onScroll}>
        {top.map((f, i) => (
          <article key={f.key} className={`wl-card${i === idx ? ' on' : ''}`} onClick={() => read(f.key)}>
            <div className="wl-pic">{pic(f.key)}</div>
            <div className="wl-body">
              <h3>{f.title}{isNew(f) && <span className="wl-new">{t('Neu')}</span>}</h3>
              <p>{f.text}</p>
              <div className="wl-act">
                <button type="button" className="eg-btn press-scale" onClick={e => { e.stopPropagation(); navigate(f.to) }} aria-label={f.cta}>{t('Öffnen')}</button>
                <button type="button" className="wl-more" onClick={e => { e.stopPropagation(); read(f.key) }} aria-label={t('Mehr lesen über {title}', { title: f.title })}>{t('Mehr lesen')}</button>
              </div>
            </div>
          </article>
        ))}
      </div>
      <div className="wl-dots" aria-hidden="true">{top.map((f, i) => <i key={f.key} className={i === idx ? 'on' : ''} />)}</div>

      {open && (
        <div className="wl-all" id="wl-all">
          {GROUPS.map(g => (
            <div key={g.key}>
              <h3 className="wl-group">{g.label}</h3>
              <div className="wl-list">
                {features.filter(f => f.group === g.key).map(f => (
                  <button key={f.key} type="button" className="wl-item" onClick={() => read(f.key)}>
                    <span className="wl-thumb">{pic(f.key)}</span>
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <b>{f.title}{isNew(f) && <span className="wl-new">{t('Neu')}</span>}</b>
                      <small>{f.text}</small>
                    </span>
                    <ChevronRight size={18} color="var(--color-text-secondary)" style={{ flexShrink: 0 }} />
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
      <button type="button" className="wl-open press-scale" aria-expanded={open} aria-controls="wl-all" onClick={toggle}>
        <b>{open ? t('Weniger anzeigen') : t('Mehr anzeigen')}</b>
        {!open && <small>{t('Alle {n} Funktionen', { n: features.length })}</small>}
        <ChevronDown size={19} style={{ transform: open ? 'rotate(180deg)' : 'none' }} />
      </button>

      <button type="button" className="wl-tour press-scale" onClick={() => openEngage('tour')}>
        <span className="wl-tour-ic"><Compass size={22} /></span>
        <span style={{ flex: 1, minWidth: 0 }}><b>{t('Tour durch die App')}</b><small>{t('Zum Mitmachen, dauert etwa drei Minuten')}</small></span>
        <ChevronRight size={18} color="var(--color-text-secondary)" />
      </button>
    </section>
  )
}
