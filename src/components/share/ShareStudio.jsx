import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AArrowDown, AArrowUp, AlignCenter, AlignLeft, Check, Dices, ImagePlus, Loader2, Share2, X } from 'lucide-react'
import { QRCodeCanvas } from 'qrcode.react'
import Sheet from '../engage/Sheet'
import ShareSheet from '../common/ShareSheet'
import { useToast } from '../../context/ToastContext'
import { compressImage } from '../../lib/image'
import { haptic } from '../../lib/haptics'
import { FONTS, FORMATS, OWN, SCENES, paintScene, toBlob } from '../../lib/verseCard'
import { BACKGROUNDS, COLORS, LAYOUTS, drawShareCard } from '../../lib/shareCard'
import { useT } from '../../i18n'
import '../engage/engage.css'
import './studio.css'

const memKey = kind => `oikos_card:${kind}` // letzte Gestaltung je Art
const read = key => { try { return JSON.parse(localStorage.getItem(key)) || {} } catch { return {} } }
const any = list => list[Math.floor(Math.random() * list.length)]
const FIRST = { verse: 'text', prayer: 'card', post: 'card', event: 'poster', church: 'poster', study: 'sticker', creed: 'note' }
const START = { dx: 0, dy: 0, scale: 1 }

function initial(kind, foreign, photo) {
  const m = { ...(kind === 'verse' ? read('oikos_verse_card') : {}), ...read(memKey(kind)) }
  const layout = LAYOUTS.find(l => l.id === m.layout) || LAYOUTS.find(l => l.id === FIRST[kind]) || LAYOUTS[0]
  return {
    layout: layout.id, format: FORMATS[m.format] ? m.format : 'story', font: FONTS[m.font] ? m.font : 'classic',
    scene: photo ? 'own' : BACKGROUNDS.some(s => s.id === m.scene) ? m.scene : any(SCENES).id,
    align: m.align === 'left' ? 'left' : 'center', color: COLORS[layout.colors].includes(m.color) ? m.color : null,
    ...START, line: '', qr: false, showText: !(foreign && kind === 'prayer'), showAuthor: !foreign,
  }
}

// Bild für Story, Beitrag und Status gestalten: Vorlage, Hintergrund, Schrift, Farbe, Inhalt.
// Der Text lässt sich auf dem Bild mit dem Finger verschieben und mit zwei Fingern vergrößern.
//   Inhalt    kind, emoji, label, ask, title, text, reference, version, meta, author, cta (lib/shareDesigns.js)
//   url       Ziel des QR-Codes · photo = Bild des Beitrags als Hintergrund
//   foreign   Inhalt einer anderen Person: der Name ist zuerst aus, bei Gebeten auch die Beschreibung
//   hint      Zeile unter dem Bild (z. B. „ohne Namen“)
//   feed      wie beim ShareSheet, das Bild kommt dazu
export default function ShareStudio({ url, photo: givenPhoto = null, foreign = false, hint, feed, layer = 10000, onShared, onClose, ...content }) {
  const { t } = useT()
  const { showToast } = useToast()
  const { kind } = content
  const [d, setD] = useState(() => initial(kind, foreign, givenPhoto))
  const [tab, setTab] = useState('layout')
  const [photo, setPhoto] = useState(givenPhoto)
  const [cut, setCut] = useState(false)
  const [busy, setBusy] = useState(false)
  const [share, setShare] = useState(null)
  const canvas = useRef(null)
  const file = useRef(null)
  const qr = useRef(null)
  const drawn = useRef([0, 0]) // tatsächliche Verschiebung nach dem Einpassen
  const grounds = useRef(new Map()) // gemalte Hintergründe, damit alles andere sofort wechselt
  const scenes = photo ? [OWN, ...BACKGROUNDS] : BACKGROUNDS
  const scene = scenes.find(s => s.id === d.scene) || BACKGROUNDS[0]
  const layout = LAYOUTS.find(l => l.id === d.layout)
  const set = patch => setD(prev => ({ ...prev, ...patch }))
  const choose = patch => { haptic('light'); set(patch) }
  const body = useMemo(() => content, [JSON.stringify(content)]) // eslint-disable-line react-hooks/exhaustive-deps

  const render = useCallback(async (target, design, k) => {
    const { w, h } = FORMATS[design.format]
    const key = `${scene.id}:${design.format}:${scene.id === 'own' ? photo : ''}`
    if (!grounds.current.has(key)) {
      if (grounds.current.size > 4) grounds.current.delete(grounds.current.keys().next().value)
      grounds.current.set(key, await paintScene(document.createElement('canvas'), scene, w, h, photo))
    }
    return drawShareCard(target, { bg: grounds.current.get(key), scene, content: body, design, qr: design.qr ? qr.current : null, k })
  }, [scene, photo, body])

  // Vorschau: immer nur der neueste Stand, höchstens ein Bild je Frame
  useEffect(() => {
    let off = false
    const id = requestAnimationFrame(async () => {
      try {
        const next = document.createElement('canvas')
        const info = await render(next, d, 0.6)
        const el = canvas.current
        if (off || !el) return
        el.width = next.width; el.height = next.height
        el.getContext('2d').drawImage(next, 0, 0)
        drawn.current = info.shift
        setCut(info.cut)
      } catch {
        if (off) return
        showToast(t('Bild konnte nicht geladen werden'), 'error')
        if (scene.id === 'own') { setPhoto(null); set({ scene: SCENES[0].id }) }
      }
    })
    return () => { off = true; cancelAnimationFrame(id) }
  }, [render, d]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (d.scene === 'own') return
    const { layout: l, format, font, scene: s, align, color } = d
    try { localStorage.setItem(memKey(kind), JSON.stringify({ layout: l, format, font, scene: s, align, color })) } catch { /* egal */ }
  }, [d, kind])
  useEffect(() => () => { if (photo?.startsWith('blob:')) URL.revokeObjectURL(photo) }, [photo])

  // Kleine Einblendung beim Wechsel
  useEffect(() => {
    const el = canvas.current
    el.classList.remove('swap'); void el.offsetWidth; el.classList.add('swap')
  }, [d.scene, d.layout, d.format, photo])

  const pickLayout = l => choose({ layout: l.id, ...START, ...(l.colors !== layout.colors ? { color: null } : {}) })
  function dice() {
    haptic('medium')
    const l = any(LAYOUTS.filter(x => x.id !== d.layout))
    set({
      ...START, layout: l.id, font: any(Object.keys(FONTS)), align: Math.random() < 0.7 ? 'center' : 'left',
      color: l.colors === 'text' ? null : any(COLORS[l.colors]),
      ...(d.scene === 'own' ? {} : { scene: any(BACKGROUNDS.filter(s => s.id !== d.scene)).id }),
    })
  }

  // ─── Text auf dem Bild verschieben (1 Finger) und vergrößern (2 Finger) ───
  const fingers = useRef(new Map())
  const start = useRef(null)
  const spread = () => { const [a, b] = [...fingers.current.values()]; return b ? Math.hypot(a.x - b.x, a.y - b.y) : 0 }
  const begin = () => {
    const f = [...fingers.current.values()][0]
    start.current = f && { x: f.x, y: f.y, dx: drawn.current[0], dy: drawn.current[1], scale: d.scale, spread: spread() }
  }
  function down(e) {
    if (fingers.current.size > 1) return
    e.currentTarget.setPointerCapture?.(e.pointerId)
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); begin()
  }
  function move(e) {
    const s = start.current
    if (!s || !fingers.current.has(e.pointerId)) return
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (s.spread) { set({ scale: Math.min(1.5, Math.max(0.6, s.scale * spread() / s.spread)) }); return }
    const box = canvas.current.getBoundingClientRect(); const mx = e.clientX - s.x; const my = e.clientY - s.y
    if (!s.moved && Math.hypot(mx, my) < 5) return
    s.moved = true
    const snap = v => (Math.abs(v) < 0.022 ? 0 : v) // rastet in der Mitte ein
    const next = { dx: snap(s.dx + mx / box.width), dy: snap(s.dy + my / box.height) }
    if ((!next.dx && d.dx) || (!next.dy && d.dy)) haptic('light')
    set(next)
  }
  function up(e) {
    if (!fingers.current.delete(e.pointerId)) return
    if (start.current?.moved) set({ dx: drawn.current[0], dy: drawn.current[1] })
    begin()
  }

  async function pickPhoto(e) {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    try {
      const { blob } = await compressImage(f, 1920, 0.85)
      setPhoto(URL.createObjectURL(blob)); set({ scene: 'own' })
    } catch { showToast(t('Bild konnte nicht geladen werden'), 'error') }
  }

  const make = async format => { const c = document.createElement('canvas'); await render(c, { ...d, format }, 1); return toBlob(c) }
  async function openShare() {
    if (busy) return
    setBusy(true)
    try {
      const blob = await make(d.format)
      haptic('light')
      setShare({ blob, url: URL.createObjectURL(blob) })
    } catch { showToast(t('Bild konnte nicht erstellt werden'), 'error') } finally { setBusy(false) }
  }
  const closeShare = () => { URL.revokeObjectURL(share.url); setShare(null) }
  // Im Feed passt Hochkant 4:5 besser als die lange Story
  const feedPhoto = () => (d.format === 'story' ? make('post') : share.blob)

  const main = content.title || content.reference || content.text || ''
  const swatches = COLORS[layout.colors]
  const color = d.color || (layout.colors === 'text' ? null : swatches[0])
  const switches = [
    content.author?.name && ['showAuthor', t('Name')],
    content.title && content.text && ['showText', t('Beschreibung')],
    url && ['qr', t('QR-Code')],
  ].filter(Boolean)

  return (
    <>
      <Sheet onClose={onClose} label={t('Bild gestalten')} layer={layer} padding="14px 16px" style={{ display: 'flex', flexDirection: 'column', height: '95dvh', maxHeight: '95dvh', overflow: 'hidden' }}>
        <div className="studio-head" data-sheet-drag>
          <button type="button" className="studio-icon" onClick={onClose} aria-label={t('Schließen')}><X size={21} /></button>
          <div className="studio-seg" role="group" aria-label={t('Format')}>
            {Object.entries(FORMATS).map(([k, f]) => (
              <button key={k} type="button" aria-pressed={d.format === k} onClick={() => choose({ format: k, dx: 0, dy: 0 })}>{t(f.label)}</button>
            ))}
          </div>
          <button type="button" className="studio-icon" onClick={dice} aria-label={t('Zufälliges Design')} title={t('Zufälliges Design')}><Dices size={22} /></button>
        </div>

        <div className="studio-stage" data-no-sheet-drag>
          <canvas ref={canvas} className="studio-card" width={FORMATS[d.format].w} height={FORMATS[d.format].h} role="img" aria-label={`${content.label}: ${main}`}
            onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onDoubleClick={() => choose(START)} />
        </div>
        {(cut || hint) && <p className="studio-hint">{cut ? t('Der Text ist lang und wird gekürzt. Mit kleinerer Schrift passt mehr aufs Bild.') : hint}</p>}

        <div className="studio-seg tabs" role="tablist">
          {[['layout', t('Vorlage')], ['scene', t('Hintergrund')], ['text', t('Text')], ['content', t('Inhalt')]].map(([key, label]) => (
            <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => { haptic('light'); setTab(key) }}>{label}</button>
          ))}
        </div>

        <div className="studio-panel">
          {tab === 'layout' && (
            <Strip on={d.layout}>
              {LAYOUTS.map((l, i) => (
                <LayoutThumb key={l.id} delay={i * 25} on={l.id === d.layout} label={t(l.label)} onClick={() => pickLayout(l)} scene={scene} photo={photo} content={body}
                  design={{ ...d, ...START, layout: l.id, format: 'post', qr: false, color: l.colors === layout.colors ? d.color : null }} />
              ))}
            </Strip>
          )}
          {tab === 'scene' && (
            <Strip on={d.scene}>
              <button type="button" className="studio-thumb press-scale" aria-pressed={d.scene === 'own'} onClick={() => (photo && d.scene !== 'own' ? choose({ scene: 'own' }) : file.current.click())}>
                <span className="studio-pic">{photo ? <img src={photo} alt="" /> : <ImagePlus size={22} />}</span><span>{t('Foto')}</span>
              </button>
              {BACKGROUNDS.map((s, i) => <SceneThumb key={s.id} scene={s} delay={i * 25} label={t(s.label)} on={s.id === d.scene} onClick={() => choose({ scene: s.id })} />)}
            </Strip>
          )}
          {tab === 'text' && (
            <div className="studio-rows">
              <div className="studio-row">
                <div className="studio-seg grow" role="group" aria-label={t('Schrift')}>
                  {Object.entries(FONTS).map(([k, f]) => (
                    <button key={k} type="button" aria-pressed={d.font === k} aria-label={t(f.label)} title={t(f.label)} onClick={() => choose({ font: k })} style={{ font: f.css(k === 'hand' ? 22 : 17), lineHeight: 1 }}>Aa</button>
                  ))}
                </div>
                <div className="studio-seg" role="group" aria-label={t('Schriftgröße')}>
                  <button type="button" aria-label={t('Kleiner')} disabled={d.scale <= 0.61} onClick={() => choose({ scale: Math.max(0.6, d.scale - 0.1) })}><AArrowDown size={20} /></button>
                  <button type="button" aria-label={t('Größer')} disabled={d.scale >= 1.49} onClick={() => choose({ scale: Math.min(1.5, d.scale + 0.1) })}><AArrowUp size={20} /></button>
                </div>
                <button type="button" className="studio-square" aria-label={d.align === 'left' ? t('Text zentrieren') : t('Text linksbündig')} onClick={() => choose({ align: d.align === 'left' ? 'center' : 'left' })}>
                  {d.align === 'left' ? <AlignLeft size={19} /> : <AlignCenter size={19} />}
                </button>
              </div>
              <div className="studio-row studio-colors" role="group" aria-label={t('Farbe')}>
                {layout.colors === 'text' && <button type="button" className="studio-swatch auto" aria-pressed={!d.color} onClick={() => choose({ color: null })}>{t('Auto')}</button>}
                {swatches.map(c => <button key={c} type="button" className="studio-swatch" aria-label={`${t('Farbe')} ${c}`} aria-pressed={color === c} style={{ background: c }} onClick={() => choose({ color: c })} />)}
              </div>
            </div>
          )}
          {tab === 'content' && (
            <div className="studio-rows">
              {switches.length > 0 && (
                <div className="studio-row">
                  {switches.map(([key, label]) => (
                    <button key={key} type="button" role="switch" aria-checked={d[key]} className="studio-chip press-scale" onClick={() => choose({ [key]: !d[key] })}>
                      {d[key] && <Check size={15} strokeWidth={3} />}{label}
                    </button>
                  ))}
                </div>
              )}
              <input className="studio-input" value={d.line} maxLength={48} onChange={e => set({ line: e.target.value })} placeholder={t('Eigene Überschrift, z. B. „{example}“', { example: content.ask || content.label })} aria-label={t('Eigene Überschrift')} />
            </div>
          )}
        </div>
        <input ref={file} type="file" accept="image/*" hidden onChange={pickPhoto} />
        {url && <div hidden><QRCodeCanvas ref={qr} value={url} size={420} level="M" marginSize={0} /></div>}

        <button type="button" className="eg-btn wide press-scale" style={{ flexShrink: 0 }} disabled={busy} onClick={openShare}>
          {busy ? <Loader2 size={18} style={{ animation: 'spin 1s linear infinite' }} /> : <Share2 size={18} />}{t('Teilen')}
        </button>
      </Sheet>
      {share && (
        <ShareSheet
          heading={t('Bild teilen')} layer={layer + 20}
          preview={{ title: main, image: share.url }}
          image={{ blob: share.blob, name: `${(main || 'oikos').slice(0, 40).replace(/[^\p{L}\d]+/gu, '-').replace(/^-|-$/g, '') || 'oikos'}.jpg` }}
          feed={feed === false ? false : { body: '', ...feed, photo: feedPhoto }}
          onShared={onShared || onClose}
          onClose={closeShare}
        />
      )}
    </>
  )
}

// Waagerechte Leiste, die gewählte Vorschau steht in der Mitte
function Strip({ on, children }) {
  const ref = useRef(null)
  const first = useRef(true)
  useEffect(() => {
    const box = ref.current; const el = box.querySelector('[aria-pressed="true"]')
    if (el) box.scrollTo({ left: el.offsetLeft - box.offsetLeft - (box.clientWidth - el.offsetWidth) / 2, behavior: first.current ? 'auto' : 'smooth' })
    first.current = false
  }, [on])
  return <div ref={ref} className="studio-strip">{children}</div>
}

function LayoutThumb({ scene, photo, content, design, delay, label, on, onClick }) {
  const ref = useRef(null)
  const key = JSON.stringify(design)
  useEffect(() => {
    let off = false
    const id = setTimeout(async () => {
      try {
        const [bg, next] = [document.createElement('canvas'), document.createElement('canvas')]
        await paintScene(bg, scene, 270, 338, photo)
        await drawShareCard(next, { bg, scene, content, design, k: 0.2 })
        const el = ref.current
        if (off || !el) return
        el.width = next.width; el.height = next.height; el.getContext('2d').drawImage(next, 0, 0)
      } catch { /* Hintergrund lädt nicht: Vorschau bleibt leer */ }
    }, 180 + delay)
    return () => { off = true; clearTimeout(id) }
  }, [scene, photo, content, key]) // eslint-disable-line react-hooks/exhaustive-deps
  return <button type="button" className="studio-thumb wide press-scale" aria-pressed={on} onClick={onClick}><span className="studio-pic"><canvas ref={ref} width={1} height={1} /></span><span>{label}</span></button>
}

function SceneThumb({ scene, delay, label, on, onClick }) {
  const ref = useRef(null)
  useEffect(() => {
    const id = setTimeout(() => { if (ref.current) paintScene(ref.current, scene, 150, 190).catch(() => {}) }, 60 + delay)
    return () => clearTimeout(id)
  }, [scene, delay])
  return <button type="button" className="studio-thumb press-scale" aria-pressed={on} onClick={onClick}><span className="studio-pic"><canvas ref={ref} width={1} height={1} /></span><span>{label}</span></button>
}
