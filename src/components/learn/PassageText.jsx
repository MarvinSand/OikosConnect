import { RotateCw, BookOpen } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useStationPassage } from '../../hooks/useStationPassage'
import { DEFAULT_BIBLE_ID, getLocalReadingPosition } from '../../hooks/useBible'
import { formatReferenceLabel, buildBibleLink } from '../../lib/bibleLink'
import { useT } from '../../i18n'
import VerseSaveButton from '../bible/VerseSaveButton'
import TranslationSwitch from '../bible/TranslationSwitch'
import { useVerseBibleId } from '../../lib/versePref'

// Bibeltext direkt in der Lektion – in der Übersetzung, die zuletzt im Bibel-Tab gelesen wurde.
export default function PassageText({ refData }) {
  const { t } = useT()
  const navigate = useNavigate()
  const pref = useVerseBibleId()
  const bibleId = pref || getLocalReadingPosition()?.bibleId || DEFAULT_BIBLE_ID
  const { book, chapter, verseStart, verseEnd } = refData
  const { html, loading, error, retry } = useStationPassage(book, chapter, verseStart, verseEnd, bibleId)

  return (
    <div style={{ backgroundColor: 'var(--color-bg-secondary)', borderRadius: 16, padding: '14px 16px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
          <p style={{ fontFamily: 'Lora, serif', fontSize: 14, fontWeight: 700, color: 'var(--color-accent)', margin: 0 }}>{formatReferenceLabel(refData)}</p>
          <TranslationSwitch bibleId={bibleId} />
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
        <VerseSaveButton book={book} chapter={chapter} verseStart={verseStart} verseEnd={verseEnd} label={formatReferenceLabel(refData)} bibleId={bibleId} size={14} withText />
        <button
          onClick={() => navigate(buildBibleLink({ bibleId, book, chapter, verseStart, verseEnd }))}
          style={{ display: 'flex', alignItems: 'center', gap: 4, background: 'none', border: 'none', padding: 0, cursor: 'pointer', fontFamily: 'Lora, serif', fontSize: 12, color: 'var(--color-text-muted)' }}
        >
          <BookOpen size={13} /> {t('Kontext')}
        </button>
        </div>
      </div>
      {loading && <div style={{ height: 90, borderRadius: 10, backgroundColor: 'var(--color-warm-4)', animation: 'pulse 1.5s ease-in-out infinite' }} />}
      {!loading && error && (
        <button onClick={retry} style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'none', border: 'none', padding: 0, cursor: 'pointer', fontFamily: 'Lora, serif', fontSize: 13, color: 'var(--color-accent)' }}>
          <RotateCw size={14} /> {t('Text konnte nicht geladen werden. Erneut versuchen')}
        </button>
      )}
      {!loading && !error && html && (
        <div style={{ fontFamily: 'Lora, serif', fontSize: 16, lineHeight: 1.75, color: 'var(--color-text)' }} dangerouslySetInnerHTML={{ __html: html }} />
      )}
    </div>
  )
}
