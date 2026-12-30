import { useNavigate } from 'react-router-dom'
import { BookOpen, Check, Heart } from 'lucide-react'
import Sheet from '../../engage/Sheet'
import Scene from './Scene'
import Verse from './Verse'
import { getFeatures, refLabel } from '../../../lib/features'
import { buildBibleLink } from '../../../lib/bibleLink'
import { useT } from '../../../i18n'
import '../../engage/engage.css'
import './welcome.css'

// „Mehr lesen“: was die Funktion kann, welche Vision dahintersteht, warum sie biblisch ist
export default function FeatureSheet({ id, onClose }) {
  const { t } = useT()
  const navigate = useNavigate()
  const f = getFeatures().find(x => x.key === id)
  if (!f) return null
  const open = to => { onClose(); navigate(to) }
  return (
    <Sheet onClose={onClose} label={f.title} maxWidth={520}>
      <div className="wl-pic on fs-pic"><Scene id={id} /></div>
      <h2 className="fs-title">{f.title}</h2>
      <p className="fs-text">{f.text}</p>
      <ul className="fs-points">
        {f.points.map(p => <li key={p}><Check size={17} strokeWidth={2.8} />{p}</li>)}
      </ul>
      <h3 className="fs-h"><Heart size={17} />{t('Unsere Vision')}</h3>
      <p className="fs-p">{f.vision}</p>
      <h3 className="fs-h"><BookOpen size={17} />{t('Was die Bibel dazu sagt')}</h3>
      <p className="fs-p">{f.why}</p>
      <Verse verse={f.verse} onOpen={() => open(buildBibleLink(f.verse))} />
      <div className="fs-refs">
        <span>{t('Weiterlesen:')}</span>
        {f.more.map(r => <button key={refLabel(r)} type="button" onClick={() => open(buildBibleLink(r))}>{refLabel(r)}</button>)}
      </div>
      <button type="button" className="eg-btn wide press-scale" onClick={() => open(f.to)}>{f.cta}</button>
    </Sheet>
  )
}
