// Bottom-Sheets, die dem Finger folgen – eine Implementierung für alle Fenster.
// Genutzt wird sie nur über `components/common/SheetHandle.jsx` (der Griff-Balken).
//
// Bewegt wird über die CSS-Eigenschaft `translate` (nicht `transform`): Sie
// addiert sich zum Ruhe-Transform des Sheets (`translateX(-50%)`) und zu dessen
// Einblend-Animation, es muss also nichts zurückgerechnet werden.

const CLOSE_DISTANCE = 110      // px, ab hier schließt Loslassen
const CLOSE_VELOCITY = 0.55     // px/ms, schneller Wisch schließt früher
const START_SLOP = 6            // px, bevor aus dem Tippen ein Ziehen wird
const EXPAND_DISTANCE = 12      // px nach oben bis `onExpand`
const EASE = 'cubic-bezier(0.32, 0.72, 0, 1)'
const NO_DRAG = 'canvas, input[type="range"], .gm-style, [data-no-sheet-drag]'

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
const isLayer = cs => cs.position === 'fixed' || cs.position === 'absolute'
const isBackdrop = el => !!el && isLayer(getComputedStyle(el)) && el.offsetHeight >= window.innerHeight * 0.8

// Zwei Bauarten kommen vor: das Sheet ist selbst fixiert (Abdunklung = voriges
// Geschwister-Element) oder es liegt unten in einem fixierten Flex-Container.
function findSheet(handle) {
  let node = handle
  while (node.parentElement && node.parentElement !== document.body) {
    const parent = node.parentElement
    const cs = getComputedStyle(parent)
    if (isLayer(cs)) {
      if (cs.display === 'flex' && cs.alignItems === 'flex-end') {
        const before = node.previousElementSibling
        return { sheet: node, backdrop: isBackdrop(before) ? before : parent }
      }
      const before = parent.previousElementSibling
      return { sheet: parent, backdrop: isBackdrop(before) ? before : null }
    }
    node = parent
  }
  return null
}

// Hintergrundfarbe mit angepasster Deckkraft. `opacity` ginge nicht: Beim
// Flex-Container würde das Sheet selbst mit ausgeblendet.
function fader(backdrop) {
  if (!backdrop) return () => {}
  const initial = backdrop.style.backgroundColor
  const m = getComputedStyle(backdrop).backgroundColor.match(/^rgba\((\d+), (\d+), (\d+), ([\d.]+)\)$/)
  if (!m || Number(m[4]) === 0) return () => {}
  return (visible, ms = 0) => {
    backdrop.style.transition = ms ? `background-color ${ms}ms linear` : 'none'
    backdrop.style.backgroundColor = visible === 1 && !ms ? initial : `rgba(${m[1]}, ${m[2]}, ${m[3]}, ${m[4] * visible})`
  }
}

const isTextField = el => el instanceof HTMLTextAreaElement
  || (el instanceof HTMLInputElement && /^(text|search|email|url|tel|number|password)$/.test(el.type))

// Angefangene Texte: Wischen im Inhalt soll sie nicht wegwerfen, nur der Griff schließt.
const hasDraft = sheet => [...sheet.querySelectorAll('textarea, input[type="text"], input:not([type])')].some(f => f.value.trim())

// Darf eine Geste ab `target` das Sheet ziehen? Nicht, wenn darin gescrollt
// wird oder ein eigenes Fenster/Element (Karte, Regler) darüberliegt.
function canDragFrom(target, sheet) {
  if (target.closest(NO_DRAG)) return false
  if (isTextField(target) && target === document.activeElement) return false
  for (let node = target; node && node !== sheet; node = node.parentElement) {
    if (node.scrollTop > 0 || getComputedStyle(node).position === 'fixed') return false
  }
  return sheet.scrollTop <= 0
}

// Offene Sheets, oberstes zuletzt – Escape schließt nur dieses.
const openSheets = []
function onKeyDown(e) {
  if (e.key !== 'Escape' || e.defaultPrevented) return
  openSheets[openSheets.length - 1]?.close()
}

export function attachSheetDrag(handle, getHandlers) {
  const found = findSheet(handle)
  if (!found) return () => {}
  const { sheet, backdrop } = found
  const timers = new Set()
  const restTransition = sheet.style.transition // z. B. Höhen-Animation der Mitgliederliste
  let drag = null

  const later = (fn, ms) => { const id = setTimeout(() => { timers.delete(id); fn() }, ms); timers.add(id) }

  function settle(ms) {
    sheet.style.transition = `translate ${ms}ms ${EASE}`
    sheet.style.translate = '0 0'
    drag?.fade(1, ms)
    const fade = drag?.fade
    later(() => {
      if (drag) return
      sheet.style.transition = restTransition
      sheet.style.translate = ''
      fade?.(1)
    }, ms + 20)
  }

  function begin(x, y, fromHandle) {
    drag = { x, y, dy: 0, fromHandle, active: false, samples: [], fade: () => {}, damped: false }
  }

  // true = die Geste gehört dem Sheet
  function move(x, y, time) {
    if (!drag) return false
    const dy = y - drag.y
    const dx = x - drag.x
    if (!drag.active) {
      if (drag.fromHandle && dy < -EXPAND_DISTANCE && getHandlers().onExpand) {
        getHandlers().onExpand()
        drag = null
        return true
      }
      if (Math.abs(dx) > START_SLOP && Math.abs(dx) >= Math.abs(dy)) { drag = null; return false }
      if (dy < -START_SLOP && !drag.fromHandle) { drag = null; return false }
      if (dy < START_SLOP) return false
      drag.active = true
      drag.y += START_SLOP // ohne Sprung losfahren
      drag.damped = !drag.fromHandle && hasDraft(sheet)
      drag.fade = fader(backdrop)
      drag.distance = window.innerHeight - sheet.getBoundingClientRect().top
      sheet.style.transition = 'none'
    }
    const raw = Math.max(0, y - drag.y)
    drag.dy = drag.damped ? 60 * (1 - Math.exp(-raw / 160)) : raw
    drag.samples.push([time, y])
    while (drag.samples.length > 2 && time - drag.samples[0][0] > 90) drag.samples.shift()
    sheet.style.translate = `0 ${drag.dy}px`
    drag.fade(1 - 0.85 * Math.min(1, drag.dy / drag.distance))
    return true
  }

  function end(time) {
    const d = drag
    if (!d?.active) { drag = null; return }
    const [t0, y0] = d.samples[0]
    const [t1, y1] = d.samples[d.samples.length - 1]
    // Vor dem Loslassen stehen geblieben → kein Schwung
    const velocity = t1 > t0 && time - t1 < 80 ? (y1 - y0) / (t1 - t0) : 0
    const ms = reducedMotion() ? 0 : 280
    if (d.damped || velocity < -0.2 || (d.dy < CLOSE_DISTANCE && velocity < CLOSE_VELOCITY)) {
      settle(ms)
      drag = null
      return
    }
    const rest = d.distance - d.dy
    const out = ms && Math.round(Math.min(260, Math.max(120, rest / Math.max(velocity, 1.6))))
    sheet.style.transition = `translate ${out}ms ease-out`
    sheet.style.translate = `0 ${d.distance + 24}px`
    d.fade(0, out)
    later(() => {
      getHandlers().onClose?.()
      // Lehnt die Elternkomponente das Schließen ab (z. B. weil gerade
      // gespeichert wird), kommt das Fenster zurück statt unsichtbar zu bleiben.
      later(() => { if (sheet.isConnected) { drag = d; settle(ms); drag = null } }, 350)
    }, out)
    drag = null
  }

  function onTouchStart(e) {
    if (e.touches.length !== 1) { if (drag?.active) settle(200); drag = null; return }
    // Liegt ein weiteres Sheet im selben DOM-Baum, gehört die Geste dem inneren
    if (e.target.closest('[data-sheet]') !== sheet) return
    const fromHandle = handle.contains(e.target) || !!e.target.closest('[data-sheet-drag]')
    if (fromHandle || canDragFrom(e.target, sheet)) begin(e.touches[0].clientX, e.touches[0].clientY, fromHandle)
  }
  function onTouchMove(e) {
    if (!drag) return
    const t = e.touches[0]
    if (move(t.clientX, t.clientY, e.timeStamp) && e.cancelable) e.preventDefault()
  }
  function onTouchEnd(e) { end(e.timeStamp) }

  // Maus/Stift am PC: nur am Griff, damit Text im Fenster markierbar bleibt
  function onPointerDown(e) {
    if (e.pointerType === 'touch' || e.button !== 0) return
    handle.setPointerCapture(e.pointerId)
    begin(e.clientX, e.clientY, true)
  }
  function onPointerMove(e) { if (e.pointerType !== 'touch') move(e.clientX, e.clientY, e.timeStamp) }
  function onPointerUp(e) { if (e.pointerType !== 'touch') end(e.timeStamp) }

  sheet.setAttribute('data-sheet', '')
  sheet.style.overscrollBehavior = 'contain'
  if (getComputedStyle(sheet).animationName === 'none' && !reducedMotion()) {
    sheet.animate?.([{ translate: '0 100%' }, { translate: '0 0' }], { duration: 280, easing: EASE })
  }

  sheet.addEventListener('touchstart', onTouchStart, { passive: true })
  sheet.addEventListener('touchmove', onTouchMove, { passive: false })
  sheet.addEventListener('touchend', onTouchEnd)
  sheet.addEventListener('touchcancel', onTouchEnd)
  handle.addEventListener('pointerdown', onPointerDown)
  handle.addEventListener('pointermove', onPointerMove)
  handle.addEventListener('pointerup', onPointerUp)
  handle.addEventListener('pointercancel', onPointerUp)

  const entry = { close: () => getHandlers().onClose?.() }
  if (!openSheets.length) window.addEventListener('keydown', onKeyDown)
  openSheets.push(entry)

  return () => {
    timers.forEach(clearTimeout)
    openSheets.splice(openSheets.indexOf(entry), 1)
    if (!openSheets.length) window.removeEventListener('keydown', onKeyDown)
    sheet.removeEventListener('touchstart', onTouchStart)
    sheet.removeEventListener('touchmove', onTouchMove)
    sheet.removeEventListener('touchend', onTouchEnd)
    sheet.removeEventListener('touchcancel', onTouchEnd)
    handle.removeEventListener('pointerdown', onPointerDown)
    handle.removeEventListener('pointermove', onPointerMove)
    handle.removeEventListener('pointerup', onPointerUp)
    handle.removeEventListener('pointercancel', onPointerUp)
  }
}
