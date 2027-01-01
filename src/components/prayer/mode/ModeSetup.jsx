import { useState } from 'react'
import { SlidersHorizontal, X } from 'lucide-react'
import { useT } from '../../../i18n'
import { haptic } from '../../../lib/haptics'
import BodyPortal from '../../common/BodyPortal'
import WorshipButton from '../../common/WorshipButton'
import LiveInvite from './LiveInvite'
import { OptionsSheet } from './ModeSheets'
import { amountLabel, summaryLabel } from './modeOptions'
import './mode.css'

// Vor dem Beten: Überschrift, Einstieg ins Live-Gebet, Inhalt (Quellen oder Vorschau) und
// unten die Einstellungen samt Start. options: { seconds, minutes, sort, auto, topics? }
export default function ModeSetup({ title, lead, options, onChange, sorts, count, loading = false, empty = null, onStart, onClose, children }) {
  const { t } = useT()
  const [adjust, setAdjust] = useState(false)
  const many = count !== 1
  return (
    <BodyPortal>
      <div className="pm" data-theme="dark" role="dialog" aria-modal="true" aria-label={t('Gebetsmodus')}>
        <header className="pm-top">
          <button type="button" className="pm-round" onClick={onClose} aria-label={t('Schließen')}><X size={21} /></button>
          <span style={{ flex: 1 }} />
          <WorshipButton className="pm-round" />
        </header>
        <div className="pm-scroll hide-scrollbar">
          <div className="pm-col pm-pad">
            <h1 className="pm-h1">{title}</h1>
            {lead && <p className="pm-lead">{lead}</p>}
            <LiveInvite onClose={onClose} />
            {children}
          </div>
        </div>
        <footer className="pm-foot">
          <button type="button" className="pm-set" onClick={() => setAdjust(true)}>
            <SlidersHorizontal size={18} style={{ flexShrink: 0 }} />
            <span>{summaryLabel(options, { many })}</span>
            <b className="pm-change">{t('Anpassen')}</b>
          </button>
          <button type="button" className="pm-gold" disabled={!count} onClick={() => { haptic('medium'); onStart() }}>
            {t('Jetzt beten')}
            <small>{loading ? t('Anliegen werden geladen') : count ? amountLabel(count, options.seconds) : empty || t('Wähle aus, wofür du beten möchtest')}</small>
          </button>
        </footer>
        {adjust && <OptionsSheet options={options} onChange={onChange} sorts={many ? sorts : null} onClose={() => setAdjust(false)} />}
      </div>
    </BodyPortal>
  )
}
