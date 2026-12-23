import { Languages } from 'lucide-react'
import { LANGUAGES, useT } from '../../i18n'

// Sprachwahl (Einstellungen). Die Wahl gilt sofort für die
// ganze App und wird auf dem Gerät gespeichert (localStorage, siehe i18n).
export default function LanguageSwitcher() {
  const { t, lang, setLang } = useT()
  return (
    <div
      style={{
        display: 'flex', alignItems: 'center', gap: 14,
        padding: '14px 16px', borderRadius: 14,
        border: '1px solid var(--color-border)', backgroundColor: 'var(--color-bg)',
        marginBottom: 10,
      }}
    >
      <div style={{
        width: 38, height: 38, borderRadius: 10, flexShrink: 0,
        backgroundColor: 'var(--color-bg-secondary)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        color: 'var(--color-accent-dark)',
      }}>
        <Languages size={19} />
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <p style={{ margin: 0, fontSize: 14, fontWeight: 600, color: 'var(--color-text)' }}>{t('Sprache der App')}</p>
        <p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--color-text-secondary)', lineHeight: 1.4 }}>{t('Auch für den Übersetzen-Knopf unter Beiträgen')}</p>
      </div>
      <select
        value={lang}
        onChange={e => setLang(e.target.value)}
        aria-label={t('Sprache')}
        style={{
          flexShrink: 0, maxWidth: 150, padding: '8px 10px', borderRadius: 10, fontSize: 13, fontWeight: 600,
          border: '1px solid var(--color-border)', backgroundColor: 'var(--color-bg-secondary)', color: 'var(--color-text)',
        }}
      >
        {LANGUAGES.map(l => <option key={l.code} value={l.code}>{l.label}</option>)}
      </select>
    </div>
  )
}
