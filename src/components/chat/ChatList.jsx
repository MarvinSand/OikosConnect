import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  BookOpen, CalendarDays, FileText, HandHeart, Home, Image, MessageCircle, Mic, SquarePen, User, UserPlus, Users, Video,
} from 'lucide-react'
import { useAuth } from '../../hooks/useAuth'
import { useConversations } from '../../hooks/useConversations'
import { useT, tr, getLocale } from '../../i18n'
import { useToast } from '../../context/ToastContext'
import CommunityTabs from '../community/CommunityTabs'
import CountBadge from '../common/CountBadge'
import SearchField from '../common/SearchField'
import NewChatSheet from './NewChatSheet'
import ChatAvatar from './ChatAvatar'

// Nachrichten: EINE Liste, das Neueste immer oben – egal ob Direktnachricht, Community
// oder Event. Die Art erkennt man an Form + Symbol des Bildes und der Zeile über dem Namen
// (Direkt: rundes Bild ohne Zusatz). Die Reiter filtern nur.
const KINDS = {
  community: { get label() { return tr('Community') }, icon: Users, color: 'var(--color-accent-dark)', bg: 'var(--color-accent-light)' },
  gemeinde: { get label() { return tr('Gemeinde') }, icon: Home, color: 'var(--color-accent-dark)', bg: 'var(--color-accent-light)' },
  activity: { get label() { return tr('Event') }, icon: CalendarDays, color: 'var(--color-gold-text)', bg: 'var(--color-gold-light)' },
}

function toRow(conv) {
  if (conv.type === 'direct') {
    const u = conv.otherUser
    return { ...conv, name: u?.full_name || u?.username || tr('Unbekannt'), image: u?.avatar_url, kind: null, to: `/chat/${conv.id}` }
  }
  if (conv.type === 'community') {
    const c = conv.community
    return {
      ...conv, name: c?.name || tr('Community'), image: c?.avatar_url,
      kind: KINDS[c?.community_type === 'gemeinde' ? 'gemeinde' : 'community'],
      to: c?.id ? `/community/${c.id}?tab=chat` : `/chat/${conv.id}`,
    }
  }
  const a = conv.activity
  return { ...conv, name: a?.title || tr('Event'), image: a?.avatar_url, emoji: a?.activity_emoji || '📍', kind: KINDS.activity, to: `/chat/${conv.id}` }
}

// Heute → Uhrzeit, gestern, letzte Woche → Wochentag, sonst Datum
function shortTime(iso) {
  if (!iso) return ''
  const date = new Date(iso)
  const now = new Date()
  const day = d => new Date(d.getFullYear(), d.getMonth(), d.getDate())
  const days = Math.round((day(now) - day(date)) / 86400000)
  if (days <= 0) return date.toLocaleTimeString(getLocale(), { hour: '2-digit', minute: '2-digit' })
  if (days === 1) return tr('Gestern')
  if (days < 7) return date.toLocaleDateString(getLocale(), { weekday: 'long' })
  return date.toLocaleDateString(getLocale(), { day: '2-digit', month: '2-digit', year: '2-digit' })
}

function previewOf(msg) {
  if (!msg?.id) return { text: tr('Noch keine Nachrichten') }
  if (msg.is_deleted) return { text: tr('Nachricht gelöscht') }
  switch (msg.type) {
    case 'prayer_request': return { icon: HandHeart, text: tr('Gebetsanliegen') }
    case 'bible_verse': return { icon: BookOpen, text: tr('Bibelvers') }
    case 'audio': return { icon: Mic, text: tr('Sprachnachricht') }
    case 'video': return { icon: Video, text: tr('Video') }
    case 'photo': return { icon: Image, text: tr('Foto') }
    case 'file': return { icon: FileText, text: msg.file_name || tr('Dokument') }
    case 'join_request': return { icon: UserPlus, text: msg.text || tr('Beitrittsanfrage') }
    default: return { text: msg.text || '' }
  }
}

function ChatRow({ row, myId, onOpen }) {
  const { t } = useT()
  const { kind, lastMessage: msg, unread } = row
  const { icon: Icon, text } = previewOf(msg)
  const n = unread ? (msg?.unread_count ?? 0) : 0
  const KindIcon = kind?.icon

  let sender = ''
  if (msg?.id && msg.type !== 'join_request') {
    if (msg.sender_id === myId) sender = t('Du')
    else if (kind && msg.sender_name) sender = msg.sender_name.trim().split(/\s+/)[0]
  }

  return (
    <button type="button" className="chat-row" onClick={onOpen}>
      <ChatAvatar name={row.name} image={row.image} emoji={row.emoji} kind={kind} isChristian={row.otherUser?.is_christian} size={54} />
      <span className="chat-row-body">
        {kind && (
          <span className="chat-row-kind" style={{ color: kind.color }}>
            <KindIcon size={12} strokeWidth={2.4} aria-hidden /> {kind.label}
          </span>
        )}
        <span className="chat-row-line">
          <span className="chat-row-name" style={{ fontWeight: unread ? 700 : 600 }}>{row.name}</span>
          <span className="chat-row-time" style={unread ? { color: 'var(--color-accent-dark)', fontWeight: 600 } : undefined}>
            {shortTime(msg?.created_at)}
          </span>
        </span>
        <span className="chat-row-line">
          <span className="chat-row-preview" style={unread ? { color: 'var(--color-text)', fontWeight: 500 } : undefined}>
            {sender && `${sender}: `}
            {Icon && <Icon size={15} aria-hidden style={{ display: 'inline', verticalAlign: '-2.5px', marginRight: 4 }} />}
            {text}
          </span>
          {n > 0 && <CountBadge count={n} size={20} />}
          {unread && n === 0 && <span className="chat-row-dot" />}
          {unread && <span className="sr-only">{t('Ungelesen')}</span>}
        </span>
      </span>
    </button>
  )
}

export default function ChatList() {
  const { t } = useT()
  const navigate = useNavigate()
  const { user } = useAuth()
  const { showToast } = useToast()
  const { directChats, communityChats, activityChats, loading, startDirectChat } = useConversations()
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all')
  const [showNewChat, setShowNewChat] = useState(false)
  const [starting, setStarting] = useState(false)

  const all = useMemo(
    () => [...directChats, ...communityChats, ...activityChats]
      .sort((a, b) => (b.lastMessage?.created_at || '').localeCompare(a.lastMessage?.created_at || ''))
      .map(toRow),
    [directChats, communityChats, activityChats],
  )

  const q = query.trim().toLowerCase()
  const rows = all.filter(r => (filter === 'all' || r.type === filter) && (!q || r.name.toLowerCase().includes(q)))

  const unreadIn = type => all.filter(r => r.unread && r.type === type).length
  const tabs = [
    { key: 'all', label: t('Alle') },
    { key: 'direct', label: t('Direkt'), badge: unreadIn('direct') },
    { key: 'community', label: t('Communities'), badge: unreadIn('community') },
    { key: 'activity', label: t('Events'), badge: unreadIn('activity') },
  ]

  async function handleSelectFriend(friendId) {
    setShowNewChat(false)
    if (!friendId) return
    setStarting(true)
    try {
      const convId = await startDirectChat(friendId)
      if (convId) navigate(`/chat/${convId}`)
    } catch (e) {
      console.error('Fehler beim Starten des Chats:', e)
      showToast(t('Chat konnte nicht geöffnet werden.'), 'error')
    } finally {
      setStarting(false)
    }
  }

  return (
    <div style={{ paddingBottom: 72 }}>
      <div style={{ marginBottom: 12 }}>
        <SearchField value={query} onChange={setQuery} placeholder={t('Chat suchen…')} />
      </div>
      <div style={{ marginBottom: 8 }}>
        <CommunityTabs tabs={tabs} active={filter} onSelect={setFilter} />
      </div>

      {loading && all.length === 0 && [1, 2, 3, 4, 5].map(i => (
        <div key={i} className="chat-row" aria-hidden>
          <span style={{ ...skeleton, width: 54, height: 54, borderRadius: '50%', flexShrink: 0 }} />
          <span className="chat-row-body" style={{ gap: 8 }}>
            <span style={{ ...skeleton, height: 14, borderRadius: 7, width: '48%' }} />
            <span style={{ ...skeleton, height: 12, borderRadius: 6, width: '78%' }} />
          </span>
        </div>
      ))}

      {rows.map(row => (
        <ChatRow key={row.id} row={row} myId={user?.id} onOpen={() => navigate(row.to)} />
      ))}

      {!(loading && all.length === 0) && rows.length === 0 && <EmptyState filter={filter} searching={!!q} />}

      <button
        type="button"
        onClick={() => setShowNewChat(true)}
        disabled={starting}
        aria-label={t('Neue Nachricht')}
        style={{
          position: 'fixed', bottom: 'calc(var(--bottom-nav-h, 64px) + 16px)', right: 16, width: 48, height: 48, borderRadius: '50%',
          backgroundColor: 'var(--color-accent)', color: 'var(--color-on-accent)', border: 'none', cursor: 'pointer', zIndex: 10,
          display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 4px 16px rgba(0,0,0,0.22)',
          opacity: starting ? 0.6 : 1,
        }}
      >
        <SquarePen size={21} />
      </button>

      {showNewChat && <NewChatSheet onClose={() => setShowNewChat(false)} onSelect={handleSelectFriend} />}
    </div>
  )
}

const skeleton = { display: 'block', backgroundColor: 'var(--color-warm-4)', animation: 'pulse 1.5s ease-in-out infinite' }

function EmptyState({ filter, searching }) {
  const { t } = useT()
  const [Icon, title, text] = searching
    ? [MessageCircle, t('Keine Chats gefunden.'), t('Versuche es mit einem anderen Namen.')]
    : {
      all: [MessageCircle, t('Noch keine Nachrichten'), t('Schreib einem deiner Geschwister die erste Nachricht.')],
      direct: [User, t('Noch keine Direktnachrichten'), t('Schreib einem deiner Geschwister die erste Nachricht.')],
      community: [Users, t('Noch keine Community-Chats'), t('Tritt einer Community bei, dann erscheint ihr Chat hier.')],
      activity: [CalendarDays, t('Noch keine Event-Chats'), t('Nimm an einem Event auf der Weltkarte teil, dann erscheint der Chat hier.')],
    }[filter]
  return (
    <div style={{ textAlign: 'center', padding: '56px 28px' }}>
      <span style={{ width: 64, height: 64, borderRadius: '50%', margin: '0 auto 14px', display: 'flex', alignItems: 'center', justifyContent: 'center', backgroundColor: 'var(--color-bg-secondary)', color: 'var(--color-text-secondary)' }}>
        <Icon size={28} strokeWidth={1.8} />
      </span>
      <p style={{ fontFamily: 'var(--font-ui)', fontSize: 16, fontWeight: 600, color: 'var(--color-text)', margin: '0 0 4px' }}>{title}</p>
      <p style={{ fontFamily: 'var(--font-ui)', fontSize: 14, color: 'var(--color-text-secondary)', lineHeight: 1.5, margin: 0 }}>{text}</p>
    </div>
  )
}
