import { useEffect, useRef, useState } from 'react'
import { LANGUAGES, useT } from '../../i18n'
import { translateText } from '../../lib/translate'
import { detectLang, sameLang } from '../../lib/detectLang'

// Übersetzen-Knopf für Nutzertexte. Verwendung:
//   <Translatable text={post.body}>{shown => <p>{shown}</p>}</Translatable>
// `children` bekommt den anzuzeigenden Text (Original oder Übersetzung in der
// App-Sprache) und rendert ihn selbst; darunter steht „Übersetzen“ / „Original anzeigen“.
// Bleibt der Knopf an, übersetzt sich ein geänderter Text (z. B. „Mehr lesen“) automatisch.
export default function Translatable({ text, children, style, color }) {
  const { t, lang } = useT()
  const [on, setOn] = useState(false)
  const [state, setState] = useState('idle') // idle | loading | done | same | error
  const [result, setResult] = useState(null)
  const reqRef = useRef(0)

  useEffect(() => {
    if (!on || !text) return undefined
    const req = ++reqRef.current
    setState('loading')
    translateText(text, lang)
      .then(r => {
        if (req !== reqRef.current) return
        if (r.source && r.source.split('-')[0] === lang) { setState('same'); setOn(false); setResult(null) } else { setResult(r); setState('done') }
      })
      .catch(() => { if (req === reqRef.current) { setState('error'); setOn(false) } })
    return () => { reqRef.current++ }
  }, [on, text, lang])

  // Sprache der App gewechselt → zurück zum Original
  useEffect(() => { setOn(false); setResult(null); setState('idle') }, [lang])

  const showTranslated = on && state === 'done' && result
  const label = (code) => LANGUAGES.find(l => l.code === (code || '').split('-')[0])?.label || (code || '').toUpperCase()

  // Knopf nur bei Text in erkennbar anderer Sprache als der App-Sprache (lokale Erkennung).
  // Bereits übersetzte Ansicht bleibt immer bedienbar („Original anzeigen“).
  const detected = detectLang(text)
  const foreign = !!detected && !sameLang(detected, lang)
  let btn = null
  if (text && (foreign || on || showTranslated)) {
    const base = {
      border: 'none', background: 'none', padding: '3px 0 0', cursor: 'pointer', fontSize: 12, fontWeight: 500,
      color: color || 'var(--color-bubble-own-link, #0A84FF)', display: 'inline-flex', alignItems: 'center', gap: 4,
    }
    btn = (
      <div style={{ marginTop: 2, ...style }} onClick={e => e.stopPropagation()}>
        {state === 'loading' ? (
          <span style={{ ...base, cursor: 'default', opacity: 0.7 }}>{t('Übersetze…')}</span>
        ) : showTranslated ? (
          <button type="button" onClick={() => setOn(false)} style={base}>
            
            {result.source ? t('Übersetzt aus {lang}', { lang: label(result.source) }) : t('Übersetzt')} · {t('Original anzeigen')}
          </button>
        ) : (
          <button type="button" onClick={() => setOn(true)} style={base}>
            
            {state === 'error' ? t('Übersetzung gerade nicht verfügbar') : t('Übersetzen ({lang})', { lang: label(lang) })}
          </button>
        )}
      </div>
    )
  }

  return (
    <>
      {children(showTranslated ? result.text : text)}
      {btn}
    </>
  )
}
