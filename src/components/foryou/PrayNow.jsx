import { Bookmark, ChevronRight, ListChecks, Play, Radio } from 'lucide-react'
import { useT } from '../../i18n'

// Eine Karte über dem Feed: gleich losbeten, darunter die drei Wege zu Live, Listen und Gemerktem.
// count = offene Gebete, die gerade im Feed stehen. Ausblendbar in „Dein Feed“.
export default function PrayNow({ count, live = 0, onOpen }) {
  const { t } = useT()
  return (
    <section className="fy-pray">
      <button className="fy-pray-main" onClick={() => onOpen('mode')}>
        <span className="fy-pray-icon"><Play size={18} fill="currentColor" aria-hidden /></span>
        <span className="fy-row-text">
          <b>{t('Jetzt beten')}</b>
          <small>{count === 1 ? t('1 offenes Gebet') : count > 1 ? t('{n} offene Gebete', { n: count }) : t('Gebetsmodus starten')}</small>
        </span>
        <ChevronRight size={19} aria-hidden />
      </button>
      <div className="fy-pray-links">
        <button onClick={() => onOpen('live')}>
          <Radio size={16} aria-hidden />{t('Live')}{live > 0 && <b className="fy-live">{live}</b>}
        </button>
        <button onClick={() => onOpen('lists')}><ListChecks size={16} aria-hidden />{t('Listen')}</button>
        <button onClick={() => onOpen('saved')}><Bookmark size={16} aria-hidden />{t('Gemerkt')}</button>
      </div>
    </section>
  )
}
