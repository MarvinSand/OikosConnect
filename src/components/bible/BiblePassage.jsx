import { usePassageText, DEFAULT_BIBLE_ID } from '../../hooks/useBible'
import { useT } from '../../i18n'

// Eingebettete Bibelstelle für Bibelstudien im Jüngerschaftsbereich, z. B.:
//   <BiblePassage book="JHN" chapter={3} verseStart={16} verseEnd={16} referenceLabel="Joh 3,16" />
// Der Text kommt als HTML von YouVersion (GET /v1/bibles/{id}/passages/{ref})
// - dangerouslySetInnerHTML ist hier unbedenklich, da der Inhalt aus unserer
// eigenen Edge Function (Server-zu-Server-Proxy zu api.youversion.com) kommt,
// nicht aus Nutzereingaben.
export default function BiblePassage({ book, chapter, verseStart, verseEnd, referenceLabel, bibleId = DEFAULT_BIBLE_ID }) {
  const { t } = useT()
  const { html, loading, error } = usePassageText(bibleId, book, chapter, verseStart, verseEnd)

  return (
    <div
      className="rounded-2xl p-4"
      style={{ backgroundColor: 'var(--color-bg-secondary)', border: '1px solid var(--color-border)' }}
    >
      <p className="text-xs font-semibold mb-2" style={{ color: 'var(--color-accent-dark)' }}>
        📖 {referenceLabel}
      </p>

      {loading && (
        <p style={{ color: 'var(--color-text-tertiary)', fontSize: 13 }}>{t('Lädt Bibeltext…')}</p>
      )}

      {error && (
        <p style={{ color: 'var(--color-text-tertiary)', fontSize: 13, fontStyle: 'italic' }}>
          {t('Bibeltext gerade nicht verfügbar – {ref} kann in der YouVersion-App nachgeschlagen werden.', { ref: referenceLabel })}
        </p>
      )}

      {!loading && !error && html && (
        <div
          className="bible-passage-content"
          style={{ fontFamily: 'var(--font-ui)', fontSize: 15, lineHeight: 1.7, color: 'var(--color-text)' }}
          dangerouslySetInnerHTML={{ __html: html }}
        />
      )}

      {!loading && !error && !html && (
        <p style={{ color: 'var(--color-text-tertiary)', fontSize: 13 }}>{t('Kein Text gefunden.')}</p>
      )}
    </div>
  )
}
