import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import en from './en'

// Einfaches, abhängigkeitsfreies i18n (Deutsch = Quellsprache).
//
// Der deutsche Text ist selbst der Schlüssel: `t('Mein OIKOS')`. Für Englisch
// wird er in `en.js` nachgeschlagen; fehlt ein Eintrag, bleibt der deutsche Text
// stehen (nie ein leerer oder kaputter Schlüssel). So lässt sich Seite für Seite
// übersetzen, ohne etwas zu brechen. Platzhalter: `t('{n} Personen', { n: 3 })`.
//
// Neue UI-Texte immer mit t() schreiben und die englische Übersetzung in
// `en.js` ergänzen.

// Sprachen, die sich als App-Sprache wählen lassen (Name in der Sprache selbst).
// Dazu passt je Sprache eine Datei `public/i18n/<code>.json` (maschinell erzeugt mit
// `scripts/build-ui-translations.mjs`); fehlt sie oder ein Eintrag, greift Englisch.
// Auch Ziel des „Übersetzen“-Knopfs unter Nutzertexten (Edge Function translate-text).
export const LANGUAGES = [
  { code: 'de', label: 'Deutsch', locale: 'de-DE' },
  { code: 'en', label: 'English', locale: 'en-US' },
  { code: 'es', label: 'Español', locale: 'es-ES' },
  { code: 'fr', label: 'Français', locale: 'fr-FR' },
  { code: 'it', label: 'Italiano', locale: 'it-IT' },
  { code: 'pt', label: 'Português', locale: 'pt-BR' },
  { code: 'nl', label: 'Nederlands', locale: 'nl-NL' },
  { code: 'pl', label: 'Polski', locale: 'pl-PL' },
  { code: 'ru', label: 'Русский', locale: 'ru-RU' },
  { code: 'uk', label: 'Українська', locale: 'uk-UA' },
  { code: 'ro', label: 'Română', locale: 'ro-RO' },
  { code: 'cs', label: 'Čeština', locale: 'cs-CZ' },
  { code: 'hu', label: 'Magyar', locale: 'hu-HU' },
  { code: 'sv', label: 'Svenska', locale: 'sv-SE' },
  { code: 'da', label: 'Dansk', locale: 'da-DK' },
  { code: 'no', label: 'Norsk', locale: 'nb-NO' },
  { code: 'fi', label: 'Suomi', locale: 'fi-FI' },
  { code: 'el', label: 'Ελληνικά', locale: 'el-GR' },
  { code: 'tr', label: 'Türkçe', locale: 'tr-TR' },
  { code: 'ar', label: 'العربية', locale: 'ar', rtl: true },
  { code: 'he', label: 'עברית', locale: 'he-IL', rtl: true },
  { code: 'fa', label: 'فارسی', locale: 'fa-IR', rtl: true },
  { code: 'hi', label: 'हिन्दी', locale: 'hi-IN' },
  { code: 'id', label: 'Bahasa Indonesia', locale: 'id-ID' },
  { code: 'ko', label: '한국어', locale: 'ko-KR' },
  { code: 'ja', label: '日本語', locale: 'ja-JP' },
  { code: 'zh', label: '中文(简体)', locale: 'zh-CN' },
  { code: 'sw', label: 'Kiswahili', locale: 'sw-KE' },
  { code: 'tl', label: 'Filipino', locale: 'fil-PH' },
]
const CODES = new Set(LANGUAGES.map(l => l.code))
const langInfo = code => LANGUAGES.find(l => l.code === code)

const STORAGE_KEY = 'oikos_lang'
const DICTS = { en }
const loading = {}
let loadedCount = 0
const dictVersion = () => loadedCount

function detectLang() {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    if (stored && CODES.has(stored)) return stored
  } catch { /* ignore */ }
  // Ohne eigene Wahl: immer Deutsch (Standardsprache der App). Englisch gibt es
  // nur, wenn der Nutzer es in den Einstellungen ausdrücklich wählt.
  return 'de'
}

// Aktuelle Sprache auch außerhalb von React (z. B. bibleBooks.js, Intl-Helfer).
let currentLang = detectLang()
export const getLang = () => currentLang
// BCP-47-Locale für Datum/Zahlen (toLocaleDateString & Co.)
export const getLocale = (lang = currentLang) => langInfo(lang)?.locale || 'de-DE'

// Wörterbuch einer Sprache nachladen (eigener Request, nicht im Haupt-Bundle).
const listeners = new Set()
export function loadLanguage(code) {
  if (code === 'de' || DICTS[code] || loading[code]) return loading[code] || Promise.resolve()
  loading[code] = fetch(`/i18n/${code}.json`)
    .then(r => (r.ok ? r.json() : {}))
    .catch(() => ({}))
    .then(d => { DICTS[code] = d; loadedCount++; listeners.forEach(fn => fn()) })
  return loading[code]
}
loadLanguage(currentLang)

export function translate(text, lang = currentLang, vars) {
  let out = lang === 'de' ? text : (DICTS[lang]?.[text] ?? DICTS.en?.[text] ?? text)
  if (vars) out = out.replace(/\{(\w+)\}/g, (m, k) => (vars[k] ?? m))
  return out
}

// Für Nicht-React-Code
export const tr = (text, vars) => translate(text, currentLang, vars)

const LanguageContext = createContext({ lang: 'de', setLang: () => {}, t: (s, v) => translate(s, 'de', v) })

export function LanguageProvider({ children }) {
  const [lang, setLangState] = useState(currentLang)

  useEffect(() => {
    currentLang = lang
    document.documentElement.lang = lang
    document.documentElement.dir = langInfo(lang)?.rtl ? 'rtl' : 'ltr'
  }, [lang])

  // Wörterbuch kam später an → neu rendern
  const [, bump] = useState(0)
  useEffect(() => {
    const fn = () => bump(n => n + 1)
    listeners.add(fn)
    return () => listeners.delete(fn)
  }, [])

  const setLang = useCallback((next) => {
    if (!CODES.has(next)) return
    loadLanguage(next)
    currentLang = next
    setLangState(next)
    try { localStorage.setItem(STORAGE_KEY, next) } catch { /* ignore */ }
  }, [])

  const value = useMemo(() => ({
    lang,
    setLang,
    t: (text, vars) => translate(text, lang, vars),
  }), [lang, setLang, dictVersion()])

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>
}

export function useT() {
  return useContext(LanguageContext)
}
