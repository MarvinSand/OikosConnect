import BodyPortal from '../common/BodyPortal'
import SheetHandle from '../common/SheetHandle'
import { useT } from '../../i18n'

// Fenster für „Dein Feed“ und die Filter (Handy, Tablet). done = Text des Knopfs unten,
// onReset = „Zurücksetzen“ oben rechts (nur, wenn es etwas zurückzusetzen gibt).
export default function FeedSheet({ title, done, onReset, onClose, children }) {
  const { t } = useT()
  return (
    <BodyPortal>
      <div className="fy-backdrop" onClick={onClose} />
      <div className="fy-sheet has-foot" role="dialog" aria-label={title}>
        <SheetHandle onClose={onClose} margin="0 auto 14px" />
        <div className="fy-sheet-head">
          <h3>{title}</h3>
          {onReset && <button className="fy-text-btn" onClick={onReset}>{t('Zurücksetzen')}</button>}
        </div>
        {children}
        <div className="fy-foot"><button className="fy-primary" onClick={onClose}>{done || t('Fertig')}</button></div>
      </div>
    </BodyPortal>
  )
}
