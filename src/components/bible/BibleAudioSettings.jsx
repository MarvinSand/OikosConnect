import { createPortal } from 'react-dom'
import { Check } from 'lucide-react'
import { AUDIO_RATES } from '../../lib/bibleAudio'
import { useT, getLocale } from '../../i18n'
import SheetHandle from '../common/SheetHandle'

const SLEEP_MINUTES = [15, 30, 60]

// Fenster „Hör-Einstellungen“: Tempo, automatisch weiter, Einschlaf-Timer, Stimme und die
// Rechte-Angabe der Aufnahme (muss laut YouVersion beim Abspielen einsehbar sein).
export default function BibleAudioSettings({ track, rate, onRate, autoNext, onAutoNext, sleep, onSleep, onVoice, onClose }) {
  const { t } = useT()
  const { recording, recordings } = track
  const chip = (on, label, onClick, key) => (
    <button key={key} onClick={onClick} aria-pressed={on} className="bible-audio-chip" data-on={on || undefined}>{label}</button>
  )
  return createPortal(
    <div className="fixed inset-0 flex items-end justify-center" style={{ zIndex: 70, backgroundColor: 'rgba(0,0,0,0.4)' }} onClick={onClose}>
      <div role="dialog" aria-label={t('Hör-Einstellungen')} className="bible-audio-sheet w-full max-w-md" onClick={e => e.stopPropagation()}>
        <SheetHandle onClose={onClose} />
        <h2>{t('Hör-Einstellungen')}</h2>

        <h3>{t('Tempo')}</h3>
        <div className="bible-audio-chips">
          {AUDIO_RATES.map(r => chip(r === rate, `${r.toLocaleString(getLocale())}×`, () => onRate(r), r))}
        </div>

        <h3>{t('Einschlaf-Timer')}</h3>
        <div className="bible-audio-chips">
          {chip(!sleep, t('Aus'), () => onSleep(null), 'off')}
          {SLEEP_MINUTES.map(m => chip(sleep?.min === m, t('{n} Min.', { n: m }), () => onSleep({ min: m, until: Date.now() + m * 60_000 }), m))}
          {chip(sleep === 'chapter', t('Kapitelende'), () => onSleep('chapter'), 'chapter')}
        </div>

        <button role="switch" aria-checked={autoNext} className="bible-audio-switch" onClick={() => onAutoNext(!autoNext)}>
          <span>{t('Nächstes Kapitel automatisch')}</span>
          <i data-on={autoNext || undefined} aria-hidden="true" />
        </button>

        {recordings.length > 1 && <>
          <h3>{t('Aufnahme')}</h3>
          <div className="bible-audio-voices" role="radiogroup" aria-label={t('Aufnahme')}>
            {recordings.map(rec => {
              const on = rec.stable_id === recording.stable_id
              return (
                <button key={rec.stable_id} role="radio" aria-checked={on} onClick={() => { if (!on) onVoice(rec) }}>
                  <span>{rec.title}{rec.dramatized && <small>{t('Hörspiel mit mehreren Stimmen')}</small>}</span>
                  {on && <Check size={18} style={{ color: 'var(--color-accent-dark)', flexShrink: 0 }} />}
                </button>
              )
            })}
          </div>
        </>}

        <p className="bible-audio-rights">
          {[recording.title, recording.copyright?.trim(), t('Bereitgestellt von YouVersion')].filter(Boolean).join('\n')}
        </p>
      </div>
    </div>,
    document.body
  )
}
