import { useState } from 'react'
import { AudioLines, Check, ChevronDown, ChevronRight, Clock, FastForward, Rewind, X } from 'lucide-react'
import { AUDIO_RATES } from '../../lib/bibleAudio'
import { haptic } from '../../lib/haptics'
import { useT, getLocale } from '../../i18n'

const SLEEP_MINUTES = [15, 30, 60]

// Umschalter über die ganze Breite: alle Werte nebeneinander, der gewählte liegt als Feld obenauf.
function Segments({ label, options }) {
  return (
    <div className="bap-seg" role="group" aria-label={label}>
      {options.map(o => (
        <button key={o.key} type="button" aria-pressed={o.on} aria-label={o.name} onClick={o.pick}>{o.text}</button>
      ))}
    </div>
  )
}

// Der große Player: Titel, Rechte-Zeile (muss laut YouVersion beim Abspielen einsehbar sein), Stimme,
// Steuerung, Zeitleiste (children) und unten Tempo, Verkleinern, Einschlaf-Timer. Auswahlen klappen
// in der Karte selbst auf, immer nur eine, und schließen sich nach dem Antippen.
export default function BibleAudioPanel({ title, playButton, grip, voices, ready, back, forward, rate, onRate, sleep, onSleep, autoNext, onAutoNext, onVoice, onShrink, onClose, children }) {
  const { t } = useT()
  const [open, setOpen] = useState(null) // null | 'rights' | 'voice' | 'rate' | 'sleep'
  const { recording, recordings = [] } = voices || {}
  const copyright = recording?.copyright?.trim()
  // Der Name der Aufnahme steht oft schon am Anfang der Rechte-Angabe
  const rights = recording ? [copyright?.startsWith(recording.title) ? null : recording.title, copyright, t('Bereitgestellt von YouVersion')].filter(Boolean) : []
  const num = n => n.toLocaleString(getLocale())
  const left = sleep?.until ? Math.max(1, Math.ceil((sleep.until - Date.now()) / 60_000)) : 0
  const flip = key => { haptic('light'); setOpen(o => (o === key ? null : key)) }
  const pick = fn => () => { fn(); setOpen(null) }

  return <>
    <div className="bap-head" {...grip}>
      <i className="bap-handle" aria-hidden="true" />
      {title}
    </div>
    <button type="button" className="bap-close" onClick={onClose} aria-label={t('Vorlesen beenden')}><X size={18} /></button>

    <button type="button" className="bap-rights" aria-expanded={open === 'rights'} aria-label={t('Rechte der Aufnahme')} disabled={!recording} onClick={() => flip('rights')}>
      <span className="bible-audio-sub">{recording ? rights.slice(0, 2).join(' · ').replace(/\s*\n\s*/g, ' ') : t('Lädt…')}</span>
      {recording && <ChevronRight size={14} aria-hidden="true" />}
    </button>
    {open === 'rights' && <p className="bap-rights-text">{rights.join('\n')}</p>}

    {recordings.length > 1 && (
      <button type="button" className="bap-pill" aria-expanded={open === 'voice'} onClick={() => flip('voice')}>
        <AudioLines size={16} aria-hidden="true" /> {t('Stimme wechseln')}
      </button>
    )}
    {open === 'voice' && (
      <div className="bap-voices" role="radiogroup" aria-label={t('Aufnahme')}>
        {recordings.map(rec => {
          const on = rec.stable_id === recording.stable_id
          return (
            <button key={rec.stable_id} type="button" role="radio" aria-checked={on} onClick={pick(() => { if (!on) onVoice(rec) })}>
              <span>{rec.title}{rec.dramatized && <small>{t('Hörspiel mit mehreren Stimmen')}</small>}</span>
              {on && <Check size={18} aria-hidden="true" />}
            </button>
          )
        })}
      </div>
    )}

    <div className="bap-transport">
      <button type="button" onClick={back.run} disabled={!ready} aria-label={back.name}><Rewind size={38} fill="currentColor" strokeWidth={1} /></button>
      {playButton}
      <button type="button" onClick={forward.run} disabled={!ready} aria-label={forward.name}><FastForward size={38} fill="currentColor" strokeWidth={1} /></button>
    </div>

    <div className="bap-time">{children}</div>

    {open === 'rate' && (
      <Segments label={t('Tempo')} options={AUDIO_RATES.map(r => ({ key: r, on: r === rate, text: num(r), name: `${num(r)}×`, pick: pick(() => onRate(r)) }))} />
    )}
    {open === 'sleep' && <>
      <Segments label={t('Einschlaf-Timer')} options={[
        { key: 'off', on: !sleep, text: t('Aus'), pick: pick(() => onSleep(null)) },
        ...SLEEP_MINUTES.map(m => ({ key: m, on: sleep?.min === m, text: <>{m}<em> {t('Min')}</em></>, name: t('{n} Min.', { n: m }), pick: pick(() => onSleep({ min: m, until: Date.now() + m * 60_000 })) })),
        { key: 'chapter', on: sleep === 'chapter', text: t('Kapitel'), name: t('Kapitelende'), pick: pick(() => onSleep('chapter')) },
      ]} />
      <button type="button" role="switch" aria-checked={autoNext} className="bap-switch" onClick={() => onAutoNext(!autoNext)}>
        <span>{t('Nächstes Kapitel automatisch')}</span><i aria-hidden="true" />
      </button>
    </>}

    <div className="bap-foot">
      <button type="button" aria-label={`${t('Tempo')} ${num(rate)}×`} aria-expanded={open === 'rate'} data-on={rate !== 1 || undefined} onClick={() => flip('rate')}>{num(rate)}×</button>
      <button type="button" onClick={onShrink}><ChevronDown size={20} aria-hidden="true" /> {t('Verkleinern')}</button>
      <button type="button" aria-label={t('Einschlaf-Timer')} aria-expanded={open === 'sleep'} data-on={!!sleep || undefined} onClick={() => flip('sleep')}>
        {left > 0 && <small>{left} {t('Min')}</small>}<Clock size={23} aria-hidden="true" />
      </button>
    </div>
  </>
}
