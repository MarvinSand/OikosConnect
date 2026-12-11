import { useState, lazy, Suspense } from 'react'
import { Plus, Trash2, BookOpen, Lightbulb, Brain, HelpCircle, Sparkles, Heart, Hand, HandHeart, Flag, Eye, Check, X } from 'lucide-react'
import { createPortal } from 'react-dom'
import { formatReferenceLabel } from '../../../lib/bibleLink'
import { normalizeLesson } from '../../../lib/learn/userCourses'
import { Overlay, font, label, muted, card, input, primaryBtn, secondaryBtn } from '../mentoring/ui'
import { useT } from '../../../i18n'

const VersePickerSheet = lazy(() => import('../../bible/VersePickerSheet'))
const LessonPlayer = lazy(() => import('../LessonPlayer'))

const field = { ...input, backgroundColor: 'var(--color-bg)', border: '1px solid var(--color-border, var(--color-bg-secondary))' }

function Section({ icon: Icon, title, hint, children }) {
  return (
    <div style={{ ...card, display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <span style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: 'var(--color-accent-light)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
          <Icon size={16} style={{ color: 'var(--color-accent)' }} />
        </span>
        <div style={{ minWidth: 0 }}>
          <p style={{ margin: 0, fontFamily: font, fontSize: 15.5, fontWeight: 700, color: 'var(--color-text)' }}>{title}</p>
          {hint && <p style={{ ...muted, fontSize: 12 }}>{hint}</p>}
        </div>
      </div>
      {children}
    </div>
  )
}

function AddBtn({ icon: Icon = Plus, children, onClick }) {
  return (
    <button type="button" onClick={onClick} style={{ display: 'flex', alignItems: 'center', gap: 6, alignSelf: 'flex-start', padding: '8px 12px', borderRadius: 20, border: '1.5px dashed var(--color-accent)', background: 'none', cursor: 'pointer', fontFamily: font, fontSize: 13, fontWeight: 600, color: 'var(--color-accent)' }}>
      <Icon size={14} /> {children}
    </button>
  )
}

function Remove({ onClick }) {
  const { t } = useT()
  return (
    <button type="button" onClick={onClick} aria-label={t('Entfernen')} style={{ background: 'none', border: 'none', padding: 4, cursor: 'pointer', flexShrink: 0 }}>
      <Trash2 size={16} style={{ color: 'var(--color-text-muted)' }} />
    </button>
  )
}

function Block({ children, onRemove }) {
  return (
    <div style={{ display: 'flex', gap: 6, alignItems: 'flex-start', padding: 10, borderRadius: 12, backgroundColor: 'var(--color-bg)' }}>
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>{children}</div>
      <Remove onClick={onRemove} />
    </div>
  )
}

function RefChips({ refs, onRemove }) {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
      {refs.map((r, i) => (
        <span key={i} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 6px 6px 10px', borderRadius: 16, backgroundColor: 'var(--color-accent-light)', fontFamily: font, fontSize: 13, fontWeight: 600, color: 'var(--color-text)' }}>
          <BookOpen size={13} style={{ color: 'var(--color-accent)' }} /> {formatReferenceLabel(r)}
          <button type="button" onClick={() => onRemove(i)} style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', display: 'flex' }}><X size={14} style={{ color: 'var(--color-text-muted)' }} /></button>
        </span>
      ))}
    </div>
  )
}

const Area = ({ value, onChange, rows = 2, placeholder, max = 2000 }) => (
  <textarea value={value} onChange={e => onChange(e.target.value)} rows={rows} maxLength={max} placeholder={placeholder} style={field} />
)
const Line = ({ value, onChange, placeholder, max = 200 }) => (
  <input value={value} onChange={e => onChange(e.target.value)} maxLength={max} placeholder={placeholder} style={field} />
)

// Baukasten für eine Lektion: dieselben Bausteine wie die offiziellen Lektionen
// (Bibelstellen, Info-Karten, Aufdeck-Fragen, Quiz, Aha, Herz-Fragen, Schritte, Gebet).
// Leere Abschnitte überspringt der Player.
export default function LessonEditor({ course, lesson, index, onChange, onClose }) {
  const { t } = useT()
  const [picker, setPicker] = useState(null) // 'read' | 'memory' | 'more'
  const [preview, setPreview] = useState(false)
  const set = patch => onChange({ ...lesson, ...patch })
  const setAt = (key, i, val) => set({ [key]: lesson[key].map((x, j) => (j === i ? val : x)) })
  const removeAt = (key, i) => set({ [key]: lesson[key].filter((_, j) => j !== i) })
  const ok = lesson.title.trim().length > 0

  function pickVerse(att) {
    const r = { book: att.book, chapter: att.chapter, verseStart: att.verseStart ?? null, verseEnd: att.verseEnd ?? att.verseStart ?? null }
    if (picker === 'read') set({ read: [...lesson.read, r] })
    if (picker === 'more') set({ more: [...lesson.more, r] })
    if (picker === 'memory') set({ memory: r })
    setPicker(null)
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
      <p style={muted}>{t('Baue deine Lektion aus Bausteinen. Alles außer dem Titel ist optional – leere Abschnitte werden übersprungen.')}</p>

      <Section icon={Flag} title={t('Einstieg')} hint={t('Worum geht es? Hol die Leute ab.')}>
        <Line value={lesson.title} onChange={v => set({ title: v })} placeholder={t('Titel der Lektion *')} max={120} />
        <Line value={lesson.teaser} onChange={v => set({ teaser: v })} placeholder={t('Kurzbeschreibung (eine Zeile)')} />
        <Area value={lesson.hook} onChange={v => set({ hook: v })} rows={3} placeholder={t('Einstieg: eine Geschichte, Frage oder ein Bild')} max={3000} />
        <Area value={lesson.goal} onChange={v => set({ goal: v })} placeholder={t('Ziel: Was nimmt man mit?')} max={1000} />
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ ...muted, fontSize: 13 }}>{t('Dauer')}</span>
          {[5, 10, 15, 20, 30].map(m => (
            <button key={m} type="button" onClick={() => set({ minutes: m })} style={{ padding: '6px 10px', borderRadius: 12, border: `1.5px solid ${lesson.minutes === m ? 'var(--color-accent)' : 'var(--color-bg)'}`, backgroundColor: lesson.minutes === m ? 'var(--color-accent-light)' : 'var(--color-bg)', color: 'var(--color-text)', fontFamily: font, fontSize: 13, cursor: 'pointer' }}>
              {t('{n} Min.', { n: m })}
            </button>
          ))}
        </div>
      </Section>

      <Section icon={BookOpen} title={t('Lesen')} hint={t('Bibelstellen erscheinen mit Text in der gewählten Übersetzung.')}>
        <RefChips refs={lesson.read} onRemove={i => removeAt('read', i)} />
        <AddBtn icon={BookOpen} onClick={() => setPicker('read')}>{t('Bibelstelle')}</AddBtn>
        {lesson.context.map((c, i) => (
          <Block key={i} onRemove={() => removeAt('context', i)}>
            <p style={{ ...label, display: 'flex', alignItems: 'center', gap: 5 }}><Lightbulb size={12} /> {t('Gut zu wissen')}</p>
            <Area value={c} onChange={v => setAt('context', i, v)} rows={3} placeholder={t('Hintergrund, Kultur, Begriffe … (Stellen wie „Römer 5,12“ werden automatisch antippbar)')} />
          </Block>
        ))}
        <AddBtn icon={Lightbulb} onClick={() => set({ context: [...lesson.context, ''] })}>{t('Info-Karte')}</AddBtn>
      </Section>

      <Section icon={Brain} title={t('Kopf: Verstehen')} hint={t('Fragen zum Aufdecken und Quizfragen')}>
        {lesson.head.map((h, i) => (
          <Block key={i} onRemove={() => removeAt('head', i)}>
            <p style={{ ...label, display: 'flex', alignItems: 'center', gap: 5 }}><Eye size={12} /> {t('Aufdeck-Karte')}</p>
            <Line value={h.q} onChange={v => setAt('head', i, { ...h, q: v })} placeholder={t('Frage')} max={500} />
            <Area value={h.a} onChange={v => setAt('head', i, { ...h, a: v })} placeholder={t('Antwort (wird erst nach dem Nachdenken aufgedeckt)')} />
          </Block>
        ))}
        <AddBtn icon={Eye} onClick={() => set({ head: [...lesson.head, { q: '', a: '' }] })}>{t('Aufdeck-Karte')}</AddBtn>
        {lesson.quizzes.map((qz, i) => (
          <Block key={i} onRemove={() => removeAt('quizzes', i)}>
            <p style={{ ...label, display: 'flex', alignItems: 'center', gap: 5 }}><HelpCircle size={12} /> {t('Quizfrage')}</p>
            <Line value={qz.q} onChange={v => setAt('quizzes', i, { ...qz, q: v })} placeholder={t('Frage')} max={500} />
            {qz.options.map((o, oi) => (
              <div key={oi} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <button type="button" onClick={() => setAt('quizzes', i, { ...qz, correct: oi })} aria-label={t('Richtige Antwort')} aria-pressed={qz.correct === oi}
                  style={{ width: 24, height: 24, borderRadius: 12, flexShrink: 0, border: `2px solid ${qz.correct === oi ? '#2E9E5B' : 'var(--color-text-muted)'}`, backgroundColor: qz.correct === oi ? '#2E9E5B' : 'transparent', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0 }}>
                  {qz.correct === oi && <Check size={13} strokeWidth={3} color="#fff" />}
                </button>
                <Line value={o} onChange={v => setAt('quizzes', i, { ...qz, options: qz.options.map((x, xi) => (xi === oi ? v : x)) })} placeholder={t('Antwort {n}', { n: String.fromCharCode(65 + oi) })} />
                {qz.options.length > 2 && <Remove onClick={() => setAt('quizzes', i, { ...qz, options: qz.options.filter((_, xi) => xi !== oi), correct: qz.correct === oi ? 0 : qz.correct > oi ? qz.correct - 1 : qz.correct })} />}
              </div>
            ))}
            {qz.options.length < 5 && <AddBtn onClick={() => setAt('quizzes', i, { ...qz, options: [...qz.options, ''] })}>{t('Antwort')}</AddBtn>}
            <p style={{ ...muted, fontSize: 12 }}>{t('Tippe auf den Kreis, um die richtige Antwort zu markieren.')}</p>
            <Area value={qz.explain} onChange={v => setAt('quizzes', i, { ...qz, explain: v })} placeholder={t('Erklärung nach dem Antworten (optional)')} max={1000} />
          </Block>
        ))}
        <AddBtn icon={HelpCircle} onClick={() => set({ quizzes: [...lesson.quizzes, { q: '', options: ['', '', ''], correct: 0, explain: '' }] })}>{t('Quizfrage')}</AddBtn>
      </Section>

      <Section icon={Sparkles} title={t('Aha-Moment')} hint={t('Das Wichtigste in einem Satz, Merkvers, zum Weiterlesen')}>
        <Area value={lesson.aha} onChange={v => set({ aha: v })} placeholder={t('Kernsatz')} max={600} />
        {lesson.memory
          ? <div><p style={label}>{t('Merkvers')}</p><RefChips refs={[lesson.memory]} onRemove={() => set({ memory: null })} /></div>
          : <AddBtn icon={BookOpen} onClick={() => setPicker('memory')}>{t('Merkvers')}</AddBtn>}
        {lesson.more.length > 0 && <div><p style={label}>{t('Zum Weiterlesen')}</p><RefChips refs={lesson.more} onRemove={i => removeAt('more', i)} /></div>}
        <AddBtn icon={BookOpen} onClick={() => setPicker('more')}>{t('Zum Weiterlesen')}</AddBtn>
      </Section>

      <Section icon={Heart} title={t('Herz: Fühlen')} hint={t('Persönliche Fragen – die Antworten sieht nur die lesende Person.')}>
        {lesson.heart.map((q, i) => (
          <Block key={i} onRemove={() => removeAt('heart', i)}>
            <Area value={q} onChange={v => setAt('heart', i, v)} placeholder={t('Herz-Frage')} max={500} />
          </Block>
        ))}
        <AddBtn icon={Heart} onClick={() => set({ heart: [...lesson.heart, ''] })}>{t('Herz-Frage')}</AddBtn>
      </Section>

      <Section icon={Hand} title={t('Hand: Tun')} hint={t('Schritte für die Woche – man kann mehrere wählen und abhaken.')}>
        {lesson.hand.map((h, i) => (
          <Block key={i} onRemove={() => removeAt('hand', i)}>
            <Area value={h} onChange={v => setAt('hand', i, v)} placeholder={t('z. B. „Lies Psalm 23 und schreib auf, was dir auffällt.“')} max={500} />
          </Block>
        ))}
        <AddBtn icon={Hand} onClick={() => set({ hand: [...lesson.hand, ''] })}>{t('Schritt')}</AddBtn>
      </Section>

      <Section icon={HandHeart} title={t('Gebet')}>
        <Area value={lesson.prayer} onChange={v => set({ prayer: v })} rows={3} placeholder={t('Ein Gebet zum Abschluss (optional)')} />
      </Section>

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
