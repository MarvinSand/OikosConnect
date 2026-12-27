import { Plus } from 'lucide-react'
import StreakFlame from './StreakFlame'
import ChainLinks from './ChainLinks'
import { useT } from '../../../i18n'

function CommunityImage({ c, size = 44 }) {
  const style = { width: size, height: size, borderRadius: 13, flexShrink: 0, objectFit: 'cover', display: 'flex', alignItems: 'center', justifyContent: 'center' }
  if (c.avatar_url) return <img src={c.avatar_url} alt="" loading="lazy" style={style} />
  return <span style={{ ...style, backgroundColor: 'var(--color-accent-light)', color: 'var(--color-accent-dark)', fontWeight: 800, fontSize: 17 }}>{Array.from(c.name || '?')[0]}</span>
}

// Gemeinsame Serien: Tage in Folge, an denen in der Community jemand gebetet hat,
// plus laufende Gebetsketten.
export default function SharedStreaksCard({ communities, chains, onOpenCommunity, onPrayChain, onStartChain }) {
  const { t } = useT()
  return (
    <section className="me-card">
      <div className="me-head">
        <h3 className="me-title">{t('Eure Serien')}</h3>
        {communities.length > 0 && <button className="me-link" onClick={onStartChain}><Plus size={16} /> {t('Gebetskette')}</button>}
      </div>

      {chains.map(ch => (
        <div key={ch.id} className="me-chain">
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 10 }}>
            <button className="me-row-main" onClick={() => onOpenCommunity(ch.community, 'prayers')}>
              <span className="me-row-title">{ch.emoji} {ch.title}</span>
              <span className="me-row-meta">{ch.community.name} · {ch.today_people === 1 ? t('heute 1 dabei') : t('heute {n} dabei', { n: ch.today_people })}</span>
            </button>
            <span className="me-sub" style={{ flexShrink: 0, fontWeight: 700, color: 'var(--color-text)' }}>{t('Tag {n} von {m}', { n: ch.run, m: ch.goal_days })}</span>
          </div>
          <div style={{ margin: '12px 0 14px' }}><ChainLinks total={ch.goal_days} done={ch.run} todayOpen={!ch.today_people} /></div>
          <button
            className="me-btn" disabled={ch.mine_today} onClick={() => onPrayChain(ch)}
            style={{ width: '100%', minHeight: 44, ...(ch.mine_today ? { backgroundColor: 'var(--color-fill)', color: 'var(--color-text-secondary)', cursor: 'default' } : null) }}
          >{ch.mine_today ? t('Heute dabei ✓') : t('Heute mitbeten')}</button>
        </div>
      ))}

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
