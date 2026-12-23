import { useState, useRef, useEffect, useCallback, useMemo, lazy, Suspense } from 'react'
import MediaPlayer from '../components/common/MediaPlayer'
import { useHideOnScroll } from '../hooks/useHideOnScroll'
import { useNavigate, useSearchParams, useLocation } from 'react-router-dom'
import { Search, Users, Plus, Hash, Check, X, MoreVertical, Copy, ChevronRight, MessageCircle, Bell, Globe, BookOpen, HandHeart, HelpCircle, Image, MessageSquare, MoreHorizontal, Newspaper, Send, Trash2, UserCheck, Loader2, SlidersHorizontal, Bookmark, ArrowLeft } from 'lucide-react'
import ShareSheet from '../components/feed/ShareSheet'
import SavePostSheet from '../components/feed/SavePostSheet'
import PostEngagementBar from '../components/feed/PostEngagementBar'
import FeedCardFrame, { CONTENT_INSET } from '../components/feed/FeedCardFrame'
import { useAuth } from '../hooks/useAuth'
import { useFriendships } from '../hooks/useFriendships'
import { useCommunities } from '../hooks/useCommunities'
import { useCommunityMembersPreview } from '../hooks/useCommunityMembersPreview'
import CommunityCard from '../components/community/CommunityCard'
import MutualAvatars from '../components/common/MutualAvatars'
import { fetchMutualFriendsMap } from '../lib/mutualFriends'
import { Compass } from 'lucide-react'
import { useNotifications } from '../hooks/useNotifications'
import { useConversations } from '../hooks/useConversations'
import { useToast } from '../context/ToastContext'
import { useFeed } from '../hooks/useFeed'
import { supabase } from '../lib/supabase'
import { readCache, writeCache } from '../lib/swrCache'
import AppHeader from '../components/layout/AppHeader'
import SegmentedTabs from '../components/layout/SegmentedTabs'
import { useNewCounts } from '../hooks/useNewCounts'
import SwipePager from '../components/layout/SwipePager'
import { isPrayerFeedRoute } from '../lib/prayerFeedRoute'
import DateFilterControl from '../components/ui/DateFilterControl'
import ExpandableSearch from '../components/common/ExpandableSearch'
import { EMPTY_DATE_FILTER, matchesDateFilter, isDateFilterActive } from '../lib/dateFilter'
import { CreateCommunitySheet, JoinCommunityModal, RequestJoinSheet } from '../components/community/CommunitySheets'
import BibleReferenceChip from '../components/bible/BibleReferenceChip'
import VerseInlineText, { verseBlocks } from '../components/bible/VerseInlineText'
import Translatable from '../components/common/Translatable'
import { versesFromRow } from '../lib/bibleLink'
import FeedPostSheet, { FEED_CATEGORIES } from '../components/feed/FeedPostSheet'
import ModerationSheet from '../components/common/ModerationSheet'
import AdminContentMenuItems from '../components/moderation/AdminContentMenuItems'
import ModerationHiddenNotice from '../components/moderation/ModerationHiddenNotice'
import AdminHighlightMenuItem from '../components/moderation/AdminHighlightMenuItem'
import { useModerationDeleted } from '../lib/moderationState'
import { useIsAppAdmin } from '../hooks/useIsAppAdmin'
import AnchoredMenu, { anchoredMenuItemStyle } from '../components/common/AnchoredMenu'
import { useBlocks } from '../hooks/useBlocks'
import { profilePreviewState } from '../lib/profilePreview'
import { useT, tr, getLang, getLocale } from '../i18n'
import ZoomImage from '../components/common/ZoomImage'
import SheetHandle from '../components/common/SheetHandle'

// ─── Avatar ────────────────────────────────────────────────
function Avatar({ name, size = 40, isChristian, avatarUrl }) {
  const initials = (name || '?').trim().split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase()
  if (avatarUrl) {
    return (
      <img
        src={avatarUrl}
        alt={name}
        width={size}
        height={size}
        loading="lazy"
        decoding="async"
        style={{ width: size, height: size, borderRadius: '50%', objectFit: 'cover', flexShrink: 0, border: '1.5px solid var(--color-warm-3)' }}
        onError={e => { e.target.style.display = 'none' }}
      />
    )
  }
  return (
    <div style={{
      width: size, height: size, borderRadius: '50%', flexShrink: 0,
      backgroundColor: isChristian ? 'var(--color-accent)' : 'var(--color-warm-1)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      color: 'var(--color-bg)', fontFamily: 'Lora, serif', fontSize: size * 0.32, fontWeight: 700,
    }}>{initials}</div>
  )
}

// ─── Notifications Sheet ─────────────────────────────────────
function NotificationsSheet({ onClose }) {
  const { t } = useT()
  const { notifications, loading, unreadCount, markAllRead, markRead } = useNotifications()

  useEffect(() => {
    if (unreadCount > 0) markAllRead()
  }, [])

  function formatDate(iso) {
    const d = new Date(iso)
    const now = new Date()
    const diffMs = now - d
    const diffMin = Math.floor(diffMs / 60000)
    if (diffMin < 1) return tr('Gerade eben')
    if (diffMin < 60) return tr('vor {n} Min.', { n: diffMin })
    const diffH = Math.floor(diffMin / 60)
    if (diffH < 24) return tr('vor {n} Std.', { n: diffH })
    return d.toLocaleDateString(getLocale(), { day: 'numeric', month: 'short' })
  }

  const icons = {
    friend_request: '👤',
    friend_accepted: '🤝',
    community_invite: '👥',
    community_event: '📅',
    prayer_shared: '🙏',
    birthday: '🎂',
  }

  return (
    <>
      <div onClick={onClose} style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(58,46,36,0.35)', zIndex: 40 }} />
      <div style={{ position: 'fixed', bottom: 0, left: '50%', transform: 'translateX(-50%)', width: '100%', maxWidth: 480, backgroundColor: 'var(--color-white)', borderRadius: '20px 20px 0 0', zIndex: 50, padding: '16px 20px calc(88px + env(safe-area-inset-bottom, 0px))', maxHeight: '75vh', overflowY: 'auto', animation: 'sheetSlideUp 0.3s ease-out' }}>
        <SheetHandle onClose={onClose} margin="0 auto 16px" />
        <h3 style={{ fontFamily: 'Lora, serif', fontSize: 18, fontWeight: 700, color: 'var(--color-text)', marginBottom: 16 }}>{t('Benachrichtigungen')}</h3>

        {loading && <div style={{ height: 60, borderRadius: 12, backgroundColor: 'var(--color-warm-4)', animation: 'pulse 1.5s ease-in-out infinite' }} />}

        {!loading && notifications.length === 0 && (
          <div style={{ textAlign: 'center', padding: '30px 0' }}>
            <p style={{ fontSize: 32, margin: '0 0 10px' }}>🔔</p>
            <p style={{ fontFamily: 'Lora, serif', fontSize: 13, color: 'var(--color-text-muted)', fontStyle: 'italic', margin: 0 }}>{t('Noch keine Benachrichtigungen.')}</p>
          </div>
        )}

        {notifications.map(n => (
          <div
            key={n.id}
            onClick={() => !n.is_read && markRead(n.id)}
            style={{
              display: 'flex', alignItems: 'flex-start', gap: 12, padding: '12px 0',
              borderBottom: '1px solid var(--color-warm-3)',
              backgroundColor: n.is_read ? 'transparent' : 'rgba(175,138,100,0.05)',
              borderRadius: 4,
            }}
          >
            <div style={{ width: 40, height: 40, borderRadius: '50%', backgroundColor: 'var(--color-warm-4)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18, flexShrink: 0 }}>
              {icons[n.type] || '🔔'}
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <p style={{ fontFamily: 'Lora, serif', fontSize: 13, fontWeight: n.is_read ? 400 : 600, color: 'var(--color-text)', margin: '0 0 3px' }}>{n.title}</p>
              {n.body && <p style={{ fontFamily: 'Lora, serif', fontSize: 12, color: 'var(--color-text-muted)', margin: '0 0 3px', lineHeight: 1.4 }}>{n.body}</p>}
              <p style={{ fontFamily: 'Lora, serif', fontSize: 11, color: 'var(--color-text-light)', margin: 0 }}>{formatDate(n.created_at)}</p>
            </div>
            {!n.is_read && (
              <div style={{ width: 8, height: 8, borderRadius: '50%', backgroundColor: 'var(--color-warm-1)', flexShrink: 0, marginTop: 6 }} />
            )}
          </div>
        ))}
      </div>
    </>
  )
}

// ─── helpers ────────────────────────────────────────────────
function birthdayDaysUntil(birthdayStr) {
  if (!birthdayStr) return null
  const today = new Date()
  const [, m, d] = birthdayStr.split('-')
  let next = new Date(today.getFullYear(), parseInt(m) - 1, parseInt(d))
  if (next < new Date(today.getFullYear(), today.getMonth(), today.getDate())) {
    next = new Date(today.getFullYear() + 1, parseInt(m) - 1, parseInt(d))
  }
  const diff = Math.round((next - new Date(today.getFullYear(), today.getMonth(), today.getDate())) / 86400000)
  return diff
}

// ─── FriendsTab ─────────────────────────────────────────────
function FriendsTab() {
  const { t } = useT()
  const { user } = useAuth()
  const navigate = useNavigate()
  const { showToast } = useToast()
  const { friends, pendingReceived, pendingSent, loading, getFriendshipStatus, searchUsers, sendRequest, acceptRequest, declineRequest, removeFriend } = useFriendships()

  const [query, setQuery] = useState('')
  const [searchResults, setSearchResults] = useState([])
  const [searching, setSearching] = useState(false)
  const [sending, setSending] = useState(null)
  const [openMenu, setOpenMenu] = useState(null)
  const friendMenuBtnRefs = useRef({})
  const timerRef = useRef(null)

  // Filter state
  const [cityFilter, setCityFilter] = useState('')
  const [countryFilter, setCountryFilter] = useState('')
  const [churchFilter, setChurchFilter] = useState('')
  const [activeFilter, setActiveFilter] = useState(null) // 'city'|'country'|'church'|null
  const [myCity, setMyCity] = useState('')

  // Discover data
  // Alles auf dieser Seite startet mit dem zuletzt geladenen Stand (siehe
  // swrCache.js) und lädt still nach. Die Teil-Requests laufen parallel statt
  // erst nach der Freundesliste (früher: Freunde -> Profile -> Gemeinsame
  // Freunde nacheinander); „noch nicht verbunden" wird aus den Profilen und
  // der Freundesliste abgeleitet.
  const [nearbyUsers, setNearbyUsers] = useState(() => readCache(user?.id, 'siblingsNearby') ?? [])
  const [upcomingBirthdays, setUpcomingBirthdays] = useState(() => readCache(user?.id, 'siblingsBirthdays') ?? [])
  const [allProfiles, setAllProfiles] = useState(() => readCache(user?.id, 'siblingsProfiles') ?? [])
  const [mutuals, setMutuals] = useState(() => readCache(user?.id, 'siblingsMutuals') ?? {}) // userId -> { count, people }

  const friendIdsKey = friends.map(f => f.requester_id === user?.id ? f.addressee_id : f.requester_id).sort().join(',')
  const notConnected = useMemo(() => {
    const connectedIds = new Set(friendIdsKey ? friendIdsKey.split(',') : [])
    return allProfiles.filter(p => !connectedIds.has(p.id))
  }, [allProfiles, friendIdsKey])

  useEffect(() => {
    if (!user) return
    loadMyCity()
    loadAllProfiles()
  }, [user?.id])

  // Gemeinsame Freunde (unabhängig von der Profil-Liste, nur von den Freunden abhängig)
  useEffect(() => {
    if (!user || loading) return
    const myFriendIds = friendIdsKey ? friendIdsKey.split(',') : []
    if (myFriendIds.length === 0) { setMutuals({}); return }
    fetchMutualFriendsMap({ myFriendIds, excludeIds: [user.id] }).then(map => {
      setMutuals(map)
      writeCache(user.id, 'siblingsMutuals', map)
    }).catch(() => {})
  }, [user?.id, loading, friendIdsKey])

  async function loadMyCity() {
    const { data } = await supabase.from('profiles').select('city').eq('id', user.id).single()
    if (data?.city) {
      setMyCity(data.city)
      loadNearby(data.city)
    }
    loadBirthdays()
  }

  async function loadNearby(city) {
    const { data } = await supabase
      .from('profiles')
      .select('id, username, full_name, is_christian, avatar_url, city')
      .neq('id', user.id)
      .ilike('city', city)
      .limit(10)
    if (!data) return
    setNearbyUsers(data)
    writeCache(user.id, 'siblingsNearby', data)
  }

  async function loadBirthdays() {
    // Geburtstage nur von Nutzern mit show_birthday, über die RPC (Spalte privat)
    const { data } = await supabase.rpc('get_visible_birthdays')
    if (!data) return
    const upcoming = data
      .map(p => ({ ...p, daysUntil: birthdayDaysUntil(p.birthday) }))
      .filter(p => p.daysUntil !== null && p.daysUntil <= 7)
      .sort((a, b) => a.daysUntil - b.daysUntil)
    setUpcomingBirthdays(upcoming)
    writeCache(user.id, 'siblingsBirthdays', upcoming)
  }

  async function loadAllProfiles() {
    const { data, error } = await supabase
      .from('profiles')
      .select('id, username, full_name, is_christian, avatar_url, city, country, church_name')
      .neq('id', user.id)
    if (error || !data) return
    setAllProfiles(data)
    writeCache(user.id, 'siblingsProfiles', data)
  }

  function handleQuery(val) {
    setQuery(val)
    clearTimeout(timerRef.current)
    if (val.trim().length < 2) { setSearchResults([]); return }
    setSearching(true)
    timerRef.current = setTimeout(async () => {
      const results = await searchUsers(val.trim())
      setSearchResults(results)
      setSearching(false)
    }, 300)
  }

  async function handleSend(userId) {
    setSending(userId)
    try {
      await sendRequest(userId)
      showToast(t('Anfrage gesendet ✓'))
    } catch (e) {
      showToast(e.message || t('Fehler'), 'error')
    } finally {
      setSending(null)
    }
  }

  async function handleAccept(fId) {
    await acceptRequest(fId)
    showToast(t('Verbunden ✓'))
  }

  async function handleDecline(fId) {
    await declineRequest(fId)
  }

  async function handleRemove(fId) {
    setOpenMenu(null)
    if (!window.confirm(t('Verbindung wirklich entfernen?'))) return
    await removeFriend(fId)
    showToast(t('Verbindung entfernt'), 'info')
  }

  const showSearch = query.trim().length >= 2

  // Filter notConnected by active filter
  const filteredNotConnected = notConnected.filter(u => {
    if (cityFilter) return u.city?.toLowerCase().includes(cityFilter.toLowerCase())
    if (countryFilter) return u.country === countryFilter
    if (churchFilter) return u.church_name?.toLowerCase().includes(churchFilter.toLowerCase())
    return true
  })

  const hasAnyFilter = cityFilter || countryFilter || churchFilter

  return (
    <div>
      {/* Auf der Weltkarte nach Geschwistern suchen */}
      <button
        onClick={() => navigate('/worldmap?layer=siblings')}
        style={{
          display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
          width: '100%', padding: '12px', marginBottom: 14, borderRadius: 12,
          border: 'none', backgroundColor: 'var(--color-accent)', color: '#fff',
          fontFamily: 'Lora, serif', fontSize: 14, fontWeight: 600, cursor: 'pointer',
        }}
      >
        <Globe size={17} />{' '}{t('Auf der Map suchen')}</button>

      {/* Suchfeld */}
      <div style={{ position: 'relative', marginBottom: 12 }}>
        <Search size={15} color="var(--color-text-light)" style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)' }} />
        <input
          type="text"
          value={query}
          onChange={e => handleQuery(e.target.value)}
          placeholder={t('Name oder Username suchen…')}
          style={{ width: '100%', padding: '11px 12px 11px 36px', borderRadius: 12, border: '1.5px solid var(--color-warm-3)', backgroundColor: 'var(--color-white)', fontFamily: 'Lora, serif', fontSize: 14, color: 'var(--color-text)', display: 'block' }}
        />
      </div>

      {/* Filter Chips */}
      <div style={{ display: 'flex', gap: 6, marginBottom: 20, overflowX: 'auto', paddingBottom: 4 }} className="hide-scrollbar">
        {[
          { key: null, label: t('🌍 Alle') },
          { key: 'city', label: cityFilter ? `📍 ${cityFilter}` : t('📍 Stadt') },
          { key: 'country', label: countryFilter ? t('🏳 Land') : t('🏳 Land') },
          { key: 'church', label: churchFilter ? `⛪ ${churchFilter}` : t('⛪ Gemeinde') },
        ].map(f => (
          <button
            key={String(f.key)}
            onClick={() => {
              if (f.key === null) {
                setCityFilter(''); setCountryFilter(''); setChurchFilter(''); setActiveFilter(null)
              } else {
                setActiveFilter(activeFilter === f.key ? null : f.key)
              }
            }}
            style={{ flexShrink: 0, padding: '6px 12px', borderRadius: 20, border: `1.5px solid ${(f.key === null && !hasAnyFilter) || activeFilter === f.key || (f.key === 'city' && cityFilter) || (f.key === 'country' && countryFilter) || (f.key === 'church' && churchFilter) ? 'var(--color-warm-1)' : 'var(--color-warm-3)'}`, backgroundColor: (f.key === null && !hasAnyFilter) || (f.key === 'city' && cityFilter) || (f.key === 'country' && countryFilter) || (f.key === 'church' && churchFilter) ? 'rgba(74,103,65,0.1)' : 'transparent', color: (f.key === null && !hasAnyFilter) || activeFilter === f.key || (f.key === 'city' && cityFilter) || (f.key === 'country' && countryFilter) || (f.key === 'church' && churchFilter) ? 'var(--color-warm-1)' : 'var(--color-text-muted)', fontFamily: 'Lora, serif', fontSize: 12, fontWeight: 500, cursor: 'pointer', whiteSpace: 'nowrap' }}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* Filter Inputs */}
      {activeFilter === 'city' && (
        <div style={{ marginBottom: 16 }}>
          <input
            autoFocus
            type="text"
            value={cityFilter}
            onChange={e => setCityFilter(e.target.value)}
            placeholder={t('Stadt eingeben…')}
            style={{ width: '100%', padding: '10px 12px', borderRadius: 12, border: '1.5px solid var(--color-warm-1)', backgroundColor: 'var(--color-white)', fontFamily: 'Lora, serif', fontSize: 14, color: 'var(--color-text)', display: 'block' }}
          />
        </div>
      )}
      {activeFilter === 'country' && (
        <div style={{ marginBottom: 16 }}>
          <select
            autoFocus
            value={countryFilter}
            onChange={e => { setCountryFilter(e.target.value); setActiveFilter(null) }}
            style={{ width: '100%', padding: '10px 12px', borderRadius: 12, border: '1.5px solid var(--color-warm-1)', backgroundColor: 'var(--color-white)', fontFamily: 'Lora, serif', fontSize: 14, color: 'var(--color-text)', display: 'block' }}
          >
            <option value="">{t('— Land wählen —')}</option>
            <option value="DE">{t('🇩🇪 Deutschland')}</option>
            <option value="AT">{t('🇦🇹 Österreich')}</option>
            <option value="CH">{t('🇨🇭 Schweiz')}</option>
          </select>
        </div>
      )}
      {activeFilter === 'church' && (
        <div style={{ marginBottom: 16 }}>
          <input
            autoFocus
            type="text"
            value={churchFilter}
            onChange={e => setChurchFilter(e.target.value)}
            placeholder={t('Gemeinde suchen…')}
            style={{ width: '100%', padding: '10px 12px', borderRadius: 12, border: '1.5px solid var(--color-warm-1)', backgroundColor: 'var(--color-white)', fontFamily: 'Lora, serif', fontSize: 14, color: 'var(--color-text)', display: 'block' }}
          />
        </div>
      )}

      {/* Suchergebnisse */}
      {showSearch && (
        <div style={{ marginBottom: 24 }}>
          <p style={sectionLabel}>{t('Suchergebnisse')}</p>
          {searching && <p style={mutedText}>{t('Suche…')}</p>}
          {!searching && searchResults.length === 0 && <p style={mutedText}>{t('Keine Nutzer gefunden.')}</p>}
          {searchResults.map(u => {
            const status = getFriendshipStatus(u.id)
            return (
              <div key={u.id} style={personRow}>
                <button onClick={() => navigate(`/user/${u.id}`, { state: profilePreviewState(u) })} style={{ display: 'flex', alignItems: 'center', gap: 12, flex: 1, minWidth: 0, background: 'none', border: 'none', cursor: 'pointer', padding: 0, textAlign: 'left' }}>
                  <Avatar name={u.full_name || u.username} isChristian={u.is_christian} avatarUrl={u.avatar_url} />
                  <div style={{ minWidth: 0 }}>
                    <p style={nameText}>{u.full_name || u.username}</p>
                    <p style={usernameText}>@{u.username}</p>
                  </div>
                </button>
                {status === 'none' && (
                  <button onClick={() => handleSend(u.id)} disabled={sending === u.id} style={connectBtn}>
                    {sending === u.id ? '…' : t('Verbinden')}
                  </button>
                )}
                {status === 'sent' && <span style={pendingBadge}>{t('Ausstehend')}</span>}
                {status === 'friends' && <span style={friendsBadge}>{t('Verbunden ✓')}</span>}
                {status === 'received' && <span style={pendingBadge}>{t('Anfrage erhalten')}</span>}
              </div>
            )
          })}
        </div>
      )}

      {/* Geburtstage in den nächsten 7 Tagen */}
      {!showSearch && upcomingBirthdays.length > 0 && (
        <div style={{ marginBottom: 24 }}>
          <p style={sectionLabel}>{t('🎂 Bald Geburtstag')}</p>
          <div style={{ display: 'flex', gap: 10, overflowX: 'auto', paddingBottom: 4 }} className="hide-scrollbar">
            {upcomingBirthdays.map(p => (
              <button
                key={p.id}
                onClick={() => navigate(`/user/${p.id}`, { state: profilePreviewState(p) })}
                style={{ flexShrink: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, padding: '12px 10px', borderRadius: 14, backgroundColor: p.daysUntil === 0 ? '#FFF8E1' : 'var(--color-white)', border: `1.5px solid ${p.daysUntil === 0 ? '#F9A825' : 'var(--color-warm-3)'}`, cursor: 'pointer', minWidth: 80, textAlign: 'center' }}
              >
                <Avatar name={p.full_name || p.username} isChristian={p.is_christian} avatarUrl={p.avatar_url} size={44} />
                <p style={{ fontFamily: 'Lora, serif', fontSize: 12, fontWeight: 600, color: 'var(--color-text)', margin: 0, maxWidth: 72, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {(p.full_name || p.username || '').split(' ')[0]}
                </p>
                <p style={{ fontFamily: 'Lora, serif', fontSize: 11, color: p.daysUntil === 0 ? '#F9A825' : 'var(--color-text-muted)', margin: 0, fontWeight: p.daysUntil === 0 ? 700 : 400 }}>
                  {p.daysUntil === 0 ? t('Heute! 🎂') : (p.daysUntil === 1 ? t('in 1 Tag') : t('in {daysUntil} Tagen', { daysUntil: p.daysUntil }))}
                </p>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Geschwister in deiner Nähe */}
      {!showSearch && myCity && nearbyUsers.length > 0 && (
        <div style={{ marginBottom: 24 }}>
          <p style={sectionLabel}>{t('📍 Geschwister in {myCity}', { myCity })}</p>
          <div style={{ display: 'flex', gap: 10, overflowX: 'auto', paddingBottom: 4 }} className="hide-scrollbar">
            {nearbyUsers.slice(0, 5).map(u => (
              <button
                key={u.id}
                onClick={() => navigate(`/user/${u.id}`, { state: profilePreviewState(u) })}
                style={{ flexShrink: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, padding: '12px 10px', borderRadius: 14, backgroundColor: 'var(--color-white)', border: '1.5px solid var(--color-warm-3)', cursor: 'pointer', minWidth: 80, textAlign: 'center' }}
              >
                <Avatar name={u.full_name || u.username} isChristian={u.is_christian} avatarUrl={u.avatar_url} size={44} />
                <p style={{ fontFamily: 'Lora, serif', fontSize: 12, fontWeight: 600, color: 'var(--color-text)', margin: 0, maxWidth: 72, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {(u.full_name || u.username || '').split(' ')[0]}
                </p>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Offene Anfragen */}
      {pendingReceived.length > 0 && (
        <div style={{ marginBottom: 24 }}>
          <p style={sectionLabel}>{t('Anfragen erhalten ({length})', { length: pendingReceived.length })}</p>
          {pendingReceived.map(f => (
            <div key={f.id} style={personRow}>
              <Avatar name={f.otherUser?.full_name || f.otherUser?.username} isChristian={f.otherUser?.is_christian} avatarUrl={f.otherUser?.avatar_url} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <p style={nameText}>{f.otherUser?.full_name || f.otherUser?.username || '…'}</p>
                <p style={usernameText}>@{f.otherUser?.username}</p>
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button onClick={() => handleAccept(f.id)} style={{ ...actionBtn, backgroundColor: 'var(--color-accent)', color: 'white', border: 'none' }}>
                  <Check size={14} />
                </button>
                <button onClick={() => handleDecline(f.id)} style={{ ...actionBtn, backgroundColor: 'transparent', color: '#C0392B', border: '1px solid #E8C0B8' }}>
                  <X size={14} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Freundesliste */}
      <div>
        <p style={sectionLabel}>{t('Verbunden ({length})', { length: friends.length })}</p>
        {loading && <div style={skeleton} />}
        {!loading && friends.length === 0 && (
          <p style={{ ...mutedText, textAlign: 'center', padding: '16px 0' }}>{t('Noch keine Verbindungen. Suche nach Nutzern. ↑')}</p>
        )}
        {friends.map(f => {
          const other = f.otherUser
          const otherId = f.requester_id === user.id ? f.addressee_id : f.requester_id
          return (
            <div key={f.id} style={{ ...personRow, position: 'relative' }}>
              <button onClick={() => navigate(`/user/${otherId}`)} style={{ display: 'flex', alignItems: 'center', gap: 12, flex: 1, background: 'none', border: 'none', cursor: 'pointer', padding: 0, textAlign: 'left' }}>
                <Avatar name={other?.full_name || other?.username} isChristian={other?.is_christian} avatarUrl={other?.avatar_url} />
                <div style={{ minWidth: 0 }}>
                  <p style={nameText}>{other?.full_name || other?.username || '…'}</p>
                  <p style={usernameText}>@{other?.username}</p>
                </div>
              </button>
              <button
                onClick={async () => {
                  const { data: convId, error } = await supabase.rpc('start_direct_chat', { other_user_id: otherId })
                  if (!error) navigate(`/chat/${convId}`)
                }}
                style={{ border: 'none', background: 'none', cursor: 'pointer', padding: 6, color: 'var(--color-warm-1)', display: 'flex', alignItems: 'center' }}
                title={t('Nachricht schreiben')}
              >
                <MessageCircle size={18} />
              </button>
              <button
                ref={el => { friendMenuBtnRefs.current[f.id] = el }}
                onClick={() => setOpenMenu(openMenu === f.id ? null : f.id)}
                style={{ border: 'none', background: 'none', cursor: 'pointer', padding: 6, color: 'var(--color-text-light)' }}
              >
                <MoreVertical size={16} />
              </button>
              {openMenu === f.id && (
                <AnchoredMenu
                  anchorRef={{ current: friendMenuBtnRefs.current[f.id] }}
                  onClose={() => setOpenMenu(null)}
                  minWidth={180}
                >
                  <button onClick={() => { setOpenMenu(null); handleRemove(f.id) }} style={{ ...anchoredMenuItemStyle, color: '#C0392B' }}>{t('Verbindung entfernen')}</button>
                </AnchoredMenu>
              )}
            </div>
          )
        })}
      </div>

      {/* Noch nicht connected */}
      {filteredNotConnected.length > 0 && (
        <div style={{ marginTop: 28 }}>
          <p style={sectionLabel}>
            {hasAnyFilter ? t('Gefilterte Ergebnisse ({length})', { length: filteredNotConnected.length }) : t('Noch nicht connected ({length})', { length: filteredNotConnected.length })}
          </p>
          {filteredNotConnected.map(u => (
            <div key={u.id} style={personRow}>
              <button onClick={() => navigate(`/user/${u.id}`, { state: profilePreviewState(u) })} style={{ display: 'flex', alignItems: 'center', gap: 12, flex: 1, minWidth: 0, background: 'none', border: 'none', cursor: 'pointer', padding: 0, textAlign: 'left' }}>
                <Avatar name={u.full_name || u.username} isChristian={u.is_christian} avatarUrl={u.avatar_url} />
                <div style={{ minWidth: 0 }}>
                  <p style={nameText}>{u.full_name || u.username}</p>
                  {mutuals[u.id]?.count > 0 ? (
                    <MutualAvatars people={mutuals[u.id].people} count={mutuals[u.id].count} size={16} />
                  ) : (
                    <p style={usernameText}>@{u.username}{u.city ? ` · ${u.city}` : ''}</p>
                  )}
                </div>
              </button>
              {getFriendshipStatus(u.id) === 'sent' ? (
                <span style={pendingBadge}>{t('Anfrage gesendet')}</span>
              ) : getFriendshipStatus(u.id) === 'received' ? (
                <span style={pendingBadge}>{t('Anfrage erhalten')}</span>
              ) : (
                <button onClick={() => handleSend(u.id)} disabled={sending === u.id} style={connectBtn}>
                  {sending === u.id ? '…' : t('Verbinden')}
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

// ─── CommunitiesTab ──────────────────────────────────────────
function CommunitiesTab({ onCreateOpen, onJoinOpen }) {
  const { t } = useT()
  const navigate = useNavigate()
  const { user } = useAuth()
  const { myCommunities, loading, joinByCode } = useCommunities()
  const { showToast } = useToast()
  // Öffentliche Communities: ein Request (RPC) statt Liste + Mitgliederzahlen
  // nacheinander, unabhängig von „Meine Communities", mit Cache-Startwert.
  const [allPublic, setAllPublic] = useState(() => readCache(user?.id, 'publicCommunitiesFull') ?? [])
  const [loadingPublic, setLoadingPublic] = useState(() => readCache(user?.id, 'publicCommunitiesFull') === undefined)
  const [requestedIds, setRequestedIds] = useState(new Set())
  const [joiningId, setJoiningId] = useState(null)
  const [requestTarget, setRequestTarget] = useState(null)
  const myIdSet = new Set(myCommunities.map(c => c.id))
  const publicCommunities = allPublic.filter(c => !myIdSet.has(c.id))
  const previews = useCommunityMembersPreview([...myCommunities.map(c => c.id), ...publicCommunities.map(c => c.id)])

  useEffect(() => {
    let cancelled = false
    supabase.rpc('get_public_communities_full', { p_limit: 20 }).then(({ data, error }) => {
      if (cancelled) return
      if (!error) {
        const list = (data || []).map(({ member_count, ...c }) => ({ ...c, memberCount: Number(member_count) }))
        setAllPublic(list)
        writeCache(user?.id, 'publicCommunitiesFull', list)
      }
      setLoadingPublic(false)
    })
    return () => { cancelled = true }
  }, [user?.id])

  // Eigene offene Anfragen laden, damit "Angefragt" statt "Anfrage senden"
  // angezeigt wird – auch nach einem Reload der Seite.
  const requestIdsKey = allPublic.filter(c => c.join_mode === 'request').map(c => c.id).join(',')
  useEffect(() => {
    if (!user || !requestIdsKey) return
    supabase
      .from('community_join_requests')
      .select('community_id')
      .eq('user_id', user.id)
      .eq('status', 'pending')
      .in('community_id', requestIdsKey.split(','))
      .then(({ data }) => { if (data) setRequestedIds(new Set(data.map(r => r.community_id))) })
  }, [user?.id, requestIdsKey])

  async function handleJoinPublic(community) {
    setJoiningId(community.id)
    try {
      if (community.join_mode === 'request') {
        // Anfrage mit optionalem Text → Chat der Community (RPC im Sheet)
        setRequestTarget(community)
        return
      }
      const { error } = await supabase
        .from('community_members')
        .insert({ community_id: community.id, user_id: user.id, role: 'member' })
      if (error) throw error
      showToast(t('Willkommen in {name}!', { name: community.name }))
      navigate(`/community/${community.id}`)
    } catch {
      showToast(t('Fehler beim Beitreten'), 'error')
    } finally {
      setJoiningId(null)
    }
  }

  return (
    <div>
      <div style={{ display: 'flex', gap: 10, marginBottom: 24 }}>
        <button onClick={onCreateOpen} style={{ flex: 1, padding: '12px 0', borderRadius: 12, border: 'none', backgroundColor: 'var(--color-warm-1)', color: 'var(--color-bg)', fontFamily: 'Lora, serif', fontSize: 14, fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
          <Plus size={15} />{' '}{t('Erstellen')}</button>
        <button onClick={onJoinOpen} style={{ flex: 1, padding: '12px 0', borderRadius: 12, border: '1.5px solid var(--color-warm-3)', backgroundColor: 'transparent', color: 'var(--color-warm-1)', fontFamily: 'Lora, serif', fontSize: 14, fontWeight: 500, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
          <Hash size={15} />{' '}{t('Per Code')}</button>
      </div>

      {/* Meine Communities */}
      <p style={sectionLabel}>{t('Meine Communities ({length})', { length: myCommunities.length })}</p>
      {loading && <div style={skeleton} />}
      {!loading && myCommunities.length === 0 && (
        <p style={{ ...mutedText, textAlign: 'center', padding: '16px 0 24px', lineHeight: 1.6 }}>{t('Du bist noch in keiner Community.')}</p>
      )}
      {!loading && myCommunities.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 12 }}>
          {myCommunities.map(c => (
            <CommunityCard
              key={c.id}
              community={c}
              members={previews[c.id] || []}
              variant="member"
              onOpen={() => navigate(`/community/${c.id}`)}
            />
          ))}
        </div>
      )}

      {/* Öffentliche Communities entdecken */}
      <div style={{ marginTop: 28 }}>
        <p style={sectionLabel}>
          <Compass size={11} style={{ display: 'inline', marginRight: 4, verticalAlign: 'middle' }} />{t('Entdecken')}</p>
        {loadingPublic && <div style={skeleton} />}
        {!loadingPublic && publicCommunities.length === 0 && (
          <p style={{ ...mutedText, textAlign: 'center', padding: '12px 0' }}>{t('Keine öffentlichen Communities verfügbar.')}</p>
        )}
        {publicCommunities.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 12 }}>
            {publicCommunities.map(c => (
              <CommunityCard
                key={c.id}
                community={c}
                members={previews[c.id] || []}
                variant="discover"
                onOpen={() => navigate(`/community/${c.id}`)}
                onJoin={handleJoinPublic}
                joining={joiningId === c.id}
                requested={requestedIds.has(c.id)}
              />
            ))}
          </div>
        )}
      </div>
      {requestTarget && (
        <RequestJoinSheet
          community={requestTarget}
          onClose={() => setRequestTarget(null)}
          onSent={id => setRequestedIds(prev => new Set(prev).add(id))}
        />
      )}
    </div>
  )
}

// ─── ChatsTab ────────────────────────────────────────────────
function ChatsAvatar({ name, size = 40, isChristian, avatarUrl }) {
  const initials = (name || '?').trim().split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase()
  if (avatarUrl) {
    return (
      <img src={avatarUrl} alt={name} width={size} height={size} loading="lazy" decoding="async" style={{ width: size, height: size, borderRadius: '50%', objectFit: 'cover', flexShrink: 0, border: '1.5px solid var(--color-warm-3)' }} onError={e => { e.target.style.display = 'none' }} />
    )
  }
  return (
    <div style={{
      width: size, height: size, borderRadius: '50%', flexShrink: 0,
      backgroundColor: isChristian ? 'var(--color-accent)' : 'var(--color-warm-1)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      color: 'var(--color-bg)', fontFamily: 'Lora, serif', fontSize: size * 0.32, fontWeight: 700,
    }}>{initials}</div>
  )
}

function ChatsTab() {
  const { t } = useT()
  const navigate = useNavigate()
  const { directChats, communityChats, activityChats, loading, startDirectChat } = useConversations()
  const { friends } = useFriendships()
  const [query, setQuery] = useState('')
  const [showNewChat, setShowNewChat] = useState(false)
  const [starting, setStarting] = useState(false)
  const [friendQuery, setFriendQuery] = useState('')

  function timeAgo(isoString) {
    if (!isoString) return ''
    const now = new Date()
    const date = new Date(isoString)
    const diffMs = now - date
    const diffMin = Math.floor(diffMs / 60000)
    const diffHrs = Math.floor(diffMs / 3600000)
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
    const yesterday = new Date(today.getTime() - 86400000)
    const msgDate = new Date(date.getFullYear(), date.getMonth(), date.getDate())
    if (diffMin < 1) return tr('gerade')
    if (diffMin < 60) return tr('vor {n} Min.', { n: diffMin })
    if (diffHrs < 24 && msgDate.getTime() === today.getTime()) return tr('vor {n} Std.', { n: diffHrs })
    if (msgDate.getTime() === yesterday.getTime()) return tr('gestern')
    return date.toLocaleDateString(getLocale(), { day: 'numeric', month: 'short' })
  }

  function lastMessagePreview(msg) {
    if (!msg) return ''
    if (msg.is_deleted) return tr('(Nachricht gelöscht)')
    if (msg.type === 'prayer_request') return tr('🙏 Gebetsanliegen')
    if (msg.type === 'bible_verse') return tr('📖 Bibelvers')
    return msg.text || ''
  }

  const filterConvs = (list) =>
    list.filter(conv => {
      const name = conv.type === 'direct'
        ? (conv.otherUser?.full_name || conv.otherUser?.username || '')
        : conv.type === 'community'
          ? (conv.community?.name || '')
          : (conv.activity?.title || '')
      return name.toLowerCase().includes(query.toLowerCase())
    })

  const filteredDirect = filterConvs(directChats)
  const filteredCommunity = filterConvs(communityChats)
  const filteredActivity = filterConvs(activityChats)
  const hasAny = directChats.length > 0 || communityChats.length > 0 || activityChats.length > 0

  async function handleSelectFriend(friendId) {
    setShowNewChat(false)
    if (!friendId) return
    setStarting(true)
    try {
      const convId = await startDirectChat(friendId)
      if (convId) navigate(`/chat/${convId}`)
    } catch (e) {
      console.error('Fehler beim Starten des Chats:', e)
    } finally {
      setStarting(false)
    }
  }

  const filteredFriends = friends.filter(f => {
    const name = f.otherUser?.full_name || f.otherUser?.username || ''
    return name.toLowerCase().includes(friendQuery.toLowerCase())
  })

  return (
    <div style={{ paddingBottom: 20 }}>
      {/* Search */}
      <div style={{ position: 'relative', marginBottom: 16 }}>
        <Search size={15} color="var(--color-text-light)" style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)' }} />
        <input
          type="text"
          value={query}
          onChange={e => setQuery(e.target.value)}
          placeholder={t('Geschwister oder Community suchen...')}
          style={{ width: '100%', padding: '10px 12px 10px 36px', borderRadius: 12, border: '1.5px solid var(--color-warm-3)', backgroundColor: 'var(--color-white)', fontFamily: 'Lora, serif', fontSize: 14, color: 'var(--color-text)', display: 'block' }}
        />
      </div>

      {loading && (
        <div>
          {[1,2,3].map(i => (
            <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 0', borderBottom: '1px solid var(--color-warm-3)' }}>
              <div style={{ width: 40, height: 40, borderRadius: '50%', backgroundColor: 'var(--color-warm-4)', animation: 'pulse 1.5s ease-in-out infinite', flexShrink: 0 }} />
              <div style={{ flex: 1 }}>
                <div style={{ height: 14, borderRadius: 7, backgroundColor: 'var(--color-warm-4)', animation: 'pulse 1.5s ease-in-out infinite', marginBottom: 6, width: '60%' }} />
                <div style={{ height: 12, borderRadius: 6, backgroundColor: 'var(--color-warm-4)', animation: 'pulse 1.5s ease-in-out infinite', width: '80%' }} />
              </div>
            </div>
          ))}
        </div>
      )}

      {!loading && !hasAny && (
        <div style={{ textAlign: 'center', padding: '40px 20px' }}>
          <MessageCircle size={40} color="var(--color-warm-3)" style={{ marginBottom: 12 }} />
          <p style={{ fontFamily: 'Lora, serif', fontSize: 14, color: 'var(--color-text-muted)', fontStyle: 'italic', lineHeight: 1.6 }}>{t('Noch keine Nachrichten. Starte ein Gespräch! 💬')}</p>
        </div>
      )}

      {!loading && filteredDirect.length > 0 && (
        <div style={{ marginBottom: 8 }}>
          <p style={sectionLabel}>{t('Direktnachrichten')}</p>
          {filteredDirect.map(conv => {
            const isDirect = conv.type === 'direct'
            const name = isDirect ? (conv.otherUser?.full_name || conv.otherUser?.username || tr('Unbekannt')) : (conv.community?.name || tr('Community'))
            const preview = lastMessagePreview(conv.lastMessage)
            const time = timeAgo(conv.lastMessage?.created_at)
            return (
              <button key={conv.id} onClick={() => navigate(`/chat/${conv.id}`)} style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%', padding: '12px 0', border: 'none', background: 'none', cursor: 'pointer', borderBottom: '1px solid var(--color-warm-3)', textAlign: 'left', position: 'relative' }}>
                <ChatsAvatar name={name} size={40} isChristian={isDirect ? conv.otherUser?.is_christian : false} avatarUrl={isDirect ? conv.otherUser?.avatar_url : null} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 2 }}>
                    <p style={{ fontFamily: 'Lora, serif', fontSize: 14, fontWeight: conv.unread ? 700 : 600, color: 'var(--color-text)', margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1, marginRight: 8 }}>{name}</p>
                    <span style={{ fontFamily: 'Lora, serif', fontSize: 11, color: conv.unread ? 'var(--color-accent-dark)' : 'var(--color-text-light)', fontWeight: conv.unread ? 700 : 400, flexShrink: 0 }}>{time}</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <p style={{ fontFamily: 'Lora, serif', fontSize: 13, color: conv.unread ? 'var(--color-text)' : 'var(--color-text-light)', margin: 0, flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: conv.unread ? 500 : 400 }}>
                      {preview || t('Noch keine Nachrichten')}
                    </p>
                    {conv.unread && <UnreadDot />}
                  </div>
                </div>
              </button>
            )
          })}
        </div>
      )}

      {!loading && filteredCommunity.length > 0 && (
        <div style={{ marginBottom: 8 }}>
          <p style={sectionLabel}>{t('Community Chats')}</p>
          {filteredCommunity.map(conv => {
            const name = conv.community?.name || tr('Community')
            const preview = lastMessagePreview(conv.lastMessage)
            const time = timeAgo(conv.lastMessage?.created_at)
            return (
              <button key={conv.id} onClick={() => navigate(conv.community?.id ? `/community/${conv.community.id}?tab=chat` : `/chat/${conv.id}`)} style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%', padding: '12px 0', border: 'none', background: 'none', cursor: 'pointer', borderBottom: '1px solid var(--color-warm-3)', textAlign: 'left', position: 'relative' }}>
                <ChatsAvatar name={name} size={40} isChristian={false} avatarUrl={null} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 2 }}>
                    <p style={{ fontFamily: 'Lora, serif', fontSize: 14, fontWeight: conv.unread ? 700 : 600, color: 'var(--color-text)', margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1, marginRight: 8 }}>{name}</p>
                    <span style={{ fontFamily: 'Lora, serif', fontSize: 11, color: conv.unread ? 'var(--color-accent-dark)' : 'var(--color-text-light)', fontWeight: conv.unread ? 700 : 400, flexShrink: 0 }}>{time}</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <p style={{ fontFamily: 'Lora, serif', fontSize: 13, color: conv.unread ? 'var(--color-text)' : 'var(--color-text-light)', margin: 0, flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: conv.unread ? 500 : 400 }}>
                      {preview || t('Noch keine Nachrichten')}
                    </p>
                    {conv.unread && <UnreadDot />}
                  </div>
                </div>
              </button>
            )
          })}
        </div>
      )}

      {!loading && filteredActivity.length > 0 && (
        <div style={{ marginBottom: 8 }}>
          <p style={sectionLabel}>{t('Aktivitäten')}</p>
          {filteredActivity.map(conv => {
            const name = conv.activity?.title || tr('Aktivität')
            const emoji = conv.activity?.activity_emoji || '📍'
            const subLabel = conv.activity?.activity_type || ''
            const preview = lastMessagePreview(conv.lastMessage)
            const time = timeAgo(conv.lastMessage?.created_at)
            return (
              <button key={conv.id} onClick={() => navigate(`/chat/${conv.id}`)} style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%', padding: '12px 0', border: 'none', background: 'none', cursor: 'pointer', borderBottom: '1px solid var(--color-warm-3)', textAlign: 'left', position: 'relative' }}>
                <div style={{ width: 40, height: 40, borderRadius: '50%', backgroundColor: 'var(--color-warm-4)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 22, flexShrink: 0 }}>
                  {emoji}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 2 }}>
                    <p style={{ fontFamily: 'Lora, serif', fontSize: 14, fontWeight: conv.unread ? 700 : 600, color: 'var(--color-text)', margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1, marginRight: 8 }}>{name}</p>
                    <span style={{ fontFamily: 'Lora, serif', fontSize: 11, color: conv.unread ? 'var(--color-accent-dark)' : 'var(--color-text-light)', fontWeight: conv.unread ? 700 : 400, flexShrink: 0 }}>{time}</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <p style={{ fontFamily: 'Lora, serif', fontSize: 13, color: conv.unread ? 'var(--color-text)' : 'var(--color-text-light)', margin: 0, flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: conv.unread ? 500 : 400 }}>
                      {preview || (subLabel ? t('Aktivität · {subLabel}', { subLabel }) : t('Noch keine Nachrichten'))}
                    </p>
                    {conv.unread && <UnreadDot />}
                  </div>
                </div>
              </button>
            )
          })}
        </div>
      )}

      {/* FAB neue Nachricht */}
      <button
        onClick={() => setShowNewChat(true)}
        disabled={starting}
        aria-label={t('Neue Nachricht')}
        style={{ position: 'fixed', bottom: 'calc(var(--bottom-nav-h, 64px) + 16px)', right: 16, width: 48, height: 48, borderRadius: '50%', backgroundColor: 'var(--color-accent)', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 4px 16px rgba(90,200,250,0.45)', zIndex: 10, color: '#fff' }}
      >
        <Plus size={24} />
      </button>

      {showNewChat && (
        <>
          <div onClick={() => setShowNewChat(false)} style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(58,46,36,0.35)', zIndex: 40 }} />
          <div style={{ position: 'fixed', bottom: 0, left: '50%', transform: 'translateX(-50%)', width: '100%', maxWidth: 480, backgroundColor: 'var(--color-white)', borderRadius: '20px 20px 0 0', zIndex: 50, padding: '16px 20px 0', animation: 'sheetSlideUp 0.3s ease-out', maxHeight: '70vh', display: 'flex', flexDirection: 'column' }}>
            <SheetHandle onClose={() => setShowNewChat(false)} margin="0 auto 16px" />
            <h3 style={{ fontFamily: 'Lora, serif', fontSize: 18, fontWeight: 600, color: 'var(--color-text)', marginBottom: 14 }}>{t('Neue Nachricht')}</h3>
            <div style={{ position: 'relative', marginBottom: 14 }}>
              <Search size={14} color="var(--color-text-light)" style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)' }} />
              <input type="text" value={friendQuery} onChange={e => setFriendQuery(e.target.value)} placeholder={t('Geschwister suchen…')} style={{ width: '100%', padding: '10px 12px 10px 32px', borderRadius: 10, border: '1.5px solid var(--color-warm-3)', backgroundColor: 'var(--color-bg)', fontFamily: 'Lora, serif', fontSize: 14, color: 'var(--color-text)', display: 'block' }} />
            </div>
            <div style={{ overflowY: 'auto', flex: 1, paddingBottom: 'calc(88px + env(safe-area-inset-bottom, 0px))' }}>
              {filteredFriends.length === 0 && (
                <p style={{ fontFamily: 'Lora, serif', fontSize: 13, color: 'var(--color-text-light)', fontStyle: 'italic', textAlign: 'center', padding: '20px 0' }}>{t('Keine Geschwister gefunden.')}</p>
              )}
              {filteredFriends.map(f => {
                const other = f.otherUser
                return (
                  <button key={f.id} onClick={() => handleSelectFriend(other?.id)} style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%', padding: '10px 0', border: 'none', background: 'none', cursor: 'pointer', borderBottom: '1px solid var(--color-warm-3)', textAlign: 'left' }}>
                    <ChatsAvatar name={other?.full_name || other?.username} size={38} isChristian={other?.is_christian} avatarUrl={other?.avatar_url} />
                    <div style={{ minWidth: 0 }}>
                      <p style={{ fontFamily: 'Lora, serif', fontSize: 14, fontWeight: 600, color: 'var(--color-text)', margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {other?.full_name || other?.username || '…'}
                      </p>
                      <p style={{ fontFamily: 'Lora, serif', fontSize: 12, color: 'var(--color-text-muted)', margin: 0 }}>
                        @{other?.username}
                      </p>
                    </div>
                  </button>
                )
              })}
            </div>
          </div>
        </>
      )}
    </div>
  )
}

// Ungelesen-Punkt am rechten Rand, unter der Uhrzeit
function UnreadDot() {
  const { t } = useT()
  return <span role="img" aria-label={t('Ungelesen')} style={{ width: 10, height: 10, borderRadius: '50%', flexShrink: 0, backgroundColor: 'var(--color-accent)' }} />
}

// ─── Feed helpers ───────────────────────────────────────────
const TYPE_CONFIG = {
  text:      { icon: MessageSquare, get label() { return tr('Gedanke') },    bg: 'var(--color-warm-4)',   border: 'var(--color-warm-3)' },
  bible:     { icon: BookOpen,      get label() { return tr('Bibelstelle') }, bg: 'rgba(196,151,74,0.08)', border: 'rgba(196,151,74,0.3)' },
  testimony: { icon: HandHeart,     get label() { return tr('Zeugnis') },    bg: 'rgba(74,103,65,0.07)',  border: 'rgba(74,103,65,0.25)' },
  question:  { icon: HelpCircle,    get label() { return tr('Frage') },      bg: 'rgba(59,130,246,0.06)', border: 'rgba(59,130,246,0.25)' },
  photo:     { icon: Image,         get label() { return tr('Foto') },       bg: 'var(--color-warm-4)',   border: 'var(--color-warm-3)' },
}

const FILTER_OPTIONS = [
  { key: 'all',       get label() { return tr('🌐 Alle') } },
  { key: 'bible',     get label() { return tr('📖 Bibelstellen') } },
  { key: 'testimony', get label() { return tr('🙌 Zeugnisse') } },
  { key: 'question',  get label() { return tr('❓ Fragen') } },
]

function timeAgoFeed(iso) {
  const d = new Date(iso)
  const now = new Date()
  const diff = Math.floor((now - d) / 60000)
  if (diff < 1) return tr('Gerade eben')
  if (diff < 60) return tr('vor {n} Min.', { n: diff })
  const h = Math.floor(diff / 60)
  if (h < 24) return tr('vor {n} Std.', { n: h })
  const days = Math.floor(h / 24)
  if (days === 1) return tr('gestern')
  if (days < 7) return tr('vor {n} Tagen', { n: days })
  return d.toLocaleDateString(getLocale(), { day: 'numeric', month: 'short' })
}

function FeedAvatar({ profile, size = 36 }) {
  const name = profile?.full_name || profile?.username || '?'
  const initials = name.trim().split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase()
  return (
    <div style={{
      width: size, height: size, borderRadius: '50%', flexShrink: 0,
      backgroundColor: profile?.is_christian ? 'var(--color-accent)' : 'var(--color-warm-1)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      color: 'var(--color-bg)', fontFamily: 'Lora, serif', fontSize: size * 0.32, fontWeight: 700,
      overflow: 'hidden',
    }}>
      {profile?.avatar_url
        ? <img src={profile.avatar_url} alt={name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
        : initials}
    </div>
  )
}

// ─── Post Card ───────────────────────────────────────────────
export function PostCard({ post, currentUserId, onReact, onDelete, onClick, onRepost, onBookmark, onBookmarkSaved, onShare, threadLineAfter }) {
  const { t } = useT()
  const navigate = useNavigate()
  const [showMenu, setShowMenu] = useState(false)
  const postMenuBtnRef = useRef(null)
  const { isAppAdmin } = useIsAppAdmin()
  const [showModeration, setShowModeration] = useState(false)
  const [showSaveSheet, setShowSaveSheet] = useState(false)
  const { isBlocked } = useBlocks()
  const moderationDeleted = useModerationDeleted('feed_post', post.id)
  const cfg = TYPE_CONFIG[post.type] || TYPE_CONFIG.text
  const TypeIcon = cfg.icon
  // Klares Kategorie-Badge aus dem echten category-Feld (Frage, Bibelstelle, …)
  const catCfg = FEED_CATEGORIES.find(c => c.key === post.category)
  const isOwn = post.author_id === currentUserId
  const author = post.profiles

  const liked = (post.reactions || []).some(r => r.type === 'heart' && r.user_id === currentUserId)
  const likeCount = (post.reactions || []).filter(r => r.type === 'heart').length
  const reposted = (post.reposts || []).some(r => r.user_id === currentUserId)
  const repostCount = (post.reposts || []).length

  const [expanded, setExpanded] = useState(false)
  const bodyLong = post.body && post.body.length > 240
  const displayBody = bodyLong && !expanded ? post.body.slice(0, 240) + '…' : post.body

  // Nach dem Blockieren sofort ausblenden (serverseitig filtert ab dem
  // nächsten Laden ohnehin RLS)
  if (!isOwn && isBlocked(post.author_id)) return null
  if (moderationDeleted) return null

  return (
    <FeedCardFrame threadLineAfter={threadLineAfter}>
      <div style={{ padding: '10px 16px 0' }}>
        <ModerationHiddenNotice contentType="feed_post" contentId={post.id} hiddenAt={post.moderation_hidden_at} />
      </div>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 16px 8px' }}>
        <button onClick={() => navigate(`/user/${post.author_id}`)} style={{ border: 'none', background: 'none', padding: 0, cursor: 'pointer' }}>
          <FeedAvatar profile={author} />
        </button>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <span style={{ fontFamily: 'Lora, serif', fontSize: 13, fontWeight: 700, color: 'var(--color-text)' }}>
              {author?.full_name || author?.username || t('Geschwister')}
            </span>
            {author?.is_christian && (
              <span style={{ fontSize: 9, fontWeight: 700, padding: '1px 6px', borderRadius: 20, backgroundColor: 'var(--color-accent-light)', color: 'var(--color-accent-dark)', fontFamily: 'Lora, serif', letterSpacing: 0.3 }}>{t('Geschwister')}</span>
            )}
          </div>
          <span style={{ fontFamily: 'Lora, serif', fontSize: 11, color: 'var(--color-text-light)' }}>
            {timeAgoFeed(post.created_at)}
          </span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
          {catCfg ? (
            <span style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11, fontFamily: 'Lora, serif', fontWeight: 700, color: 'var(--color-accent-dark)', padding: '3px 10px', borderRadius: 20, backgroundColor: 'var(--color-accent-light)', border: '1px solid var(--color-accent)', whiteSpace: 'nowrap' }}>
              <span style={{ fontSize: 13 }}>{catCfg.emoji}</span> {catCfg.label}
            </span>
          ) : (
            <span style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11, fontFamily: 'Lora, serif', fontWeight: 700, color: 'var(--color-text-secondary)', padding: '3px 10px', borderRadius: 20, backgroundColor: 'var(--color-warm-4)', border: '1px solid var(--color-warm-3)', whiteSpace: 'nowrap' }}>
              <TypeIcon size={11} /> {cfg.label}
            </span>
          )}
          {!isOwn && (
            <>
              <button ref={postMenuBtnRef} onClick={() => setShowMenu(v => !v)} aria-label={t('Optionen')} style={{ border: 'none', background: 'none', cursor: 'pointer', padding: 4, color: 'var(--color-text-light)', display: 'flex' }}>
                <MoreHorizontal size={16} />
              </button>
              {showMenu && (
                <AnchoredMenu anchorRef={postMenuBtnRef} onClose={() => setShowMenu(false)} minWidth={220}>
                  <button onClick={() => { setShowMenu(false); setShowModeration(true) }} style={{ ...anchoredMenuItemStyle, color: 'var(--color-error)' }}>{t('Melden / Blockieren')}</button>
                  {isAppAdmin && (
                    <AdminContentMenuItems
                      contentType="feed_post"
                      contentId={post.id}
                      hiddenAt={post.moderation_hidden_at}
                      onClose={() => setShowMenu(false)}
                      onDone={() => { /* parent may refetch */ }}
                    />
                  )}
                  {post.is_public !== false && (
                    <AdminHighlightMenuItem kind="post" refId={post.id} label={post.title || post.body} onClose={() => setShowMenu(false)} />
                  )}
                </AnchoredMenu>
              )}
            </>
          )}
          {showModeration && (
            <ModerationSheet
              contentType="feed_post"
              contentId={post.id}
              authorId={post.author_id}
              authorName={author?.full_name || author?.username}
              onClose={() => setShowModeration(false)}
            />
          )}
          {isOwn && (
            <>
              <button ref={postMenuBtnRef} onClick={() => setShowMenu(v => !v)} style={{ border: 'none', background: 'none', cursor: 'pointer', padding: 4, color: 'var(--color-text-light)', display: 'flex' }}>
                <MoreHorizontal size={16} />
              </button>
              {showMenu && (
                <AnchoredMenu anchorRef={postMenuBtnRef} onClose={() => setShowMenu(false)} minWidth={130}>
                  {post.is_public !== false && (
                    <AdminHighlightMenuItem kind="post" refId={post.id} label={post.title || post.body} onClose={() => setShowMenu(false)} />
                  )}
                  <button
                    onClick={() => { setShowMenu(false); onDelete?.(post.id) }}
                    style={{ ...anchoredMenuItemStyle, color: '#C0392B' }}
                  >
                    <Trash2 size={14} />{' '}{t('Löschen')}</button>
                </AnchoredMenu>
              )}
            </>
          )}
        </div>
      </div>

      {/* Content – links auf Höhe des Namens eingerückt (Avatar-Spalte bleibt für die Linie frei) */}
      <div onClick={() => onClick(post)} style={{ padding: `0 16px 10px ${CONTENT_INSET}px`, cursor: 'pointer' }}>
        {post.title && (
          <p style={{ fontFamily: 'Lora, serif', fontSize: 15, fontWeight: 700, color: 'var(--color-text)', margin: '0 0 6px' }}>{post.title}</p>
        )}

        {verseBlocks(post).map(att => (
          <BibleReferenceChip key={att.referenceLabel} attachment={att} variant="block" openAsSheet />
        ))}

        {post.media_url && (
              <div style={{ marginBottom: 8 }} onClick={e => e.stopPropagation()}>
                <MediaPlayer src={post.media_url} kind={post.media_type} duration={post.media_duration} maxWidth={420} />
              </div>
            )}

            {post.type === 'photo' && post.photo_url && (
          <ZoomImage src={post.photo_url} loading="lazy" decoding="async" style={{ width: '100%', maxHeight: 420, objectFit: 'contain', backgroundColor: 'var(--color-bg-secondary)', borderRadius: 10, marginBottom: 8, display: 'block' }} />
        )}

        <Translatable text={post.body}>
          {shown => (
            <p style={{ fontFamily: 'Lora, serif', color: 'var(--color-text)', margin: 0, lineHeight: 1.6, fontSize: post.type === 'question' ? 15 : 14, overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' }}>
              <VerseInlineText text={shown === post.body ? displayBody : (bodyLong && !expanded ? shown.slice(0, 240) + '…' : shown)} attachments={versesFromRow(post)} />
            </p>
          )}
        </Translatable>
        {bodyLong && (
          <button
            onClick={e => { e.stopPropagation(); setExpanded(v => !v) }}
            style={{ border: 'none', background: 'none', cursor: 'pointer', fontFamily: 'Lora, serif', fontSize: 12, color: 'var(--color-warm-1)', padding: '4px 0 0', fontWeight: 600 }}
          >
            {expanded ? t('Weniger lesen') : t('Mehr lesen')}
          </button>
        )}
      </div>

      {/* Engagement */}
      <PostEngagementBar
        commentCount={post.commentCount}
        onComment={() => onClick(post)}
        reposted={reposted}
        repostCount={repostCount}
        onRepost={() => onRepost?.(post.id)}
        liked={liked}
        likeCount={likeCount}
        onLike={() => onReact(post.id, 'heart')}
        bookmarked={post.bookmarked}
        bookmarkCount={post.bookmark_count}
        onBookmark={() => {
          if (post.bookmarked) onBookmark?.(post.id)
          else setShowSaveSheet(true)
        }}
        onShare={() => onShare?.(post)}
      />

      {showSaveSheet && (
        <SavePostSheet
          postId={post.id}
          onClose={() => setShowSaveSheet(false)}
          onSaved={() => onBookmarkSaved?.(post.id)}
        />
      )}
    </FeedCardFrame>
  )
}

// ─── FeedTab ─────────────────────────────────────────────────
function FeedTab() {
  const { t } = useT()
  const { user } = useAuth()
  const navigate = useNavigate()
  const { showToast } = useToast()
  const { posts, loading, loadMore, hasMore, createPost, deletePost, reactToPost, toggleRepost, removeBookmark, markBookmarked } = useFeed('all')
  const loaderRef = useRef(null)
  const [showComposer, setShowComposer] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [showFilters, setShowFilters] = useState(false)
  const [activeCategories, setActiveCategories] = useState([])
  const [dateFilter, setDateFilter] = useState(EMPTY_DATE_FILTER)
  const [searchParams, setSearchParams] = useSearchParams()
  const [sharePost, setSharePost] = useState(null)

  // Kollabierender Header beim Scrollen (rAF + Sperre gegen Flackern)
  const rootRef = useRef(null)
  const fabHidden = useHideOnScroll(rootRef)

  // Direkt den Composer öffnen, wenn man vom Profil "+ Beitrag" kommt
  useEffect(() => {
    if (searchParams.get('compose') === '1') {
      setShowComposer(true)
      searchParams.delete('compose')
      setSearchParams(searchParams, { replace: true })
    }
  }, [searchParams, setSearchParams])

  // Infinite scroll via IntersectionObserver
  useEffect(() => {
    if (!loaderRef.current) return
    const obs = new IntersectionObserver(entries => { if (entries[0].isIntersecting) loadMore() }, { threshold: 0.1 })
    obs.observe(loaderRef.current)
    return () => obs.disconnect()
  }, [loadMore])

  async function handleCreate(data) {
    const res = await createPost(data)
    if (res) showToast(t('Post geteilt 🙌'))
    else showToast(t('Fehler beim Posten'), 'error')
  }

  async function handleDelete(postId) {
    if (!window.confirm(t('Post wirklich löschen?'))) return
    await deletePost(postId)
    showToast(t('Post gelöscht'), 'info')
  }

  function toggleCategory(key) {
    setActiveCategories(prev => prev.includes(key) ? prev.filter(c => c !== key) : [...prev, key])
  }

  const dateActive = isDateFilterActive(dateFilter)
  const q = searchQuery.trim().toLowerCase()
  const filteredPosts = posts.filter(p => {
    if (activeCategories.length > 0 && !activeCategories.includes(p.category)) return false
    if (!matchesDateFilter(p.created_at, dateFilter)) return false
    if (!q) return true
    const haystack = [
      p.title || '',
      p.body || '',
      p.bible_reference || '',
      p.bible_verse || '',
      p.profiles?.full_name || '',
      p.profiles?.username || '',
    ].join(' ').toLowerCase()
    return haystack.includes(q)
  })

  const filterFacetCount = activeCategories.length + (dateActive ? 1 : 0)
  const hasActiveFilter = filterFacetCount > 0 || q.length > 0

  return (
    <div ref={rootRef} style={{ position: 'relative' }}>
      {/* Sticky-Header */}
      <div style={{ position: 'sticky', top: 0, zIndex: 30, backgroundColor: 'var(--color-bg)' }}>
      {/* Search + filter – immer sichtbar, auch beim Runterscrollen */}
      <div style={{
        backgroundColor: 'var(--color-bg)',
        padding: '12px 16px 8px',
        borderBottom: '1px solid var(--color-border)',
      }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', justifyContent: 'flex-end' }}>
          <ExpandableSearch value={searchQuery} onChange={setSearchQuery} placeholder={t('Post suchen…')} />
          <button
            onClick={() => setShowFilters(v => !v)}
            aria-label={t('Filter')}
            style={{
              position: 'relative',
              width: 40, height: 40, borderRadius: 12, flexShrink: 0,
              border: `1.5px solid ${showFilters || filterFacetCount ? 'var(--color-accent)' : 'var(--color-border)'}`,
              backgroundColor: showFilters || filterFacetCount ? 'rgba(90,200,250,0.12)' : 'var(--color-bg-secondary)',
              color: showFilters || filterFacetCount ? 'var(--color-accent-dark)' : 'var(--color-text-secondary)',
              cursor: 'pointer',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}
          >
            <SlidersHorizontal size={17} />
            {filterFacetCount > 0 && (
              <span style={{
                position: 'absolute', top: -4, right: -4,
                minWidth: 16, height: 16, padding: '0 4px', borderRadius: 8,
                backgroundColor: 'var(--color-accent)', color: '#fff',
                fontSize: 10, fontWeight: 700,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                border: '1.5px solid var(--color-bg)',
              }}>
                {filterFacetCount}
              </span>
            )}
          </button>
          <button
            onClick={() => navigate('/feed/saved')}
            aria-label={t('Gespeicherte Beiträge')}
            style={{
              width: 40, height: 40, borderRadius: 12, flexShrink: 0,
              border: '1.5px solid var(--color-border)',
              backgroundColor: 'var(--color-bg-secondary)',
              color: 'var(--color-text-secondary)',
              cursor: 'pointer',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}
          >
            <Bookmark size={17} />
          </button>
        </div>

        {showFilters && (
          <div style={{ paddingTop: 10 }}>
            {/* Zeitraum */}
            <div style={{ marginBottom: 14 }}>
              <DateFilterControl value={dateFilter} onChange={setDateFilter} />
            </div>

            {/* Kategorien */}
            <p style={{ fontSize: 11, fontWeight: 700, color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: 0.5, margin: '0 0 6px' }}>{t('Kategorien')}</p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {FEED_CATEGORIES.map(c => {
                const active = activeCategories.includes(c.key)
                return (
                  <button
                    key={c.key}
                    onClick={() => toggleCategory(c.key)}
                    style={{
                      padding: '6px 11px', borderRadius: 999,
                      border: `1.5px solid ${active ? 'var(--color-accent)' : 'var(--color-border)'}`,
                      backgroundColor: active ? 'rgba(74,103,65,0.12)' : 'var(--color-bg-secondary)',
                      color: active ? 'var(--color-accent-dark)' : 'var(--color-text-secondary)',
                      fontSize: 12, fontWeight: 600, cursor: 'pointer',
                      display: 'flex', alignItems: 'center', gap: 5,
                    }}
                  >
                    <span>{c.emoji}</span>
                    <span>{c.label}</span>
                  </button>
                )
              })}
              {activeCategories.length > 0 && (
                <button
                  onClick={() => setActiveCategories([])}
                  style={{
                    padding: '6px 11px', borderRadius: 999,
                    border: '1.5px solid var(--color-border)',
                    backgroundColor: 'transparent', color: 'var(--color-text-muted)',
                    fontSize: 12, fontWeight: 600, cursor: 'pointer',
                  }}
                >{t('Zurücksetzen')}</button>
              )}
            </div>

            {filterFacetCount > 0 && (
              <button
                onClick={() => { setActiveCategories([]); setDateFilter(EMPTY_DATE_FILTER) }}
                style={{
                  marginTop: 14, padding: '7px 14px', borderRadius: 999,
                  border: '1.5px solid var(--color-border)',
                  backgroundColor: 'transparent', color: 'var(--color-text-muted)',
                  fontSize: 12, fontWeight: 700, cursor: 'pointer',
                }}
              >{t('Alle Filter zurücksetzen')}</button>
            )}
          </div>
        )}
      </div>

      </div>{/* /Sticky-Header */}

      <div>
      {/* Loading skeleton */}
      {loading && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: '14px 16px 0' }}>
          {[0,1,2].map(i => (
            <div key={i} style={{ height: 140, borderRadius: 16, backgroundColor: 'var(--color-warm-4)', animation: 'pulse 1.5s ease-in-out infinite' }} />
          ))}
        </div>
      )}

      {/* Posts */}
      {!loading && filteredPosts.length === 0 && posts.length === 0 && (
        <div style={{ textAlign: 'center', padding: '40px 20px' }}>
          <p style={{ fontSize: 32, margin: '0 0 10px' }}>🌱</p>
          <p style={{ fontFamily: 'Lora, serif', fontSize: 14, color: 'var(--color-text-muted)', fontStyle: 'italic', lineHeight: 1.6, margin: 0 }}>{t('Noch keine Posts. Sei die Erste, die etwas teilt!')}</p>
        </div>
      )}

      {!loading && filteredPosts.length === 0 && posts.length > 0 && hasActiveFilter && (
        <div style={{ textAlign: 'center', padding: '40px 20px' }}>
          <p style={{ fontSize: 28, margin: '0 0 10px' }}>🔍</p>
          <p style={{ fontFamily: 'Lora, serif', fontSize: 14, color: 'var(--color-text-muted)', fontStyle: 'italic', lineHeight: 1.6, margin: 0 }}>{t('Keine Posts gefunden. Versuche andere Filter.')}</p>
        </div>
      )}

      {!loading && filteredPosts.length > 0 && (
        <div>
          {filteredPosts.map(post => (
            <PostCard
              key={post.id}
              post={post}
              currentUserId={user?.id}
              onReact={reactToPost}
              onDelete={handleDelete}
              onClick={p => navigate(`/feed/post/${p.id}`)}
              onRepost={toggleRepost}
              onBookmark={removeBookmark}
              onBookmarkSaved={markBookmarked}
              onShare={setSharePost}
            />
          ))}
        </div>
      )}

      {/* Infinite scroll sentinel */}
      {!loading && hasMore && <div ref={loaderRef} style={{ height: 40 }} />}
      {!loading && !hasMore && posts.length > 0 && (
        <p style={{ fontSize: 12, color: 'var(--color-text-tertiary)', textAlign: 'center', padding: '12px 0' }}>{t('Keine weiteren Posts.')}</p>
      )}
      </div>

      {/* FAB – neuen Beitrag erstellen */}
      <button
        onClick={() => setShowComposer(true)}
        aria-label={t('Neuen Beitrag erstellen')}
        style={{
          position: 'fixed',
          bottom: 'calc(var(--bottom-nav-h, 64px) + 16px)',
          right: 16,
          transform: fabHidden ? 'translateY(calc(100% + 24px))' : 'none',
          opacity: fabHidden ? 0 : 1,
          pointerEvents: fabHidden ? 'none' : 'auto',
          transition: 'transform 0.22s ease, opacity 0.22s ease',
          width: 48,
          height: 48,
          borderRadius: '50%',
          backgroundColor: 'var(--color-accent)',
          color: '#fff',
          border: 'none',
          cursor: 'pointer',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: 24,
          lineHeight: 1,
          boxShadow: '0 4px 16px rgba(0,0,0,0.18)',
          zIndex: 40,
        }}
      >
        +
      </button>

      {showComposer && (
        <FeedPostSheet
          onClose={() => setShowComposer(false)}
          onSubmit={async (data) => {
            setShowComposer(false)
            await handleCreate(data)
          }}
        />
      )}

      {sharePost && (
        <ShareSheet post={sharePost} onClose={() => setSharePost(null)} />
      )}
    </div>
  )
}

// ─── Gebete ⇄ Feed (Wisch-Pager) ─────────────────────────────
const PrayersPane = lazy(() => import('./Prayers'))
const PRAYER_FEED_TABS = [
  { key: 'feed',    get label() { return tr('Feed') },   icon: Newspaper, target: '/friends?tab=feed' },
  { key: 'prayers', get label() { return tr('Gebete') }, icon: HandHeart, target: '/prayers' },
]

function PrayerFeedPager() {
  const navigate = useNavigate()
  const location = useLocation()
  const rootRef = useRef(null)
  const index = location.pathname === '/prayers' ? 1 : 0
  const newCounts = useNewCounts(PRAYER_FEED_TABS[index].key)
  const tabs = PRAYER_FEED_TABS.map(t => ({ ...t, badge: newCounts[t.key] }))

  function go(i) {
    if (i !== index) navigate(PRAYER_FEED_TABS[i].target, { replace: true })
  }

  return (
    <div ref={rootRef} className="h-full flex flex-col bg-bg page-col">
      <AppHeader />
      <div style={{ flexShrink: 0, padding: '10px 16px', borderBottom: '1px solid var(--color-border)', backgroundColor: 'var(--color-bg)' }}>
        <SegmentedTabs
          tabs={tabs}
          hint
          active={PRAYER_FEED_TABS[index].key}
          onSelect={key => go(PRAYER_FEED_TABS.findIndex(t => t.key === key))}
          synced
        />
      </div>
      <div className="flex-1 min-h-0">
        <SwipePager
          count={2}
          index={index}
          onIndexChange={go}
          syncRef={rootRef}
          paneClassName="mobile-nav-padding"
          renderPane={i => i === 1
            ? <Suspense fallback={null}><PrayersPane /></Suspense>
            : <FeedTab />}
        />
      </div>
    </div>
  )
}

// ─── FriendsView (Main) ──────────────────────────────────────
export default function FriendsView() {
  const { t } = useT()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const location = useLocation()
  // Eigene Route /chats → Chats als eigenständige Seite (nicht unter „For You").
  const tabParam = location.pathname === '/chats' ? 'chats' : searchParams.get('tab')
  const activeTab = ['chats', 'friends', 'communities'].includes(tabParam) ? tabParam : 'feed'
  const [showCreate, setShowCreate] = useState(false)
  const [showJoin, setShowJoin] = useState(false)
  const [showNotifications, setShowNotifications] = useState(false)

  if (isPrayerFeedRoute(location.pathname, location.search)) return <PrayerFeedPager />

  const headerTitle = activeTab === 'chats' ? tr('Chats') : activeTab === 'communities' ? tr('Communities') : tr('Geschwister')

  return (
    <div className="bg-bg min-h-full pb-24 md:pb-10 page-col">
      {activeTab !== 'feed' && (
        <div className="bg-bg border-b border-warm-3 px-4 sticky top-0 z-10 flex items-center gap-2" style={{ paddingTop: 16, paddingBottom: 14 }}>
          {(activeTab === 'friends' || activeTab === 'chats') && (
            <button
              onClick={() => navigate(-1)}
              aria-label={t('Zurück')}
              style={{ width: 32, height: 32, marginLeft: -6, border: 'none', background: 'none', cursor: 'pointer', color: 'var(--color-text)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}
            >
              <ArrowLeft size={22} />
            </button>
          )}
          <h2 className="text-[22px] font-bold text-dark m-0">
            {headerTitle}
          </h2>
        </div>
      )}

      <div style={activeTab === 'feed' ? { padding: 0 } : { padding: '20px 16px' }}>
        {activeTab === 'feed' && <FeedTab />}
        {activeTab === 'friends' && <FriendsTab />}
        {activeTab === 'communities' && <CommunitiesTab onCreateOpen={() => setShowCreate(true)} onJoinOpen={() => setShowJoin(true)} />}
        {activeTab === 'chats' && <ChatsTab />}
      </div>

      {showCreate && <CreateCommunitySheet onClose={() => setShowCreate(false)} />}
      {showJoin && <JoinCommunityModal onClose={() => setShowJoin(false)} />}
      {showNotifications && <NotificationsSheet onClose={() => setShowNotifications(false)} />}

      <style>{'\n        @keyframes pulse { 0%,100%{opacity:1} 50%{opacity:.5} }\n        @keyframes sheetSlideUp { from{transform:translateX(-50%) translateY(100%)} to{transform:translateX(-50%) translateY(0)} }\n      '}</style>
    </div>
  )
}

// ─── Styles ──────────────────────────────────────────────────
const personRow = { display: 'flex', alignItems: 'center', gap: 12, padding: '10px 0', borderBottom: '1px solid var(--color-warm-3)' }
const nameText = { fontFamily: 'Lora, serif', fontSize: 14, fontWeight: 600, color: 'var(--color-text)', margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }
const usernameText = { fontFamily: 'Lora, serif', fontSize: 12, color: 'var(--color-text-muted)', margin: 0 }
const sectionLabel = { fontFamily: 'Lora, serif', fontSize: 12, fontWeight: 600, color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: 10 }
const mutedText = { fontFamily: 'Lora, serif', fontSize: 13, color: 'var(--color-text-light)', fontStyle: 'italic' }
const connectBtn = { padding: '6px 12px', borderRadius: 8, border: 'none', backgroundColor: 'var(--color-warm-1)', color: 'var(--color-bg)', fontFamily: 'Lora, serif', fontSize: 12, fontWeight: 500, cursor: 'pointer', flexShrink: 0 }
const pendingBadge = { fontFamily: 'Lora, serif', fontSize: 11, color: 'var(--color-text-muted)', fontStyle: 'italic', flexShrink: 0 }
const friendsBadge = { fontFamily: 'Lora, serif', fontSize: 11, color: 'var(--color-accent-dark)', fontWeight: 600, flexShrink: 0 }
const actionBtn = { width: 32, height: 32, borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }
const skeleton = { height: 56, borderRadius: 12, backgroundColor: 'var(--color-warm-4)', animation: 'pulse 1.5s ease-in-out infinite' }
const backdrop = { position: 'fixed', inset: 0, backgroundColor: 'rgba(58,46,36,0.35)', zIndex: 40 }
const bottomSheet = { position: 'fixed', bottom: 0, left: '50%', transform: 'translateX(-50%)', width: '100%', maxWidth: 480, backgroundColor: 'var(--color-white)', borderRadius: '20px 20px 0 0', zIndex: 50, padding: '16px 20px 48px', animation: 'sheetSlideUp 0.3s ease-out' }
const sheetTitleStyle = { fontFamily: 'Lora, serif', fontSize: 20, fontWeight: 600, color: 'var(--color-text)', marginBottom: 16 }
const lbl = { display: 'block', fontFamily: 'Lora, serif', fontSize: 12, fontWeight: 500, color: 'var(--color-text-muted)', marginBottom: 6 }
const inp = { width: '100%', padding: '11px 13px', borderRadius: 12, border: '1.5px solid var(--color-warm-3)', backgroundColor: 'var(--color-bg)', fontFamily: 'Lora, serif', fontSize: 14, color: 'var(--color-text)', display: 'block' }
