import { useState } from 'react'
import { ChevronDown } from 'lucide-react'
import BodyPortal from '../common/BodyPortal'
import VersionPicker from './VersionPicker'
import { useFavoriteBibleVersions, useVersionMeta } from '../../hooks/useBible'
import { setVerseBibleId } from '../../lib/versePref'
import { useT } from '../../i18n'

// Kleines Übersetzungs-Kürzel neben einem eingeblendeten Vers („LUT ▾“).
// Antippen öffnet die Übersetzungswahl; die Wahl gilt danach für alle Vers-Einblendungen.
export default function TranslationSwitch({ bibleId, onChange }) {
  const { t } = useT()
  const [open, setOpen] = useState(false)
  const meta = useVersionMeta(bibleId ? [String(bibleId)] : [])(bibleId)
  const abbr = meta?.localized_abbreviation || meta?.abbreviation || '…'

  return (
    <>
      <button
        onClick={e => { e.stopPropagation(); setOpen(true) }}
        aria-label={t('Übersetzung wählen')}
        style={{ display: 'inline-flex', alignItems: 'center', gap: 2, padding: '2px 6px', borderRadius: 6, border: '1px solid var(--color-border, var(--color-bg-secondary))', background: 'none', cursor: 'pointer', fontSize: 11, fontWeight: 600, letterSpacing: '0.3px', color: 'var(--color-text-muted)', lineHeight: 1.4 }}
      >
        {abbr}<ChevronDown size={11} />
      </button>
      {open && (
        <BodyPortal>
          <div style={{ position: 'fixed', inset: 0, zIndex: 110 }} onClick={e => e.stopPropagation()}>
            <Picker
              bibleId={bibleId}
              onSelect={id => { setVerseBibleId(id); onChange?.(String(id)); setOpen(false) }}
              onClose={() => setOpen(false)}
            />
          </div>
        </BodyPortal>
      )}
    </>
  )
}

// Favoriten erst laden, wenn die Auswahl wirklich offen ist
function Picker({ bibleId, onSelect, onClose }) {
  const { favorites, toggleFavorite } = useFavoriteBibleVersions()
  return <VersionPicker currentId={bibleId} favorites={favorites} onToggleFavorite={toggleFavorite} onSelect={onSelect} onClose={onClose} />
}
