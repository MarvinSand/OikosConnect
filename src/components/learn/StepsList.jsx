import { useState, lazy, Suspense } from 'react'
import { Check, Hand, BookOpen, StickyNote, ChevronDown } from 'lucide-react'
import BodyPortal from '../common/BodyPortal'
import { COURSES, progressKey } from '../../lib/learn/courses'
import { actionsOf } from '../../hooks/useLearnProgress'
import { findReferencesInText } from '../../lib/bibleBooks'
import { formatReferenceLabel } from '../../lib/bibleLink'
import { useT } from '../../i18n'

const BiblePassageSheet = lazy(() => import('../discipleship/BiblePassageSheet'))

const font = 'Lora, serif'
const label = { fontFamily: font, fontSize: 11, fontWeight: 700, letterSpacing: '0.5px', textTransform: 'uppercase', color: 'var(--color-text-muted)', margin: 0 }

// Alle gewählten Wochenschritte aus allen Lektionen.
export function collectSteps(progress, extra = [], only = null) {
  const out = []
  for (const c of only ? [only] : [...COURSES, ...extra]) {
    if (!c?.lessons) continue
    for (const l of c.lessons) {
      const row = progress[progressKey(c.id, l.id)]
      actionsOf(row).forEach((a, idx) => out.push({ course: c, lesson: l, row, a, idx }))
    }
  }
  return out
}

function StepItem({ item, onUpdate, onOpenRef }) {
  const { t } = useT()
  const { lesson, a } = item
  const done = !!a.done_at
  const [noteOpen, setNoteOpen] = useState(false)
  const [note, setNote] = useState(a.note || '')
  // Bibelstellen im Schritt (z. B. „Lies Psalm 8 …“) – immer im deutschen Original suchen
  const refs = findReferencesInText(a.text)

  return (
    <div style={{ padding: '12px 14px', borderRadius: 16, backgroundColor: 'var(--color-bg-secondary)', opacity: done ? 0.75 : 1 }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
        <button
          onClick={() => onUpdate(item, { done: !done })}
          aria-label={done ? t('Wieder öffnen') : t('Erledigt')}
          aria-pressed={done}
          style={{ width: 28, height: 28, borderRadius: 8, flexShrink: 0, marginTop: 1, border: '2px solid var(--color-accent)', backgroundColor: done ? 'var(--color-accent)' : 'transparent', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0 }}
        >
          {done && <Check size={15} strokeWidth={3} style={{ color: '#000' }} />}
        </button>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: 'block', fontFamily: font, fontSize: 14.5, color: 'var(--color-text)', lineHeight: 1.4, textDecoration: done ? 'line-through' : 'none' }}>
            {lesson.hand?.includes(a.text) ? t(a.text) : a.text}
          </span>
          <span style={{ display: 'block', fontFamily: font, fontSize: 12, color: 'var(--color-text-muted)', marginTop: 2 }}>
            {item.course.emoji} {t(lesson.title)}
          </span>
        </span>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 10, paddingLeft: 40 }}>
        {refs.map(r => (
          <button
            key={`${r.book}${r.chapter}${r.verseStart}`}
            onClick={() => onOpenRef(r)}
            style={{ display: 'flex', alignItems: 'center', gap: 5, padding: '6px 10px', borderRadius: 20, border: 'none', cursor: 'pointer', backgroundColor: 'var(--color-accent-light)', color: 'var(--color-text)', fontFamily: font, fontSize: 12.5, fontWeight: 600 }}
          >
            <BookOpen size={13} style={{ color: 'var(--color-accent)' }} /> {formatReferenceLabel(r)}
          </button>
        ))}
        <button
          onClick={() => setNoteOpen(o => !o)}
          style={{ display: 'flex', alignItems: 'center', gap: 5, padding: '6px 10px', borderRadius: 20, border: '1px solid var(--color-bg)', cursor: 'pointer', backgroundColor: 'var(--color-bg)', color: 'var(--color-text-secondary)', fontFamily: font, fontSize: 12.5 }}
        >
          <StickyNote size={13} /> {a.note ? t('Notiz') : t('Notiz hinzufügen')}
          <ChevronDown size={13} style={{ transform: noteOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }} />
        </button>
      </div>

      {noteOpen ? (
        <div style={{ paddingLeft: 40, marginTop: 8 }}>
          <textarea
            value={note}
            onChange={e => setNote(e.target.value)}
            onBlur={() => { if (note !== (a.note || '')) onUpdate(item, { note }) }}
            maxLength={2000}
            rows={3}
            placeholder={t('Was ist dir aufgefallen? Was hast du erlebt?')}
            style={{ width: '100%', boxSizing: 'border-box', padding: '10px 12px', borderRadius: 12, border: '1px solid var(--color-bg)', backgroundColor: 'var(--color-bg)', color: 'var(--color-text)', fontFamily: font, fontSize: 14, lineHeight: 1.5, resize: 'vertical', outline: 'none' }}
          />
        </div>
      ) : a.note ? (
        <p style={{ paddingLeft: 40, margin: '8px 0 0', fontFamily: font, fontSize: 13, fontStyle: 'italic', color: 'var(--color-text-secondary)', lineHeight: 1.45, whiteSpace: 'pre-wrap' }}>
          {a.note.length > 160 ? a.note.slice(0, 160) + '…' : a.note}
        </p>
      ) : null}
    </div>
  )
}

// „Deine Schritte“ im Lernbereich: offene Schritte abhaken, Notizen machen,
// Bibelstellen direkt öffnen (Sheet mit Kontext, Übersetzung, Speichern + Notiz).
// course: nur die Challenges dieses Kurses (Kursansicht) – Offene + Erledigte sichtbar.
export default function StepsList({ progress, onUpdate, extraCourses = [], course = null }) {
  const { t } = useT()
  const [showDone, setShowDone] = useState(!!course)
  const [showAll, setShowAll] = useState(false)
  const [ref, setRef] = useState(null)
  const all = collectSteps(progress, extraCourses, course)
  if (!all.length) return null
  all.sort((x, y) => (y.row.updated_at || '').localeCompare(x.row.updated_at || ''))
  const open = all.filter(s => !s.a.done_at)
  const done = all.filter(s => s.a.done_at)
  const visible = showAll ? open : open.slice(0, 5)

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
        <p style={label}>{course ? t('Deine Challenges') : t('Deine Schritte')}{open.length ? ` · ${course ? t('{n} offen', { n: open.length }) : open.length}` : ''}</p>
        {done.length > 0 && (
          <button onClick={() => setShowDone(s => !s)} style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', fontFamily: font, fontSize: 12.5, color: 'var(--color-accent)', fontWeight: 600 }}>
            {showDone ? t('Erledigte ausblenden') : t('Erledigt ({n})', { n: done.length })}
          </button>
        )}
      </div>
      {!open.length && !showDone && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 14px', borderRadius: 16, backgroundColor: 'var(--color-bg-secondary)' }}>
          <Hand size={18} style={{ color: 'var(--color-accent)' }} />
          <p style={{ margin: 0, fontFamily: font, fontSize: 14, color: 'var(--color-text-secondary)' }}>{t('Alle Schritte erledigt – stark!')}</p>
        </div>
      )}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {visible.map(s => (
          <StepItem key={`${progressKey(s.course.id, s.lesson.id)}#${s.idx}#${s.a.text}`} item={s} onUpdate={onUpdate} onOpenRef={setRef} />
        ))}
        {open.length > 5 && (
          <button onClick={() => setShowAll(v => !v)} style={{ alignSelf: 'center', background: 'none', border: 'none', cursor: 'pointer', fontFamily: font, fontSize: 13, color: 'var(--color-accent)', fontWeight: 600 }}>
            {showAll ? t('Weniger anzeigen') : t('Alle anzeigen ({n})', { n: open.length })}
          </button>
        )}
        {showDone && done.length > 0 && course && (
          <p style={{ ...label, marginTop: 6 }}>{t('Erledigt ✓')} · {done.length}</p>
        )}
        {showDone && done.map(s => (
          <StepItem key={`d:${progressKey(s.course.id, s.lesson.id)}#${s.idx}#${s.a.text}`} item={s} onUpdate={onUpdate} onOpenRef={setRef} />
        ))}
      </div>
      {ref && (
        <BodyPortal>
          <Suspense fallback={null}>
            <BiblePassageSheet label={formatReferenceLabel(ref)} parsed={ref} onClose={() => setRef(null)} />
          </Suspense>
        </BodyPortal>
      )}
    </div>
  )
}
