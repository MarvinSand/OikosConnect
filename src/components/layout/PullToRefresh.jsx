import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { useToast } from '../../context/ToastContext'
import { haptic } from '../../lib/haptics'
import { refreshAll } from '../../lib/pullRefresh'
import { useT } from '../../i18n'
import './pullToRefresh.css'

// Ganz oben weiter nach unten ziehen = Inhalte neu laden. Einmal in AppShellInner eingehängt,
// gilt für jede Seite; was geladen wird, melden die Hooks selbst an (lib/pullRefresh.js).
// Der Inhalt wird bewusst nicht verschoben (ein `transform` würde `position: fixed`-Fenster
// darin versetzen), nur ein runder Knopf fährt von oben herein. Alle Listener sind passiv.
// Ausnehmen: `data-no-pull-refresh` am Element (Chat, eigene Ziehgesten, Karten).
const TRIGGER = 110 // so weit muss der Finger ziehen
const SLOP = 8
const MIN_SPIN = 650 // kürzer wirkt es, als wäre nichts passiert
const OUT = 220 // wie die Übergänge in pullToRefresh.css

const isScroller = el => /(auto|scroll)/.test(getComputedStyle(el).overflowY)
const atTop = list => list.every(el => el.scrollTop < 1)

// Alle senkrechten Scrollbereiche vom Finger bis zum Rahmen, der äußerste zuletzt.
// null = hier hat die Geste nichts verloren. Setzt der Finger auf einer festen Kopfzeile an
// (Community, Studium), zählt der Inhalt darunter.
function scrollersAt(target, area, inHeader = false) {
  if (target.closest('[data-no-pull-refresh], canvas, input[type="range"], .gm-style')) return null
  if (target === document.activeElement && target.matches('input, textarea, [contenteditable]')) return null
  const list = []
  for (let el = target; el; el = el.parentElement) {
    const css = getComputedStyle(el)
    if (css.position === 'fixed' || css.touchAction === 'none') return null // Fenster, Ziehgriff
    if (isScroller(el)) list.push(el)
    if (el !== area) continue
    if (list.length || inHeader) return list.length ? list : [area]
    const box = area.getBoundingClientRect()
    const below = document.elementFromPoint(box.left + box.width / 2, box.top + box.height * 0.7)
    return below && area.contains(below) ? scrollersAt(below, area, true) : null
  }
  return null
}

// Unterkante der Leisten, die oben im Scrollbereich kleben (Kopfzeile, Reiter)
function stickyBottom(scroller) {
  const box = scroller.getBoundingClientRect()
  let y = box.top
  for (let i = 0; i < 3; i++) {
    const bar = document.elementsFromPoint(box.left + box.width / 2, y + 1)
      .find(el => scroller.contains(el) && el !== scroller && getComputedStyle(el).position === 'sticky' && el.offsetHeight < box.height / 2)
    const bottom = bar?.getBoundingClientRect().bottom ?? y
    if (bottom <= y) break
    y = bottom
  }
  return { left: box.left, width: box.width, top: y }
}

export default function PullToRefresh({ areaRef, enabled = true }) {
  const { pathname } = useLocation()
  const { t } = useT()
  const { showToast } = useToast()
  const [busy, setBusy] = useState(false)
  const boxRef = useRef(null)
  const done = useRef(null)
  done.current = () => { if (navigator.onLine === false) showToast(t('Keine Verbindung'), 'error') }

  useEffect(() => {
    const area = areaRef.current
    const box = boxRef.current
    if (!area || !enabled) return undefined
    const [icon] = box.getElementsByTagName('svg')
    const arc = icon.firstElementChild
    let g = null // laufende Geste { x, y, target, scrollers, from }
    let pull = 0
    let loading = false
    let gone = false
    let timer = null

    const show = state => { box.dataset.state = state }
    const leave = state => { show(state); clearTimeout(timer); timer = setTimeout(() => show('idle'), OUT) }

    function paint(dist) {
      const before = pull
      pull = dist
      const p = Math.min(1, dist / TRIGGER)
      if (!before && dist) {
        const at = stickyBottom(g.scrollers[g.scrollers.length - 1])
        const origin = box.offsetParent.getBoundingClientRect()
        Object.assign(box.style, { left: `${at.left - origin.left}px`, top: `${at.top - origin.top}px`, width: `${at.width}px` })
        clearTimeout(timer)
      }
      const half = dist / 2
      const end = TRIGGER / 2
      box.style.setProperty('--ptr-y', `${half < end ? half : Math.min(end + (half - end) * 0.3, 84)}px`)
      arc.setAttribute('stroke-dasharray', `${p * 72} 100`)
      icon.style.transform = `rotate(${p * 250 + Math.max(0, dist - TRIGGER) * 0.6}deg)`
      if (p === 1 && before < TRIGGER) haptic('light')
      if (dist || before) show(p === 1 ? 'ready' : 'pull')
    }

    function drop() {
      if (/pull|ready/.test(box.dataset.state)) leave('back')
      pull = 0
    }

    function abort() {
      drop()
      g = null
    }

    function start(e) {
      if (loading) return
      if (e.touches.length !== 1) return abort()
      const { clientX: x, clientY: y } = e.touches[0]
      g = { x, y, target: e.target, scrollers: null, from: null }
    }

    function move(e) {
      if (!g) return
      const { clientX: x, clientY: y } = e.touches[0]
      if (!g.scrollers) {
        const dx = Math.abs(x - g.x), dy = Math.abs(y - g.y)
        if (dx < SLOP && dy < SLOP) return
        // Seitlich gehört die Geste dem Blättern und Zurückwischen
        g.scrollers = dx < dy && g.target.isConnected ? scrollersAt(g.target, area) : null
        if (!g.scrollers) { g = null; return }
      }
      if (!atTop(g.scrollers)) { g.from = null; drop(); return }
      // Erst ab hier „geht es nicht weiter“: direkt beim Ansetzen oder nach dem Hochscrollen
      if (g.from == null || y < g.from) g.from = y
      const dist = y - g.from
      if (dist || pull) paint(dist)
    }

    async function end(e) {
      if (!g || e.touches.length) return
      if (pull < TRIGGER) return abort()
      g = null
      pull = 0
      loading = true
      icon.style.transform = ''
      show('load')
      setBusy(true)
      await Promise.all([refreshAll(), new Promise(r => setTimeout(r, MIN_SPIN))])
      if (gone) return
      loading = false
      setBusy(false)
      leave('done')
      done.current()
    }

    const passive = { passive: true }
    area.addEventListener('touchstart', start, passive)
    area.addEventListener('touchmove', move, passive)
    area.addEventListener('touchend', end, passive)
    area.addEventListener('touchcancel', abort, passive)
    return () => {
      // Seitenwechsel: Symbol sofort weg, die neue Seite lädt selbst
      gone = true
      clearTimeout(timer)
      show('idle')
      setBusy(false)
      area.removeEventListener('touchstart', start)
      area.removeEventListener('touchmove', move)
      area.removeEventListener('touchend', end)
      area.removeEventListener('touchcancel', abort)
    }
  }, [areaRef, enabled, pathname])

  return (
    <>
      <div ref={boxRef} className="ptr" data-state="idle" aria-hidden>
        <span>
          <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round">
            <circle cx="12" cy="12" r="8" pathLength="100" strokeDasharray="0 100" />
          </svg>
        </span>
      </div>
      <span role="status" className="sr-only">{busy ? t('Wird aktualisiert…') : ''}</span>
    </>
  )
}
