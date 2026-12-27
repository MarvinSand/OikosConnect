import { useEffect, useRef, useState } from 'react'
import { ChevronDown, MoreHorizontal, Plus, Share2 } from 'lucide-react'
import ChainLinks from './ChainLinks'
import Avatar, { AvatarStack, firstName, personName } from '../../common/Avatar'
import Confetti from '../../ui/Confetti'
import { useT } from '../../../i18n'
import { useToast } from '../../../context/ToastContext'
import { haptic } from '../../../lib/haptics'
import { burst } from '../../../lib/burst'
import { chainDay, chainError, endChain, prayInChain } from '../../../lib/chains'
import './me.css'

// Eine Gebetskette: Glieder, wer dabei ist, „Heute mitbeten“. Auf der Community-Seite
// und in der Gebetsübersicht (dort mit Name der Community).
export default function ChainCard({ chain, showCommunity, focus, onChange, onGone, onOpenCommunity, onNew, onShare }) {
  const { t } = useT()
  const { showToast } = useToast()
  const [busy, setBusy] = useState(false)
  const [fresh, setFresh] = useState(-1)
  const [party, setParty] = useState(false)
  const [list, setList] = useState(false)
  const [menu, setMenu] = useState(false)
  const root = useRef(null)
  const c = chain
  const done = !!c.completed_at
  const people = c.participants || []

  useEffect(() => { if (focus) root.current?.scrollIntoView({ block: 'center', behavior: 'smooth' }) }, [focus])

  async function pray(e) {
    if (busy || c.mine_today) return
    const el = e.currentTarget
    setBusy(true); haptic('success'); burst(el, 'prayer')
    try {
      const next = await prayInChain(c.id)
      if (next.run > c.run) setFresh(next.run - 1)
      if (next.just_completed) { setParty(true); haptic('success') }
      onChange(next)
    } catch (err) { showToast(chainError(err), 'error') }
    setBusy(false)
  }
  async function end() {
    setBusy(true)
    try { await endChain(c.id); onGone(c.id) } catch (err) { showToast(chainError(err), 'error'); setBusy(false) }
  }

  return (
    <article ref={root} className={`me-chain${focus ? ' focus' : ''}`} style={{ fontFamily: 'var(--font-ui)' }}>
      <Confetti show={party} />
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
        <span className="chain-emoji" aria-hidden="true">{c.emoji}</span>
        <button className="me-row-main" onClick={() => onOpenCommunity?.(c.community)} disabled={!onOpenCommunity} style={{ cursor: onOpenCommunity ? 'pointer' : 'default', paddingTop: 2 }}>
          <span className="me-row-title" style={{ whiteSpace: 'normal' }}>{c.title}</span>
          <span className="me-row-meta">{[showCommunity ? c.community?.name : null, c.today_people === 1 ? t('heute 1 dabei') : t('heute {n} dabei', { n: c.today_people })].filter(Boolean).join(' · ')}</span>
        </button>
        <span className="chain-day">{done ? t('Geschafft') : t('Tag {n} von {m}', { n: chainDay(c), m: c.goal_days })}</span>
        {c.can_manage && !done && onGone && <button className="chain-more" onClick={() => setMenu(v => !v)} aria-expanded={menu} aria-label={t('Mehr')}><MoreHorizontal size={19} /></button>}
      </div>
      {menu && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '10px 0 0', fontSize: 13.5 }}>
          <span style={{ flex: 1, minWidth: 0 }}>{t('Kette für alle beenden?')}</span>
          <button className="eg-btn soft" style={{ minHeight: 38, fontSize: 13.5, padding: '6px 14px' }} onClick={() => setMenu(false)}>{t('Nein')}</button>
          <button className="eg-btn soft" style={{ minHeight: 38, fontSize: 13.5, padding: '6px 14px', color: 'var(--color-error-text)' }} disabled={busy} onClick={end}>{t('Beenden')}</button>
        </div>
      )}
      {c.description && <p className="me-sub" style={{ marginTop: 10, overflowWrap: 'anywhere' }}>{c.description}</p>}
      <div style={{ margin: '13px 0 2px' }}><ChainLinks total={c.goal_days} done={done ? c.goal_days : c.run} todayOpen={!c.today_people && !done} fresh={fresh} /></div>

      {people.length > 0 ? (
        <button className="chain-people" onClick={() => setList(v => !v)} aria-expanded={list}>
          <AvatarStack people={people} max={4} size={26} />
          <span style={{ flex: 1, minWidth: 0 }}>{(c.participants_count ?? people.length) === 1 ? t('{name} betet mit', { name: firstName(people[0]) }) : t('{n} beten mit', { n: c.participants_count ?? people.length })}</span>
          <ChevronDown size={17} style={{ transform: list ? 'rotate(180deg)' : 'none', transition: 'transform .2s' }} />
        </button>
      ) : <p className="me-sub" style={{ margin: '10px 0 12px' }}>{t('Sei heute die erste Person in der Kette.')}</p>}
      {list && (
        <div style={{ margin: '0 0 12px' }}>
          {people.map(p => (
            <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 40, fontSize: 14 }}>
              <Avatar person={p} size={30} />
              <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: 'var(--color-text)' }}>{personName(p)}</span>
              <span className="me-sub">{p.days === 1 ? t('1 Tag') : t('{n} Tage', { n: p.days })}</span>
            </div>
          ))}
        </div>
      )}

      {done ? (
        <>
          <p style={{ margin: '4px 0 12px', fontSize: 14.5, fontWeight: 600, lineHeight: 1.4, color: 'var(--color-text)' }}>{t('Ihr habt {n} Tage am Stück gebetet. Danke, Herr!', { n: c.goal_days })} 🎉</p>
          <div style={{ display: 'flex', gap: 8 }}>
            {onNew && <button className="me-btn" style={{ flex: 1, minHeight: 44 }} onClick={onNew}><Plus size={17} />{t('Neue Kette')}</button>}
            {onShare && <button className="me-btn" style={{ flex: 1, minHeight: 44, backgroundColor: 'var(--color-fill)', color: 'var(--color-text)' }} onClick={() => onShare(c)}><Share2 size={16} />{t('Teilen')}</button>}
          </div>
        </>
      ) : (
        <button
          className="me-btn" disabled={c.mine_today || busy} onClick={pray}
          style={{ width: '100%', minHeight: 46, ...(c.mine_today ? { backgroundColor: 'var(--color-fill)', color: 'var(--color-text-secondary)', cursor: 'default' } : null) }}
        >{c.mine_today ? t('Heute dabei ✓') : `🙏 ${t('Heute mitbeten')}`}</button>
      )}
    </article>
  )
}
