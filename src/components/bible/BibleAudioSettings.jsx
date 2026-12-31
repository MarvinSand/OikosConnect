import { useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronDown, Gauge, ListVideo, Moon } from 'lucide-react'
import { AUDIO_RATES } from '../../lib/bibleAudio'
import { useT, getLocale } from '../../i18n'
import SheetHandle from '../common/SheetHandle'

const SLEEP_MINUTES = [15, 30, 60]

// Umschalter über die ganze Breite: alle Werte nebeneinander, der gewählte liegt als Feld obenauf.
function Segments({ label, options }) {
  return (
    <div className="bas-seg" role="group" aria-label={label}>
      {options.map(o => (
        <button key={o.key} type="button" aria-pressed={o.on} aria-label={o.name} onClick={o.pick}>{o.text}</button>
      ))}
    </div>
  )
}

function Head({ icon: Icon, title, value, on }) {
  return (
    <div className="bas-head">
      <Icon size={20} aria-hidden="true" />
      <span>{title}</span>
      <b data-on={on || undefined}>{value}</b>
    </div>
  )
}

// Fenster „Hör-Einstellungen“: Tempo, Einschlaf-Timer, automatisch weiter, Stimme und die
// Rechte-Angabe der Aufnahme (muss laut YouVersion beim Abspielen einsehbar sein).
export default function BibleAudioSettings({ track, rate, onRate, autoNext, onAutoNext, sleep, onSleep, onVoice, onClose }) {
  const { t } = useT()
  const [showRights, setShowRights] = useState(false)
  const { recording, recordings } = track
  const num = n => n.toLocaleString(getLocale())
  const left = sleep?.until ? Math.max(1, Math.ceil((sleep.until - Date.now()) / 60_000)) : 0
  const sleepValue = !sleep ? t('Aus') : left ? t('noch {n} Min.', { n: left }) : t('Kapitelende')

  return createPortal(
    <div className="fixed inset-0 flex items-end justify-center" style={{ zIndex: 70, backgroundColor: 'rgba(0,0,0,0.4)' }} onClick={onClose}>
      <div role="dialog" aria-label={t('Hör-Einstellungen')} className="bas w-full max-w-md" onClick={e => e.stopPropagation()}>
        <SheetHandle onClose={onClose} />
        <h2>{t('Hör-Einstellungen')}</h2>

        <div className="bas-card">
          <section>
            <Head icon={Gauge} title={t('Tempo')} value={`${num(rate)}×`} on={rate !== 1} />
            <Segments label={t('Tempo')} options={AUDIO_RATES.map(r => ({ key: r, on: r === rate, text: num(r), name: `${num(r)}×`, pick: () => onRate(r) }))} />
          </section>

          <section>
            <Head icon={Moon} title={t('Einschlaf-Timer')} value={sleepValue} on={!!sleep} />
            <Segments label={t('Einschlaf-Timer')} options={[
              { key: 'off', on: !sleep, text: t('Aus'), pick: () => onSleep(null) },
              ...SLEEP_MINUTES.map(m => ({ key: m, on: sleep?.min === m, text: <>{m}<em> {t('Min')}</em></>, name: t('{n} Min.', { n: m }), pick: () => onSleep({ min: m, until: Date.now() + m * 60_000 }) })),
              { key: 'chapter', on: sleep === 'chapter', text: t('Kapitel'), name: t('Kapitelende'), pick: () => onSleep('chapter') },
            ]} />
          </section>

          <button type="button" role="switch" aria-checked={autoNext} className="bas-head" onClick={() => onAutoNext(!autoNext)}>
            <ListVideo size={20} aria-hidden="true" />
            <span>{t('Nächstes Kapitel automatisch')}</span>
            <i aria-hidden="true" />
          </button>
        </div>

        {recordings.length > 1 && <>
          <h3>{t('Aufnahme')}</h3>
          <div className="bas-card" role="radiogroup" aria-label={t('Aufnahme')}>
            {recordings.map(rec => {
              const on = rec.stable_id === recording.stable_id
              return (
                <button key={rec.stable_id} type="button" role="radio" aria-checked={on} className="bas-voice" onClick={() => { if (!on) onVoice(rec) }}>
                  <span>{rec.title}{rec.dramatized && <small>{t('Hörspiel mit mehreren Stimmen')}</small>}</span>
                  {on && <Check size={20} aria-hidden="true" />}
                </button>
              )
            })}
          </div>
        </>}

        <button type="button" className="bas-rights" aria-expanded={showRights} onClick={() => setShowRights(v => !v)}>
          {t('Rechte der Aufnahme')} <ChevronDown size={14} aria-hidden="true" />
        </button>
        {showRights && (
          <p className="bas-rights-text" ref={el => el?.scrollIntoView({ block: 'nearest' })}>
            {[recording.title, recording.copyright?.trim(), t('Bereitgestellt von YouVersion')].filter(Boolean).join('\n')}
          </p>
        )}
      </div>
    </div>,
    document.body
  )
}
