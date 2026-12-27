import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ImagePlus, Share2, X } from 'lucide-react'
import Sheet from '../engage/Sheet'
import ShareSheet from '../common/ShareSheet'
import { useToast } from '../../context/ToastContext'
import { compressImage } from '../../lib/image'
import { haptic } from '../../lib/haptics'
import { FONTS, FORMATS, OWN, SCENES, drawVerseCard, paintScene, toBlob } from '../../lib/verseCard'
import { useT } from '../../i18n'
import './verseCard.css'

const MEM = 'oikos_verse_card' // letzte Wahl (Hintergrund, Format, Schrift)
const saved = () => { try { return JSON.parse(localStorage.getItem(MEM)) || {} } catch { return {} } }

// Bibelvers als Bild: Hintergrund, Format und Schrift wählen, dann teilen.
//   text, reference („Johannes 3,16“), version („HFA“), attachment (lib/bibleLink)
export default function VerseCardSheet({ text, reference, version, attachment, onClose }) {
  const { t } = useT()
  const { showToast } = useToast()
  const mem = useMemo(saved, [])
  const [sceneId, setSceneId] = useState(() => (SCENES.some(s => s.id === mem.scene) ? mem.scene : SCENES[Math.floor(Math.random() * SCENES.length)].id))
  const [format, setFormat] = useState(FORMATS[mem.format] ? mem.format : 'story')
  const [font, setFont] = useState(FONTS[mem.font] ? mem.font : 'classic')
  const [photo, setPhoto] = useState(null) // eigenes Foto (Object-URL)
  const [small, setSmall] = useState(false)
  const [busy, setBusy] = useState(false)
  const [share, setShare] = useState(null)
  const canvas = useRef(null)
  const file = useRef(null)
  const strip = useRef(null)
  const grounds = useRef(new Map()) // gemalte Hintergründe, damit Schrift und Format sofort wechseln
  const order = photo ? [OWN, ...SCENES] : SCENES
  const scene = order.find(s => s.id === sceneId) || SCENES[0]

  const render = useCallback(async (target, fmt) => {
    const { w, h } = FORMATS[fmt]
    const key = `${scene.id}:${fmt}:${scene.id === 'own' ? photo : ''}`
    if (!grounds.current.has(key)) {
      if (grounds.current.size > 4) grounds.current.delete(grounds.current.keys().next().value)
      grounds.current.set(key, await paintScene(document.createElement('canvas'), scene, w, h, photo))
    }
    return drawVerseCard(target, { bg: grounds.current.get(key), scene, format: fmt, font, text, reference, version })
  }, [scene, photo, font, text, reference, version])

  useEffect(() => {
    let off = false
    const next = document.createElement('canvas')
    render(next, format).then(({ size }) => {
      const el = canvas.current
      if (off || !el) return
      el.width = next.width; el.height = next.height
      el.getContext('2d').drawImage(next, 0, 0)
      setSmall(size < 36)
    }).catch(() => { if (!off) showToast(t('Bild konnte nicht geladen werden'), 'error') })
    if (scene.id !== 'own') { try { localStorage.setItem(MEM, JSON.stringify({ scene: scene.id, format, font })) } catch { /* egal */ } }
    return () => { off = true }
  }, [render, format]) // eslint-disable-line react-hooks/exhaustive-deps

  // Kleine Einblendung beim Wechsel und die gewählte Vorschau in die Mitte holen
  useEffect(() => {
    const el = canvas.current
    el.classList.remove('swap'); void el.offsetWidth; el.classList.add('swap')
    const box = strip.current; const thumb = box?.querySelector('[aria-pressed="true"]')
    if (thumb) box.scrollTo({ left: thumb.offsetLeft - box.offsetLeft - (box.clientWidth - thumb.offsetWidth) / 2, behavior: 'smooth' })
  }, [sceneId, photo])
  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo) }, [photo])

  const pick = id => { if (id !== sceneId) { haptic('light'); setSceneId(id) } }
  const step = d => { const i = order.findIndex(s => s.id === scene.id); pick(order[(i + d + order.length) % order.length].id) }
  const swipe = useRef(null)

  async function pickPhoto(e) {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    try {
      const { blob } = await compressImage(f, 1920, 0.85)
      setPhoto(URL.createObjectURL(blob)); setSceneId('own')
    } catch { showToast(t('Bild konnte nicht geladen werden'), 'error') }
  }

  async function openShare() {
    if (busy) return
    setBusy(true)
    try {
      const blob = await toBlob(canvas.current)
      haptic('light')
      setShare({ blob, url: URL.createObjectURL(blob) })
    } catch { showToast(t('Bild konnte nicht erstellt werden'), 'error') } finally { setBusy(false) }
  }
  const closeShare = () => { URL.revokeObjectURL(share.url); setShare(null) }

  // Im Feed passt Hochkant 4:5 besser als die lange Story
  async function feedPhoto() {
    if (format !== 'story') return share.blob
    const c = document.createElement('canvas')
    await render(c, 'post')
    return toBlob(c)
  }

  return (
    <>
      <Sheet onClose={onClose} label={t('Verskarte')} style={{ display: 'flex', flexDirection: 'column', height: '94dvh', maxHeight: '94dvh', overflow: 'hidden' }}>
        <div data-sheet-drag style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12, flexShrink: 0 }}>
          <h3 style={{ margin: 0, fontSize: 19, fontWeight: 700 }}>{t('Verskarte')}</h3>
          <button type="button" onClick={onClose} aria-label={t('Schließen')} style={{ width: 36, height: 36, margin: '-6px -8px', border: 'none', background: 'none', cursor: 'pointer', color: 'var(--color-text-secondary)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><X size={20} /></button>
        </div>

        <div className="vc-stage"
          onPointerDown={e => { swipe.current = e.clientX }}
          onPointerUp={e => { const dx = e.clientX - (swipe.current ?? e.clientX); swipe.current = null; if (Math.abs(dx) > 42) step(dx < 0 ? 1 : -1) }}
          onPointerCancel={() => { swipe.current = null }}>
          <canvas ref={canvas} className="vc-card" width={FORMATS[format].w} height={FORMATS[format].h} role="img" aria-label={`${reference}: ${text}`} />
        </div>
        {small && <p style={{ margin: '-4px 0 12px', fontSize: 13, textAlign: 'center', color: 'var(--color-text-secondary)', flexShrink: 0 }}>{t('Mit weniger Versen wird die Schrift größer.')}</p>}

        <div ref={strip} className="vc-strip" role="group" aria-label={t('Hintergrund')}>
          <button type="button" className="vc-thumb press-scale" aria-label={t('Eigenes Foto')} aria-pressed={sceneId === 'own'} onClick={() => (photo && sceneId !== 'own' ? pick('own') : file.current.click())}>
            {photo ? <img src={photo} alt="" /> : <ImagePlus size={21} />}
          </button>
          {SCENES.map((s, i) => <Thumb key={s.id} scene={s} delay={i * 30} label={t(s.label)} on={s.id === sceneId} onClick={() => pick(s.id)} />)}
        </div>
        <input ref={file} type="file" accept="image/*" hidden onChange={pickPhoto} />

        <div className="vc-opts">
          <div className="vc-seg" role="group" aria-label={t('Format')}>
            {Object.entries(FORMATS).map(([k, f]) => (
              <button key={k} type="button" aria-pressed={format === k} onClick={() => { haptic('light'); setFormat(k) }}>{t(f.label)}</button>
            ))}
          </div>
          <div className="vc-seg" role="group" aria-label={t('Schrift')}>
            {Object.entries(FONTS).map(([k, f]) => (
              <button key={k} type="button" aria-pressed={font === k} aria-label={t(f.label)} title={t(f.label)} onClick={() => { haptic('light'); setFont(k) }}
                style={{ font: f.css(k === 'hand' ? 21 : 17), padding: '2px 10px', lineHeight: 1 }}>Aa</button>
            ))}
          </div>
        </div>

        <button type="button" className="eg-btn wide press-scale" style={{ flexShrink: 0 }} disabled={busy} onClick={openShare}><Share2 size={18} />{t('Teilen')}</button>
      </Sheet>
      {share && (
        <ShareSheet
          heading={t('Verskarte teilen')} layer={10020}
          preview={{ title: reference, subtitle: text, image: share.url }}
          image={{ blob: share.blob, name: `${reference.replace(/[^\p{L}\d]+/gu, '-')}.jpg` }}
          feed={{ body: '', category: 'bibelstelle', verse: attachment || null, photo: feedPhoto }}
          onShared={onClose}
          onClose={closeShare}
        />
      )}
    </>
  )
}

function Thumb({ scene, delay, label, on, onClick }) {
  const ref = useRef(null)
  useEffect(() => {
    const id = setTimeout(() => { if (ref.current) paintScene(ref.current, scene, 150, 216).catch(() => {}) }, 260 + delay)
    return () => clearTimeout(id)
  }, [scene, delay])
  return <button type="button" className="vc-thumb press-scale" aria-label={label} title={label} aria-pressed={on} onClick={onClick}><canvas ref={ref} width={1} height={1} /></button>
}
