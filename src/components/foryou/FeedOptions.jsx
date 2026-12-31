import { Check, PartyPopper, Users, UserCheck } from 'lucide-react'
import BodyPortal from '../common/BodyPortal'
import SheetHandle from '../common/SheetHandle'
import { FEED_KINDS, PRAYER_GROUPS, PRAYER_KIND } from '../../lib/feedKinds'
import { QUICK_TILES } from './QuickTiles'
import { haptic } from '../../lib/haptics'
import { useT } from '../../i18n'

// ════════════════════════════════════════════════════════════════════════
// „Dein Feed“: selbst bestimmen, was unter „Für dich“ erscheint
// ════════════════════════════════════════════════════════════════════════
// Wirkt sofort. feedView = Rückgabe von useFeedView(). Auf dem PC steht das
// Feld neben dem Feed, auf dem Handy im Fenster (FeedOptionsSheet).
export default function FeedOptions({ feedView }) {
  const { t } = useT()
  const { view, update, toggle, reset, changed } = feedView
  const prayersOn = !view.off.includes(PRAYER_KIND)
  const postsOn = FEED_KINDS.some(k => k.key !== PRAYER_KIND && !view.off.includes(k.key))

  function flip(list, key) { haptic('light'); toggle(list, key) }
  function flipKind(key) {
    // Eine Art muss bleiben, sonst wäre der Feed leer
    if (!view.off.includes(key) && view.off.length === FEED_KINDS.length - 1) return haptic('warning')
    flip('off', key)
  }

  return (
    <div className="fy-options">
      <p className="fy-label">{t('Das möchte ich sehen')}</p>
      <div className="fy-kinds">
        {FEED_KINDS.map(k => {
          const on = !view.off.includes(k.key)
          return (
            <button key={k.key} className="kind fy-kind" aria-pressed={on} style={{ '--k': k.color }} onClick={() => flipKind(k.key)}>
              <span className="fy-kind-icon"><k.icon size={19} strokeWidth={2.2} aria-hidden /></span>
              <span className="fy-kind-label">{k.label}</span>
              <span className="fy-check" aria-hidden>{on && <Check size={12} strokeWidth={3.6} />}</span>
            </button>
          )
        })}
      </div>

      {prayersOn && (
        <>
          <p className="fy-label">{t('Gebete von')}</p>
          <div className="fy-wrap">
            {PRAYER_GROUPS.map(g => (
              <button key={g.key} className="kind fy-chip" aria-pressed={!view.prayersOff.includes(g.key)} style={{ '--k': g.color }} onClick={() => flip('prayersOff', g.key)}>
                <g.icon size={15} strokeWidth={2.3} aria-hidden />{g.label}
              </button>
            ))}
            <button className="kind fy-chip" aria-pressed={view.answered} style={{ '--k': '#30B158' }} onClick={() => { haptic('light'); update({ answered: !view.answered }) }}>
              <PartyPopper size={15} strokeWidth={2.3} aria-hidden />{t('Auch erhörte')}
            </button>
          </div>
        </>
      )}

      {postsOn && (
        <>
          <p className="fy-label">{t('Beiträge von')}</p>
          <div className="fy-seg is-wide">
            {[['all', Users, t('Allen')], ['siblings', UserCheck, t('Geschwistern')]].map(([key, Icon, label]) => (
              <button key={key} aria-pressed={view.authors === key} onClick={() => { haptic('light'); update({ authors: key }) }}><Icon size={15} strokeWidth={2.2} aria-hidden />{label}</button>
            ))}
          </div>
        </>
      )}

      <p className="fy-label">{t('Schnellzugriff')}</p>
      <div className="fy-wrap">
        {QUICK_TILES.map(q => (
          <button key={q.key} className="kind fy-chip" aria-pressed={!view.quickOff.includes(q.key)} style={{ '--k': q.color }} onClick={() => flip('quickOff', q.key)}>
            <q.icon size={15} strokeWidth={2.3} aria-hidden />{q.label}
          </button>
        ))}
      </div>

      {changed && <button className="fy-text-btn fy-reset" onClick={() => { haptic('light'); reset() }}>{t('Alles wieder einblenden')}</button>}
    </div>
  )
}

export function FeedOptionsSheet({ feedView, onClose }) {
  const { t } = useT()
  return (
    <BodyPortal>
      <div className="fy-backdrop" onClick={onClose} />
      <div className="fy-sheet has-foot" role="dialog" aria-label={t('Dein Feed')}>
        <SheetHandle onClose={onClose} margin="0 auto 14px" />
        <div className="fy-sheet-head">
          <div>
            <h3>{t('Dein Feed')}</h3>
            <p>{t('Tippe an, was unter „Für dich“ erscheinen soll.')}</p>
          </div>
        </div>
        <FeedOptions feedView={feedView} />
        <div className="fy-foot"><button className="fy-primary" onClick={onClose}>{t('Fertig')}</button></div>
      </div>
    </BodyPortal>
  )
}
