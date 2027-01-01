import { useRef } from 'react'
import { Search, X } from 'lucide-react'
import { useT } from '../../i18n'

/**
 * Suchfeld für Kopfzeilen von Listen: volle Pille, füllt den restlichen Platz
 * der Zeile (flex: 1). Rechts daneben sitzen die runden Icon-Knöpfe (`toolbarBtn`).
 * autoFocus: wenn das Feld erst auf einen Tipp erscheint.
 * onCard: im Bottom-Fenster/auf einer Karte (sonst Ton in Ton unsichtbar).
 */
export default function SearchField({ value, onChange, placeholder, onCard = false, autoFocus = false }) {
  const { t } = useT()
  const inputRef = useRef(null)
  return (
    <div className="search-pill" style={onCard ? { backgroundColor: 'var(--color-fill)' } : undefined}>
      <Search size={17} aria-hidden style={{ flexShrink: 0 }} />
      <input
        ref={inputRef}
        autoFocus={autoFocus}
        type="text"
        enterKeyHint="search"
        value={value}
        onChange={e => onChange(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }}
        placeholder={placeholder ?? t('Suchen…')}
        aria-label={placeholder ?? t('Suchen…')}
      />
      {value && (
        <button type="button" onClick={() => { onChange(''); inputRef.current?.focus() }} aria-label={t('Suche schließen')} className="search-pill-clear">
          <X size={12} strokeWidth={3} />
        </button>
      )}
    </div>
  )
}

// Runder Icon-Knopf neben dem Suchfeld (Filter, Gemerkt …).
export function toolbarBtn(active = false) {
  return {
    position: 'relative', width: 42, height: 42, borderRadius: '50%', flexShrink: 0, padding: 0, border: 'none',
    backgroundColor: active ? 'var(--color-accent-light)' : 'var(--color-bg-secondary)',
    color: active ? 'var(--color-accent-dark)' : 'var(--color-text-secondary)',
    cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
  }
}
