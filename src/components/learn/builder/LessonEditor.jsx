import { useState, useRef, lazy, Suspense } from 'react'
import { createPortal } from 'react-dom'
import {
  Plus, Trash2, BookOpen, Lightbulb, HelpCircle, Sparkles, Heart, Hand, HandHeart, Eye, Check, X,
  SeparatorHorizontal, Heading, AlignLeft, GripVertical, Copy, Bookmark, BookMarked, ChevronUp, ChevronDown,
} from 'lucide-react'
import { formatReferenceLabel } from '../../../lib/bibleLink'
import { normalizeLesson } from '../../../lib/learn/userCourses'
import { BLOCK_TYPES, newBlock, newId } from '../../../lib/learn/blocks'
import { Overlay, font, label, muted, card, input, primaryBtn, secondaryBtn } from '../mentoring/ui'
import { useT } from '../../../i18n'

const VersePickerSheet = lazy(() => import('../../bible/VersePickerSheet'))
const LessonPlayer = lazy(() => import('../LessonPlayer'))

export const BLOCK_ICONS = {
  page: SeparatorHorizontal, heading: Heading, text: AlignLeft, passage: BookOpen, info: Lightbulb,
  highlight: Sparkles, reveal: Eye, quiz: HelpCircle, question: Heart, memory: Bookmark,
  links: BookMarked, steps: Hand, prayer: HandHeart,
}
const typeMeta = type => BLOCK_TYPES.find(b => b.type === type)

const field = { ...input, backgroundColor: 'var(--color-bg)', border: '1px solid var(--color-border, var(--color-bg-secondary))' }
const Area = ({ value, onChange, rows = 2, placeholder, max = 2000, style }) => (
  <textarea value={value} onChange={e => onChange(e.target.value)} rows={rows} maxLength={max} placeholder={placeholder} style={{ ...field, ...style }} />
)
const Line = ({ value, onChange, placeholder, max = 200, style }) => (
  <input value={value} onChange={e => onChange(e.target.value)} maxLength={max} placeholder={placeholder} style={{ ...field, ...style }} />
)
const iconBtn = disabled => ({ background: 'none', border: 'none', padding: 5, cursor: disabled ? 'default' : 'pointer', color: 'var(--color-text-secondary)', opacity: disabled ? 0.3 : 1, display: 'flex' })

function SmallAdd({ children, onClick }) {
  return (
    <button type="button" onClick={onClick} style={{ display: 'flex', alignItems: 'center', gap: 5, alignSelf: 'flex-start', padding: '6px 10px', borderRadius: 16, border: '1.5px dashed var(--color-accent)', background: 'none', cursor: 'pointer', fontFamily: font, fontSize: 12.5, fontWeight: 600, color: 'var(--color-accent)' }}>
      <Plus size={13} /> {children}
    </button>
  )
}

function RefChip({ r, onRemove }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 6px 6px 10px', borderRadius: 16, backgroundColor: 'var(--color-accent-light)', fontFamily: font, fontSize: 13, fontWeight: 600, color: 'var(--color-text)' }}>
      <BookOpen size={13} style={{ color: 'var(--color-accent)' }} /> {formatReferenceLabel(r)}
      <button type="button" onClick={onRemove} style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', display: 'flex' }}><X size={14} style={{ color: 'var(--color-text-muted)' }} /></button>
    </span>
  )
}

// „+“ zwischen zwei Bausteinen
function InsertHere({ onClick, big }) {
  const { t } = useT()
  if (big) {
    return (
      <button type="button" onClick={onClick} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, width: '100%', padding: 14, borderRadius: 16, border: '1.5px dashed var(--color-accent)', background: 'none', cursor: 'pointer', fontFamily: font, fontSize: 14.5, fontWeight: 700, color: 'var(--color-accent)' }}>
        <Plus size={18} /> {t('Baustein hinzufügen')}
      </button>
    )
  }
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '-4px 0' }}>
      <span style={{ flex: 1, height: 1, backgroundColor: 'var(--color-bg-secondary)' }} />
      <button type="button" onClick={onClick} aria-label={t('Baustein hier einfügen')} style={{ width: 28, height: 28, borderRadius: 14, border: '1.5px solid var(--color-accent)', backgroundColor: 'var(--color-bg)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0 }}>
        <Plus size={15} style={{ color: 'var(--color-accent)' }} />
      </button>
      <span style={{ flex: 1, height: 1, backgroundColor: 'var(--color-bg-secondary)' }} />
    </div>
  )
}

// Auswahl, welcher Baustein eingefügt wird
function BlockPalette({ onPick, onClose }) {
  const { t } = useT()
  return createPortal(
    <div style={{ position: 'fixed', inset: 0, zIndex: 92 }}>
      <div onClick={onClose} style={{ position: 'absolute', inset: 0, backgroundColor: 'rgba(0,0,0,0.45)' }} />
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, maxWidth: 448, margin: '0 auto', maxHeight: '82%', overflowY: 'auto', backgroundColor: 'var(--color-bg)', borderRadius: '20px 20px 0 0', padding: '16px 16px calc(16px + env(safe-area-inset-bottom, 0px))' }}>
        <div style={{ display: 'flex', alignItems: 'center', marginBottom: 12 }}>
          <p style={{ flex: 1, margin: 0, fontFamily: font, fontSize: 17, fontWeight: 700, color: 'var(--color-text)' }}>{t('Baustein wählen')}</p>
          <button onClick={onClose} aria-label={t('Schließen')} style={{ background: 'none', border: 'none', padding: 4, cursor: 'pointer' }}><X size={20} style={{ color: 'var(--color-text-secondary)' }} /></button>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          {BLOCK_TYPES.map(b => {
            const Icon = BLOCK_ICONS[b.type]
            return (
              <button key={b.type} type="button" onClick={() => onPick(b.type)} style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 6, textAlign: 'left', padding: 12, borderRadius: 14, cursor: 'pointer', border: '1px solid var(--color-bg-secondary)', backgroundColor: 'var(--color-bg-secondary)' }}>
                <span style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: 'var(--color-accent-light)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Icon size={15} style={{ color: 'var(--color-accent)' }} />
                </span>
                <span style={{ fontFamily: font, fontSize: 14, fontWeight: 700, color: 'var(--color-text)' }}>{t(b.label)}</span>
                <span style={{ fontFamily: font, fontSize: 11.5, color: 'var(--color-text-secondary)', lineHeight: 1.35 }}>{t(b.hint)}</span>
              </button>
            )
          })}
        </div>
      </div>
    </div>,
    document.body,
  )
}

// Eingabefelder je Bausteintyp
function BlockFields({ b, set, onPickVerse }) {
  const { t } = useT()
  switch (b.type) {
    case 'page': return <Line value={b.title} onChange={v => set({ title: v })} placeholder={t('Titel der Seite (z. B. „Lies den Text“)')} max={120} />
    case 'heading': return <Line value={b.text} onChange={v => set({ text: v })} placeholder={t('Überschrift')} max={200} style={{ fontWeight: 700, fontSize: 16 }} />
    case 'text': return <Area value={b.text} onChange={v => set({ text: v })} rows={4} max={6000} placeholder={t('Schreib hier … (Stellen wie „Römer 5,12“ werden automatisch antippbar)')} />
    case 'passage': case 'memory':
      return b.ref
        ? <div><RefChip r={b.ref} onRemove={() => set({ ref: null })} /></div>
        : <SmallAdd onClick={() => onPickVerse(att => set({ ref: att }))}>{t('Bibelstelle wählen')}</SmallAdd>
    case 'links':
      return (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {b.refs.map((r, i) => <RefChip key={i} r={r} onRemove={() => set({ refs: b.refs.filter((_, j) => j !== i) })} />)}
          <SmallAdd onClick={() => onPickVerse(att => set({ refs: [...b.refs, att] }))}>{t('Bibelstelle')}</SmallAdd>
        </div>
      )
    case 'info': return <>
      <Line value={b.title} onChange={v => set({ title: v })} placeholder={t('Titel (optional, z. B. „Gut zu wissen“)')} max={120} />
      <Area value={b.text} onChange={v => set({ text: v })} rows={3} max={3000} placeholder={t('Hintergrund, Kultur, Begriffe …')} />
    </>
    case 'highlight': return <Area value={b.text} onChange={v => set({ text: v })} max={600} placeholder={t('Das Wichtigste in einem Satz')} />
    case 'reveal': return <>
      <Line value={b.q} onChange={v => set({ q: v })} placeholder={t('Frage')} max={500} />
      <Area value={b.a} onChange={v => set({ a: v })} max={3000} placeholder={t('Antwort (wird erst nach dem Nachdenken aufgedeckt)')} />
    </>
    case 'question': return <Area value={b.q} onChange={v => set({ q: v })} max={500} placeholder={t('z. B. „Wo erlebst du gerade, dass …?“')} />
    case 'quiz': return <>
      <Line value={b.q} onChange={v => set({ q: v })} placeholder={t('Frage')} max={500} />
      {b.options.map((o, oi) => (
        <div key={oi} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button type="button" onClick={() => set({ correct: oi })} aria-label={t('Richtige Antwort')} aria-pressed={b.correct === oi}
            style={{ width: 24, height: 24, borderRadius: 12, flexShrink: 0, border: `2px solid ${b.correct === oi ? '#2E9E5B' : 'var(--color-text-muted)'}`, backgroundColor: b.correct === oi ? '#2E9E5B' : 'transparent', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0 }}>
            {b.correct === oi && <Check size={13} strokeWidth={3} color="#fff" />}
          </button>
          <Line value={o} onChange={v => set({ options: b.options.map((x, xi) => (xi === oi ? v : x)) })} placeholder={t('Antwort {n}', { n: String.fromCharCode(65 + oi) })} />
          {b.options.length > 2 && (
            <button type="button" style={iconBtn(false)} aria-label={t('Entfernen')}
              onClick={() => set({ options: b.options.filter((_, xi) => xi !== oi), correct: b.correct === oi ? 0 : b.correct > oi ? b.correct - 1 : b.correct })}>
              <X size={15} />
            </button>
          )}
        </div>
      ))}
      {b.options.length < 6 && <SmallAdd onClick={() => set({ options: [...b.options, ''] })}>{t('Antwort')}</SmallAdd>}
      <p style={{ ...muted, fontSize: 12 }}>{t('Tippe auf den Kreis, um die richtige Antwort zu markieren.')}</p>
      <Area value={b.explain} onChange={v => set({ explain: v })} max={1000} placeholder={t('Erklärung nach dem Antworten (optional)')} />
    </>
    case 'steps': return <>
      {b.options.map((o, oi) => (
        <div key={oi} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <Line value={o} onChange={v => set({ options: b.options.map((x, xi) => (xi === oi ? v : x)) })} placeholder={t('z. B. „Lies Psalm 23 und schreib auf, was dir auffällt.“')} max={500} />
          {b.options.length > 1 && <button type="button" style={iconBtn(false)} aria-label={t('Entfernen')} onClick={() => set({ options: b.options.filter((_, xi) => xi !== oi) })}><X size={15} /></button>}
        </div>
      ))}
      {b.options.length < 12 && <SmallAdd onClick={() => set({ options: [...b.options, ''] })}>{t('Schritt')}</SmallAdd>}
      <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontFamily: font, fontSize: 13, color: 'var(--color-text-secondary)', cursor: 'pointer' }}>
        <input type="checkbox" checked={b.custom} onChange={e => set({ custom: e.target.checked })} />
        {t('Eigenen Schritt erlauben')}
      </label>
    </>
    case 'prayer': return <Area value={b.text} onChange={v => set({ text: v })} rows={3} max={3000} placeholder={t('Ein Gebet zum Mitbeten')} />
    default: return null
  }
}

// Baukasten für eine Lektion: Bausteine frei einfügen, anordnen (Griff ziehen oder Pfeile),
// duplizieren, löschen. „Neue Seite“ teilt den Ablauf in Schritte.
export default function LessonEditor({ course, lesson, index, onChange, onClose }) {
  const { t } = useT()
  const [picker, setPicker] = useState(null) // callback(att)
  const [palette, setPalette] = useState(null) // Einfüge-Index
  const [preview, setPreview] = useState(false)
  const [drag, setDrag] = useState(null) // { from, to, dy }
  const itemRefs = useRef({})
  const dragRef = useRef(null)
  const blocks = lesson.blocks || []
  const set = patch => onChange({ ...lesson, ...patch })
  const setBlocks = next => set({ blocks: next })
  const setBlock = (id, patch) => setBlocks(blocks.map(b => (b.id === id ? { ...b, ...patch } : b)))
  const move = (from, to) => {
    if (to < 0 || to >= blocks.length || from === to) return
    const next = [...blocks]
    const [x] = next.splice(from, 1)
    next.splice(to, 0, x)
    setBlocks(next)
  }
  const ok = lesson.title.trim().length > 0
  let pageNo = 1

  function insert(type) {
    const at = palette ?? blocks.length
    const next = [...blocks]
    next.splice(at, 0, newBlock(type))
    setBlocks(next)
    setPalette(null)
  }

  function pickVerse(att) {
    const r = { book: att.book, chapter: att.chapter, verseStart: att.verseStart ?? null, verseEnd: att.verseEnd ?? att.verseStart ?? null }
    picker?.(r)
    setPicker(null)
  }

  // Ziehen am Griff: Zielposition anhand der Blockmitten bestimmen
  function onGripDown(e, i) {
    e.preventDefault()
    e.currentTarget.setPointerCapture?.(e.pointerId)
    dragRef.current = { from: i, startY: e.clientY, startScroll: 0, scroller: e.currentTarget.closest('div[style*="overflow-y"]') }
    dragRef.current.startScroll = dragRef.current.scroller?.scrollTop || 0
    setDrag({ from: i, to: i, dy: 0 })
  }
  function onGripMove(e) {
    const d = dragRef.current
    if (!d) return
    const sc = d.scroller
    if (sc) {
      const r = sc.getBoundingClientRect()
      if (e.clientY < r.top + 70) sc.scrollTop -= 14
      else if (e.clientY > r.bottom - 70) sc.scrollTop += 14
    }
    let to = d.from
    blocks.forEach((b, j) => {
      if (j === d.from) return
      const r = itemRefs.current[b.id]?.getBoundingClientRect()
      if (!r) return
      const mid = r.top + r.height / 2
      if (j < d.from && e.clientY < mid && to > j) to = j
      if (j > d.from && e.clientY > mid) to = j
    })
    const dy = e.clientY - d.startY + ((sc?.scrollTop || 0) - d.startScroll)
    setDrag({ from: d.from, to, dy })
  }
  function onGripUp() {
    const d = drag
    dragRef.current = null
    setDrag(null)
    if (d) move(d.from, d.to)
  }

  return (
    <Overlay
      title={t('Lektion {n} bearbeiten', { n: index + 1 })}
      onClose={onClose}
      z={78}
      footer={<>
        <button style={{ ...secondaryBtn, flex: 1 }} disabled={!ok} onClick={() => setPreview(true)}><Eye size={16} /> {t('Vorschau')}</button>
        <button style={{ ...primaryBtn(false), flex: 1 }} onClick={onClose}>{t('Fertig')}</button>
      </>}
    >
      <div style={{ ...card, display: 'flex', flexDirection: 'column', gap: 8 }}>
        <Line value={lesson.title} onChange={v => set({ title: v })} placeholder={t('Titel der Lektion *')} max={120} style={{ fontWeight: 700, fontSize: 16 }} />
        <Line value={lesson.teaser} onChange={v => set({ teaser: v })} placeholder={t('Kurzbeschreibung (eine Zeile)')} />
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <span style={{ ...muted, fontSize: 13 }}>{t('Dauer')}</span>
          {[5, 10, 15, 20, 30, 45].map(m => (
            <button key={m} type="button" onClick={() => set({ minutes: m })} style={{ padding: '5px 9px', borderRadius: 12, border: `1.5px solid ${lesson.minutes === m ? 'var(--color-accent)' : 'var(--color-bg)'}`, backgroundColor: lesson.minutes === m ? 'var(--color-accent-light)' : 'var(--color-bg)', color: 'var(--color-text)', fontFamily: font, fontSize: 12.5, cursor: 'pointer' }}>
              {t('{n} Min.', { n: m })}
            </button>
          ))}
        </div>
      </div>

      <p style={{ ...muted, fontSize: 12.5 }}>{t('Bau deine Lektion so, wie du willst: Bausteine mit + einfügen, am Griff ziehen oder mit den Pfeilen verschieben. „Neue Seite“ teilt den Ablauf in Schritte.')}</p>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <p style={{ ...label, display: 'flex', alignItems: 'center', gap: 6 }}><SeparatorHorizontal size={12} /> {t('Seite {n}', { n: 1 })}</p>
        {blocks.map((b, i) => {
          const Icon = BLOCK_ICONS[b.type]
          const isPage = b.type === 'page'
          if (isPage) pageNo += 1
          const dragging = drag?.from === i
          const showLine = drag && !dragging && drag.to === i
          return (
            <div key={b.id} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {!drag && <InsertHere onClick={() => setPalette(i)} />}
              {showLine && drag.to < drag.from && <div style={{ height: 3, borderRadius: 2, backgroundColor: 'var(--color-accent)' }} />}
              <div
                ref={el => { itemRefs.current[b.id] = el }}
                style={{
                  ...card,
                  padding: 10,
                  display: 'flex', flexDirection: 'column', gap: 8,
                  border: isPage ? '1.5px solid var(--color-accent)' : '1px solid var(--color-bg-secondary)',
                  backgroundColor: isPage ? 'var(--color-accent-light)' : 'var(--color-bg-secondary)',
                  transform: dragging ? `translateY(${drag.dy}px)` : undefined,
                  boxShadow: dragging ? '0 10px 30px rgba(0,0,0,0.35)' : undefined,
                  position: 'relative', zIndex: dragging ? 2 : undefined,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                  <span
                    onPointerDown={e => onGripDown(e, i)}
                    onPointerMove={onGripMove}
                    onPointerUp={onGripUp}
                    onPointerCancel={onGripUp}
                    aria-label={t('Verschieben')}
                    style={{ display: 'flex', padding: 4, cursor: 'grab', touchAction: 'none', color: 'var(--color-text-muted)' }}
                  >
                    <GripVertical size={18} />
                  </span>
                  <Icon size={14} style={{ color: 'var(--color-accent)', flexShrink: 0 }} />
                  <span style={{ ...label, flex: 1, marginLeft: 4, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{isPage ? t('Neue Seite · Seite {n}', { n: pageNo }) : t(typeMeta(b.type)?.label)}</span>
                  <button type="button" style={iconBtn(i === 0)} disabled={i === 0} onClick={() => move(i, i - 1)} aria-label={t('Nach oben')}><ChevronUp size={17} /></button>
                  <button type="button" style={iconBtn(i === blocks.length - 1)} disabled={i === blocks.length - 1} onClick={() => move(i, i + 1)} aria-label={t('Nach unten')}><ChevronDown size={17} /></button>
                  <button type="button" style={iconBtn(false)} onClick={() => { const next = [...blocks]; next.splice(i + 1, 0, { ...JSON.parse(JSON.stringify(b)), id: newId() }); setBlocks(next) }} aria-label={t('Duplizieren')}><Copy size={15} /></button>
                  <button type="button" style={iconBtn(false)} onClick={() => setBlocks(blocks.filter(x => x.id !== b.id))} aria-label={t('Entfernen')}><Trash2 size={15} /></button>
                </div>
                <BlockFields b={b} set={patch => setBlock(b.id, patch)} onPickVerse={cb => setPicker(() => cb)} />
              </div>
              {showLine && drag.to > drag.from && <div style={{ height: 3, borderRadius: 2, backgroundColor: 'var(--color-accent)' }} />}
            </div>
          )
        })}
        <InsertHere big onClick={() => setPalette(blocks.length)} />
      </div>

      {palette != null && <BlockPalette onPick={insert} onClose={() => setPalette(null)} />}
      {picker && createPortal(
        <div style={{ position: 'fixed', inset: 0, zIndex: 90 }}>
          <Suspense fallback={null}>
            <VersePickerSheet onClose={() => setPicker(null)} onSelect={pickVerse} />
          </Suspense>
        </div>,
        document.body,
      )}
      {preview && (
        <Suspense fallback={null}>
          <LessonPlayer
            course={{ ...course, lessons: course.lessons.map(normalizeLesson) }}
            index={index}
            saved={null}
            preview
            zIndex={95}
            onSave={async () => true}
            onClose={() => setPreview(false)}
            onNext={null}
          />
        </Suspense>
      )}
    </Overlay>
  )
}
