import { useState, lazy, Suspense, Fragment } from 'react'
import { createPortal } from 'react-dom'
import { splitReferences } from '../../lib/bibleBooks'
import { formatReferenceLabel } from '../../lib/bibleLink'

const BiblePassageSheet = lazy(() => import('../discipleship/BiblePassageSheet'))

// Fließtext, in dem Bibelstellen („(1. Mose 1,31)“, „Römer 5,12“) blau und antippbar
// sind → Sheet mit Vers, Kontext, Übersetzung, Speichern. `defaultBook`/`defaultChapter`
// lösen buchlose Angaben wie „(2,10)“ oder „V. 28“ auf (z. B. Lektionstext).
export default function RefText({ text, defaultBook, defaultChapter }) {
  const [open, setOpen] = useState(null)
  const segs = splitReferences(text, { defaultBook, defaultChapter })
  if (!segs.some(s => s.ref)) return text
  return (
    <>
      {segs.map((s, i) => s.ref ? (
        <span
          key={i}
          role="button"
          tabIndex={0}
          onClick={e => { e.stopPropagation(); setOpen(s.ref) }}
          onKeyDown={e => { if (e.key === 'Enter') setOpen(s.ref) }}
          style={{ color: 'var(--color-accent-dark)', fontWeight: 600, cursor: 'pointer', textDecoration: 'underline', textDecorationThickness: 1, textUnderlineOffset: 3 }}
        >
          {s.text}
        </span>
      ) : <Fragment key={i}>{s.text}</Fragment>)}
      {open && createPortal(
        <div style={{ position: 'fixed', inset: 0, zIndex: 80 }} onClick={e => e.stopPropagation()}>
          <Suspense fallback={null}>
            <BiblePassageSheet label={formatReferenceLabel(open)} parsed={open} onClose={() => setOpen(null)} />
          </Suspense>
        </div>,
        document.body,
      )}
    </>
  )
}
