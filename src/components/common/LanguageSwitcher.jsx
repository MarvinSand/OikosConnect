import { Languages } from 'lucide-react'
import { LANGUAGES, useT } from '../../i18n'

// Sprachwahl (Einstellungen). Die Wahl gilt sofort für die
// ganze App und wird auf dem Gerät gespeichert (localStorage, siehe i18n).
export default function LanguageSwitcher() {
  const { t, lang, setLang } = useT()
  return (
    <div className="set-row">
      <span className="set-icon"><Languages size={18} /></span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <p style={{ margin: 0, fontSize: 15, fontWeight: 500, color: 'var(--color-text)' }}>{t('Sprache der App')}</p>
        <p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--color-text-secondary)', lineHeight: 1.4 }}>{t('Auch für den Übersetzen-Knopf unter Beiträgen')}</p>
      </div>
      <select
        value={lang}
        onChange={e => setLang(e.target.value)}
        aria-label={t('Sprache')}
        style={{
          flexShrink: 0, maxWidth: 'min(130px, 34vw)', padding: '8px 10px', borderRadius: 999, fontSize: 13, fontWeight: 600,
          border: 'none', backgroundColor: 'var(--color-fill)', color: 'var(--color-text)',
        }}
      >
        {LANGUAGES.map(l => <option key={l.code} value={l.code}>{l.label}</option>)}
      </select>
    </div>
  )
}
