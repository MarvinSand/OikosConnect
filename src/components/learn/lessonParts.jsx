import { createContext, useContext } from 'react'
import { X, Eye, Check } from 'lucide-react'
import RefText from '../bible/RefText'
import { useT } from '../../i18n'

// Gemeinsame Bausteine von LessonPlayer (offizielle Lektionen) und BlockLessonPlayer.
export const font = 'Lora, serif'
export const label = { fontFamily: font, fontSize: 11, fontWeight: 700, letterSpacing: '0.5px', textTransform: 'uppercase', color: 'var(--color-text-muted)', margin: '0 0 8px' }
export const body = { fontFamily: font, fontSize: 15.5, lineHeight: 1.65, color: 'var(--color-text)', margin: 0 }
export const card = { backgroundColor: 'var(--color-bg-secondary)', borderRadius: 16, padding: 16 }
export const input = { width: '100%', boxSizing: 'border-box', resize: 'vertical', padding: 12, borderRadius: 12, border: '1px solid var(--color-bg-secondary)', backgroundColor: 'var(--color-bg)', color: 'var(--color-text)', fontFamily: font, fontSize: 15, lineHeight: 1.5 }
export const GOOD = '#2E9E5B'
export const BAD = '#D9534F'

export function StepTitle({ icon: Icon, title, sub }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
      <span style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: 'var(--color-accent-light)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
        <Icon size={20} style={{ color: 'var(--color-accent)' }} />
      </span>
      <div>
        <h2 style={{ fontFamily: font, fontSize: 21, fontWeight: 700, color: 'var(--color-text)', margin: 0 }}>{title}</h2>
        {sub && <p style={{ fontFamily: font, fontSize: 13.5, color: 'var(--color-text-secondary)', margin: '2px 0 0' }}>{sub}</p>}
      </div>
    </div>
  )
}

// Stellen ohne Buch („(2,10)“, „V. 28“) beziehen sich auf den Lesetext der Lektion
export const RefCtx = createContext({})
export function lessonRefCtx(lesson) {
  const books = [...new Set((lesson.read || []).map(r => r.book))]
  if (books.length !== 1) return {}
  const chapters = [...new Set(lesson.read.map(r => r.chapter))]
  return { defaultBook: books[0], defaultChapter: chapters.length === 1 ? chapters[0] : undefined }
}
export const LRef = ({ text }) => <RefText text={text} {...useContext(RefCtx)} />

export function RevealQuestion({ n, item, open, onOpen, thought, onThought }) {
  const { t } = useT()
  return (
    <div style={card}>
      <p style={{ ...body, fontWeight: 700 }}>{n ? `${n}. ` : ''}<LRef text={t(item.q)} /></p>
      <textarea
        value={thought}
        onChange={e => onThought(e.target.value)}
        rows={2}
        maxLength={2000}
        placeholder={t('Deine Gedanken (optional, nur für dich sichtbar)')}
        style={{ ...input, marginTop: 10, fontSize: 14.5 }}
      />
      {!item.a ? null : open ? (
        <p style={{ ...body, marginTop: 10, color: 'var(--color-text-secondary)', borderLeft: '3px solid var(--color-accent)', paddingLeft: 12 }}><LRef text={t(item.a)} /></p>
      ) : (
        <button
          onClick={onOpen}
          style={{ marginTop: 12, display: 'flex', alignItems: 'center', gap: 6, padding: '8px 12px', borderRadius: 10, border: '1px solid var(--color-accent)', background: 'none', cursor: 'pointer', fontFamily: font, fontSize: 13.5, fontWeight: 600, color: 'var(--color-accent)' }}
        >
          <Eye size={15} /> {t('Erst überlegen, dann aufdecken')}
        </button>
      )}
    </div>
  )
}

export function Quiz({ quiz, pick, onPick }) {
  const { t } = useT()
  const answered = pick != null
  return (
    <div style={{ ...card, border: '1.5px solid var(--color-accent)' }}>
      <p style={label}>{t('Quizfrage')}</p>
      <p style={{ ...body, fontWeight: 700, marginBottom: 12 }}>{t(quiz.q)}</p>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {quiz.options.map((o, i) => {
          const isRight = i === quiz.correct
          const color = answered && isRight ? GOOD : answered && i === pick ? BAD : 'var(--color-bg)'
          return (
            <button
              key={i}
              onClick={() => !answered && onPick(i)}
              disabled={answered}
              style={{
                display: 'flex', alignItems: 'center', gap: 10, textAlign: 'left', padding: '12px 14px', borderRadius: 12,
                border: `1.5px solid ${answered && (isRight || i === pick) ? color : 'var(--color-bg)'}`,
                backgroundColor: 'var(--color-bg)', color: 'var(--color-text)', fontFamily: font, fontSize: 15,
                cursor: answered ? 'default' : 'pointer', fontWeight: answered && isRight ? 700 : 500,
              }}
            >
              <span style={{ width: 20, flexShrink: 0, color }}>{answered && isRight ? <Check size={18} strokeWidth={3} /> : answered && i === pick ? <X size={18} strokeWidth={3} /> : String.fromCharCode(65 + i)}</span>
              {t(o)}
            </button>
          )
        })}
      </div>
      {answered && (
        <p style={{ ...body, fontSize: 14.5, marginTop: 12, color: 'var(--color-text-secondary)' }}>
          <strong style={{ color: pick === quiz.correct ? GOOD : BAD }}>{pick === quiz.correct ? t('Richtig!') : t('Nicht ganz.')}</strong>{' '}<LRef text={t(quiz.explain)} />
        </p>
      )}
    </div>
  )
}

