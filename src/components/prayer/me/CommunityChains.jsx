import { useState } from 'react'
import { Plus } from 'lucide-react'
import ChainCard from './ChainCard'
import ShareSheet from '../../common/ShareSheet'
import { useChains } from '../../../hooks/useChains'
import { openEngage } from '../../../lib/engage'
import { publicOrigin } from '../../../lib/platform'
import { useT } from '../../../i18n'
import '../../engage/engage.css'
import './me.css'

// Gebetsketten auf der Übersicht einer Community (nur für Mitglieder gerendert)
export default function CommunityChains({ community, focusId, style }) {
  const { t } = useT()
  const { chains, put, drop } = useChains(community.id)
  const [share, setShare] = useState(null)
  if (!chains) return null
  const start = () => openEngage('chainCreate', { communities: [{ id: community.id, name: community.name }], onCreated: put })
  const running = chains.filter(c => !c.completed_at).length

  if (chains.length === 0) {
    return (
      <button type="button" className="me-chain press-scale" onClick={start} style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%', boxSizing: 'border-box', cursor: 'pointer', textAlign: 'left', fontFamily: 'var(--font-ui)', color: 'var(--color-text)', ...style }}>
        <span className="chain-emoji" aria-hidden="true">🔗</span>
        <span style={{ flex: 1, minWidth: 0 }}>
          <b style={{ display: 'block', fontSize: 15, letterSpacing: '-.01em' }}>{t('Gebetskette starten')}</b>
          <span className="me-sub" style={{ display: 'block', marginTop: 2 }}>{t('Schafft ihr 7 Tage Gebet am Stück?')}</span>
        </span>
        <Plus size={20} color="var(--color-text-secondary)" />
      </button>
    )
  }
  return (
    <section style={style}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', margin: '0 2px 8px' }}>
        <h4 style={{ fontFamily: 'var(--font-ui)', fontSize: 14, fontWeight: 700, color: 'var(--color-text)', margin: 0 }}>{chains.length === 1 ? t('Gebetskette') : t('Gebetsketten')}</h4>
        {running < 3 && <button className="me-link" onClick={start}><Plus size={15} /> {t('Neu')}</button>}
      </div>
      {chains.map(c => <ChainCard key={c.id} chain={c} focus={c.id === focusId} onChange={put} onGone={drop} onNew={running < 3 ? start : undefined} onShare={setShare} />)}
      {share && (
        <ShareSheet
          heading={t('Gebetskette teilen')} url={`${publicOrigin()}/community/${community.id}`} onClose={() => setShare(null)}
          preview={{ title: share.title, subtitle: t('{n} Tage am Stück gebetet', { n: share.goal_days }), emoji: share.emoji }}
          text={t('Wir haben als Community {n} Tage am Stück gebetet: {title} 🙌', { n: share.goal_days, title: share.title })}
          feed={{ category: 'zeugnis', body: t('Wir haben als Community {n} Tage am Stück gebetet: {title} 🙌', { n: share.goal_days, title: share.title }) }}
        />
      )}
    </section>
  )
}
