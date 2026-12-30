import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ChevronDown, ChevronRight, ChevronUp, MapPin, Network } from 'lucide-react'
import CountBadge from '../common/CountBadge'
import { communityCover, getInitials } from '../../lib/communityTheme'
import { timeAgo } from '../../lib/prayerModel'
import { useT } from '../../i18n'
import '../home/home.css'

function Row({ c, chat, sub = false, parentName, joined = true }) {
  const { t } = useT()
  const navigate = useNavigate()
  const n = c.memberCount ?? 0
  const last = chat?.lastMessage?.created_at
  const unread = chat?.unread ? (chat.lastMessage?.unread_count ?? 0) : 0
  const info = [
    !joined && t('Noch nicht dabei'),
    c.role === 'admin' && t('Admin'),
    parentName ? `${t('Teil von')} ${parentName}` : joined && c.community_type === 'gemeinde' && t('Gemeinde'),
    n === 1 ? t('1 Mitglied') : t('{n} Mitglieder', { n }),
  ].filter(Boolean).join(' · ')
  return (
    <button type="button" className={`set-row mc-row${sub ? ' sub' : ''}`} onClick={() => navigate(`/community/${c.id}`)}>
      {c.region_key
        ? <span className="mc-pic" style={{ background: 'var(--color-accent-light)', color: 'var(--color-accent-dark)' }}><MapPin size={20} /></span>
        : <span className="mc-pic" style={{ backgroundImage: c.avatar_url ? `url(${c.avatar_url})` : communityCover(c.id || c.name).gradient }}>{!c.avatar_url && getInitials(c.name)}</span>}
      <span className="mc-main">
        <b>{c.name}</b>
        <small>{info}</small>
      </span>
      {last ? (
        <span className="mc-side">
          <span className={chat.unread ? 'new' : undefined}>{timeAgo(last)}</span>
          {unread > 0 ? <CountBadge count={unread} size={20} /> : chat.unread && <i />}
          {chat.unread && <span className="sr-only">{t('Ungelesen')}</span>}
        </span>
      ) : <ChevronRight size={18} color="var(--color-text-tertiary)" style={{ flexShrink: 0 }} />}
    </button>
  )
}

// Obergruppe + eigene Untergruppen direkt darunter, die übrigen klappen auf.
function Family({ item, chats }) {
  const { t } = useT()
  const [open, setOpen] = useState(false)
  const { community, mine, others } = item
  return (
    <>
      <Row c={community} chat={chats.get(community.id)} parentName={item.parentName} />
      {mine.map(c => <Row key={c.id} c={c} chat={chats.get(c.id)} sub />)}
      {others.length > 0 && (
        <button type="button" className="set-row mc-more" aria-expanded={open} onClick={() => setOpen(o => !o)}>
          <Network size={16} style={{ flexShrink: 0 }} />
          <span style={{ flex: 1, minWidth: 0 }}>{mine.length ? t('Weitere Untergruppen') : t('Untergruppen')} ({others.length})</span>
          {open ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
        </button>
      )}
      {open && others.map(c => <Row key={c.id} c={c} sub joined={false} />)}
    </>
  )
}

// Eigene Communities als eine Liste. Einträge kommen fertig sortiert aus lib/communityOrder.js.
export default function MyCommunityList({ items, chats }) {
  return (
    <div className="set-group">
      {items.map(item => <Family key={item.community.id} item={item} chats={chats} />)}
    </div>
  )
}
