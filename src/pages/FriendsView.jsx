import { useState, useRef, useEffect, useMemo, lazy } from 'react'
import { useNavigate, useSearchParams, useLocation } from 'react-router-dom'
import { Plus, Hash, Check, X, MoreVertical, MessageCircle, Globe } from 'lucide-react'
import { useAuth } from '../hooks/useAuth'
import { useFriendships } from '../hooks/useFriendships'
import { useCommunities } from '../hooks/useCommunities'
import { useCommunityMembersPreview } from '../hooks/useCommunityMembersPreview'
import CommunityCard from '../components/community/CommunityCard'
import MutualAvatars from '../components/common/MutualAvatars'
import { fetchMutualFriendsMap } from '../lib/mutualFriends'
import { Compass } from 'lucide-react'
import { useToast } from '../context/ToastContext'
import { supabase } from '../lib/supabase'
import { readCache, writeCache } from '../lib/swrCache'
import { withoutHidden } from '../lib/hiddenFields'
import ChatList from '../components/chat/ChatList'
import PageHeader from '../components/layout/PageHeader'
import SearchField from '../components/common/SearchField'
import { CreateCommunitySheet, JoinCommunityModal, RequestJoinSheet } from '../components/community/CommunitySheets'
import AnchoredMenu from '../components/common/AnchoredMenu'
import { profilePreviewState } from '../lib/profilePreview'
import { useT, tr } from '../i18n'
import { useRefresh, useRefreshTick } from '../lib/pullRefresh'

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
      color: 'var(--color-bg)', fontFamily: 'var(--font-ui)', fontSize: size * 0.32, fontWeight: 700,
    }}>{initials}</div>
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
  useRefresh(() => user && Promise.all([loadMyCity(), loadAllProfiles()]))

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
    // Eigene Angaben über die RPC lesen, sie enthält auch ausgeblendete
    const { data } = await supabase.rpc('get_my_profile').maybeSingle()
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
      .not('show_city', 'is', false)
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
      .select('id, username, full_name, is_christian, avatar_url, city, country, church_name, show_city, show_church')
      .neq('id', user.id)
    if (error || !data) return
    const visible = data.map(withoutHidden)
    setAllProfiles(visible)
    writeCache(user.id, 'siblingsProfiles', visible)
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
          border: 'none', backgroundColor: 'var(--color-accent)', color: 'var(--color-on-accent)',
          fontFamily: 'var(--font-ui)', fontSize: 14, fontWeight: 600, cursor: 'pointer',
        }}
      >
        <Globe size={17} />{' '}{t('Auf der Map suchen')}</button>

      {/* Suchfeld */}
      <div style={{ marginBottom: 12 }}><SearchField value={query} onChange={handleQuery} placeholder={t('Name oder Username suchen…')} /></div>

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
            style={{ flexShrink: 0, padding: '6px 12px', borderRadius: 20, border: `1.5px solid ${(f.key === null && !hasAnyFilter) || activeFilter === f.key || (f.key === 'city' && cityFilter) || (f.key === 'country' && countryFilter) || (f.key === 'church' && churchFilter) ? 'var(--color-accent)' : 'var(--color-warm-3)'}`, backgroundColor: (f.key === null && !hasAnyFilter) || (f.key === 'city' && cityFilter) || (f.key === 'country' && countryFilter) || (f.key === 'church' && churchFilter) ? 'rgba(90,200,250,0.1)' : 'transparent', color: (f.key === null && !hasAnyFilter) || activeFilter === f.key || (f.key === 'city' && cityFilter) || (f.key === 'country' && countryFilter) || (f.key === 'church' && churchFilter) ? 'var(--color-warm-1)' : 'var(--color-text-muted)', fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: 500, cursor: 'pointer', whiteSpace: 'nowrap' }}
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
            style={{ width: '100%', padding: '10px 12px', borderRadius: 12, border: '1.5px solid var(--color-warm-1)', backgroundColor: 'var(--color-white)', fontFamily: 'var(--font-ui)', fontSize: 14, color: 'var(--color-text)', display: 'block' }}
          />
        </div>
      )}
      {activeFilter === 'country' && (
        <div style={{ marginBottom: 16 }}>
          <select
            autoFocus
            value={countryFilter}
            onChange={e => { setCountryFilter(e.target.value); setActiveFilter(null) }}
            style={{ width: '100%', padding: '10px 12px', borderRadius: 12, border: '1.5px solid var(--color-warm-1)', backgroundColor: 'var(--color-white)', fontFamily: 'var(--font-ui)', fontSize: 14, color: 'var(--color-text)', display: 'block' }}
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
            style={{ width: '100%', padding: '10px 12px', borderRadius: 12, border: '1.5px solid var(--color-warm-1)', backgroundColor: 'var(--color-white)', fontFamily: 'var(--font-ui)', fontSize: 14, color: 'var(--color-text)', display: 'block' }}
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
                <p style={{ fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: 600, color: 'var(--color-text)', margin: 0, maxWidth: 72, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {(p.full_name || p.username || '').split(' ')[0]}
                </p>
                <p style={{ fontFamily: 'var(--font-ui)', fontSize: 11, color: p.daysUntil === 0 ? '#F9A825' : 'var(--color-text-muted)', margin: 0, fontWeight: p.daysUntil === 0 ? 700 : 400 }}>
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
                <p style={{ fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: 600, color: 'var(--color-text)', margin: 0, maxWidth: 72, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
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
                <button onClick={() => handleAccept(f.id)} style={{ ...actionBtn, backgroundColor: 'var(--color-accent)', color: 'var(--color-on-accent)', border: 'none' }}>
                  <Check size={14} />
                </button>
                <button onClick={() => handleDecline(f.id)} style={{ ...actionBtn, backgroundColor: 'transparent', color: 'var(--color-error)', border: '1px solid #E8C0B8' }}>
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
                  <button onClick={() => { setOpenMenu(null); handleRemove(f.id) }} style={{ ...anchoredMenuItemStyle, color: 'var(--color-error)' }}>{t('Verbindung entfernen')}</button>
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

  const tick = useRefreshTick()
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
  }, [user?.id, tick])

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
  }, [user?.id, requestIdsKey, tick])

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
        <button onClick={onCreateOpen} style={{ flex: 1, padding: '12px 0', borderRadius: 12, border: 'none', backgroundColor: 'var(--color-accent)', color: 'var(--color-on-accent)', fontFamily: 'var(--font-ui)', fontSize: 14, fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
          <Plus size={15} />{' '}{t('Erstellen')}</button>
        <button onClick={onJoinOpen} style={{ flex: 1, padding: '12px 0', borderRadius: 12, border: '1.5px solid var(--color-warm-3)', backgroundColor: 'transparent', color: 'var(--color-warm-1)', fontFamily: 'var(--font-ui)', fontSize: 14, fontWeight: 500, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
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

// ─── FriendsView (Main) ──────────────────────────────────────
// Nachrichten (/chats), Geschwister und Communities (/friends?tab=…). Der Feed selbst liegt
// in pages/ForYou (Zuordnung: lib/prayerFeedRoute).
export default function FriendsView() {
  useT()
  const [searchParams] = useSearchParams()
  const location = useLocation()
  const activeTab = location.pathname === '/chats' ? 'chats' : searchParams.get('tab')
  const [showCreate, setShowCreate] = useState(false)
  const [showJoin, setShowJoin] = useState(false)

  const headerTitle = activeTab === 'chats' ? tr('Nachrichten') : activeTab === 'communities' ? tr('Communities') : tr('Geschwister')

  return (
    <div className="bg-bg min-h-full pb-24 md:pb-10 page-col">
      <PageHeader title={headerTitle} />

      <div style={{ padding: '14px 16px' }}>
        {activeTab === 'friends' && <FriendsTab />}
        {activeTab === 'communities' && <CommunitiesTab onCreateOpen={() => setShowCreate(true)} onJoinOpen={() => setShowJoin(true)} />}
        {activeTab === 'chats' && <ChatList />}
      </div>

      {showCreate && <CreateCommunitySheet onClose={() => setShowCreate(false)} />}
      {showJoin && <JoinCommunityModal onClose={() => setShowJoin(false)} />}

      <style>{'\n        @keyframes pulse { 0%,100%{opacity:1} 50%{opacity:.5} }\n        @keyframes sheetSlideUp { from{transform:translateX(-50%) translateY(100%)} to{transform:translateX(-50%) translateY(0)} }\n      '}</style>
    </div>
  )
}

// ─── Styles ──────────────────────────────────────────────────
const personRow = { display: 'flex', alignItems: 'center', gap: 12, padding: '10px 0', borderBottom: '1px solid var(--color-warm-3)' }
const nameText = { fontFamily: 'var(--font-ui)', fontSize: 14, fontWeight: 600, color: 'var(--color-text)', margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }
const usernameText = { fontFamily: 'var(--font-ui)', fontSize: 12, color: 'var(--color-text-muted)', margin: 0 }
const sectionLabel = { fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: 600, color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: 10 }
const mutedText = { fontFamily: 'var(--font-ui)', fontSize: 13, color: 'var(--color-text-light)' }
const connectBtn = { padding: '6px 12px', borderRadius: 8, border: 'none', backgroundColor: 'var(--color-accent)', color: 'var(--color-on-accent)', fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: 500, cursor: 'pointer', flexShrink: 0 }
const pendingBadge = { fontFamily: 'var(--font-ui)', fontSize: 11, color: 'var(--color-text-muted)', flexShrink: 0 }
const friendsBadge = { fontFamily: 'var(--font-ui)', fontSize: 11, color: 'var(--color-accent-dark)', fontWeight: 600, flexShrink: 0 }
const actionBtn = { width: 32, height: 32, borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }
const skeleton = { height: 56, borderRadius: 12, backgroundColor: 'var(--color-warm-4)', animation: 'pulse 1.5s ease-in-out infinite' }
