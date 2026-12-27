import { Plus } from 'lucide-react'
import StreakFlame from './StreakFlame'
import ChainCard from './ChainCard'
import { useT } from '../../../i18n'

function CommunityImage({ c, size = 44 }) {
  const style = { width: size, height: size, borderRadius: 13, flexShrink: 0, objectFit: 'cover', display: 'flex', alignItems: 'center', justifyContent: 'center' }
  if (c.avatar_url) return <img src={c.avatar_url} alt="" loading="lazy" style={style} />
  return <span style={{ ...style, backgroundColor: 'var(--color-accent-light)', color: 'var(--color-accent-dark)', fontWeight: 800, fontSize: 17 }}>{Array.from(c.name || '?')[0]}</span>
}

// Gemeinsame Serien: Tage in Folge, an denen in der Community jemand gebetet hat,
// plus laufende Gebetsketten.
export default function SharedStreaksCard({ communities, chains, onOpenCommunity, onChainChange, onStartChain }) {
  const { t } = useT()
  return (
    <section className="me-card">
      <div className="me-head">
        <h3 className="me-title">{t('Eure Serien')}</h3>
        {communities.length > 0 && <button className="me-link" onClick={onStartChain}><Plus size={16} /> {t('Gebetskette')}</button>}
      </div>

      {chains.map(ch => <ChainCard key={ch.id} chain={ch} showCommunity onChange={onChainChange} onOpenCommunity={c => onOpenCommunity(c, ch.id)} />)}

      {communities.length === 0
        ? <p className="me-sub">{t('In einer Community haltet ihr eine gemeinsame Gebetsserie. Tritt einer bei oder gründe eine.')}</p>
        : communities.map(c => (
          <button key={c.id} className="me-com" onClick={() => onOpenCommunity(c)}>
            <CommunityImage c={c} />
            <span style={{ flex: 1, minWidth: 0 }}>
              <span className="me-row-title">{c.name}</span>
              <span className="me-row-meta" style={{ marginBottom: 6 }}>{t('heute {n} von {m} dabei', { n: c.today, m: c.members })}</span>
              <span className="me-bar" style={{ display: 'block' }}><span style={{ width: `${c.members ? Math.round((c.today / c.members) * 100) : 0}%` }} /></span>
            </span>
            <span style={{ display: 'flex', alignItems: 'center', gap: 3, flexShrink: 0, fontSize: 18, fontWeight: 800, fontVariantNumeric: 'tabular-nums' }}>
              <StreakFlame size={24} lit={c.today > 0} animate={false} /> {c.streak}
            </span>
          </button>
        ))}
    </section>
  )
}
