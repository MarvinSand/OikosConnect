import { useState, useEffect, useRef, lazy, Suspense } from 'react'
import { useParams, useNavigate, useSearchParams, useLocation } from 'react-router-dom'
import {
  ArrowLeft, UserCheck, UserPlus, Clock, X, MessageCircle, Bell,
  MapPin, Church, Map as MapIcon, Newspaper, HandHeart, Repeat2, ScrollText, MoreHorizontal, Ban, Share2,
} from 'lucide-react'
import ModerationSheet from '../components/common/ModerationSheet'
import ShareSheet from '../components/common/ShareSheet'
import { profileLink } from '../lib/qrLinks'
import { useBlocks } from '../hooks/useBlocks'
import { supabase } from '../lib/supabase'
import { useAuth } from '../hooks/useAuth'
import { useFriendships } from '../hooks/useFriendships'
import { useToast } from '../context/ToastContext'
import { useNotificationPrefs } from '../hooks/useNotificationPrefs'
import { useProfileTabs } from '../hooks/useProfileTabs'
import { countryToFlag, COUNTRIES } from '../lib/countries'
import { useT, tr, getLang, getLocale } from '../i18n'
import { NOTIFICATION_PREF_FIELDS } from '../lib/notificationPrefFields'
import { Avatar, MapsTab, PostsTab, RepostsTab, PrayersTab } from '../components/profile/ProfileTabs'
import BodyPortal from '../components/common/BodyPortal'
import MutualAvatars from '../components/common/MutualAvatars'
import ProfileListOverlay from '../components/feed/ProfileListOverlay'
import SheetHandle from '../components/common/SheetHandle'

// Für alle eingeloggten Nutzer lesbare Profilspalten (private Felder wie
// Adresse, Koordinaten, Geburtstag, YouVersion-E-Mail sind ausgenommen).
const PUBLIC_PROFILE_COLUMNS = 'id, username, full_name, avatar_url, bio, bio_text, show_bio, is_christian, gender, created_at, map_is_public, discipleship_stage, show_on_world_map, has_location, last_active_at, show_last_active, show_birthday, church_name, show_church, city, show_city, country, youversion_connected, dm_siblings_only'

// Zuletzt geladene fremde Profile (nur öffentliche Spalten) – damit der Kopf
// beim erneuten Öffnen sofort steht, während im Hintergrund aktualisiert wird.
const profileMemCache = new Map()
function readProfileCache(id) {
  if (profileMemCache.has(id)) return profileMemCache.get(id)
  try {
    const raw = sessionStorage.getItem(`oikos_up_${id}`)
    return raw ? JSON.parse(raw) : null
  } catch { return null }
}
function writeProfileCache(id, data) {
  profileMemCache.set(id, data)
  try { sessionStorage.setItem(`oikos_up_${id}`, JSON.stringify(data)) } catch { /* voll/privat */ }
}

const UserCreedsTab = lazy(() => import('../components/profile/UserCreedsTab'))

// ─── Helpers ─────────────────────────────────────────────────
function formatLastActive(ts) {
  if (!ts) return null
  const diff = Date.now() - new Date(ts).getTime()
  const minutes = diff / 60000
  const hours = minutes / 60
  const days = hours / 24
  if (minutes < 60) return tr('Gerade aktiv 🟢')
  if (hours < 24) return tr('Heute aktiv')
  if (days < 2) return tr('Gestern aktiv')
  if (days < 7) return tr('Vor {n} Tagen aktiv', { n: Math.floor(days) })
  return null
}

function isBirthdayToday(birthdayStr) {
  if (!birthdayStr) return false
  const today = new Date()
  const [, m, d] = birthdayStr.split('-')
  return parseInt(m) === today.getMonth() + 1 && parseInt(d) === today.getDate()
}

function formatBirthdayDisplay(dateStr) {
  if (!dateStr) return ''
  const [, month, day] = dateStr.split('-')
  const d = new Date(2000, parseInt(month) - 1, parseInt(day))
  return d.toLocaleDateString(getLocale(), { day: 'numeric', month: 'long' })
}

// ─── UserProfile (Main) ──────────────────────────────────────
export default function UserProfile() {
  const { t } = useT()
  const { id: targetId } = useParams()
  const navigate = useNavigate()
  const location = useLocation()
  const [searchParams, setSearchParams] = useSearchParams()
  const { user } = useAuth()
  const { showToast } = useToast()
  const { getFriendshipStatus, getFriendship, sendRequest, withdrawRequest, acceptRequest } = useFriendships()
  const {
    maps, posts, reposts, prayerRequests, connectionsCount, publicCommunities,
    loading: tabsLoading, bootMeta, reactToPost, toggleRepost, removeBookmark, markBookmarked,
  } = useProfileTabs(targetId)

  // Sofort-Vorschau: Cache oder vom Aufrufer mitgegebene Basisdaten
  // (navigate(`/user/${id}`, { state: { profilePreview } })).
  const initialPreview = () => {
    const cached = targetId ? readProfileCache(targetId) : null
    if (cached) return cached
    const prev = location.state?.profilePreview
    return prev && prev.id === targetId ? prev : null
  }
  const [photoOpen, setPhotoOpen] = useState(false)
  const [profile, setProfile] = useState(initialPreview)
  const [loading, setLoading] = useState(() => !initialPreview())
  const [actionLoading, setActionLoading] = useState(false)
  const [chatLoading, setChatLoading] = useState(false)
  const [showNotifPrefs, setShowNotifPrefs] = useState(false)
  const [activeTab, setActiveTab] = useState('maps')
  const [overlay, setOverlay] = useState(null) // 'communities' | null
  const [showModeration, setShowModeration] = useState(false)
  const [sharing, setSharing] = useState(false)
  const { isBlocked, unblock, loading: blocksLoading } = useBlocks()
  const { prefs: prefsHook, updatePref } = useNotificationPrefs(targetId)
  // Bootstrap-Schnappschuss ist nur der Startwert – eigene Änderungen
  // (prefOverrides) haben Vorrang, sonst bliebe der Schalter stehen.
  const [prefOverrides, setPrefOverrides] = useState({})
  const basePrefs = bootMeta?.notif_prefs
    ? {
        notify_prayer_requests: bootMeta.notif_prefs.notify_prayer_requests ?? true,
        notify_feed_posts: bootMeta.notif_prefs.notify_feed_posts ?? false,
        notify_oikos_entries: bootMeta.notif_prefs.notify_oikos_entries ?? false,
        notify_prayers_for_oikos: bootMeta.notif_prefs.notify_prayers_for_oikos ?? false,
        notify_storyline_entries: bootMeta.notif_prefs.notify_storyline_entries ?? false,
      }
    : prefsHook
  useEffect(() => { setPrefOverrides({}) }, [targetId])
  const prefs = { ...basePrefs, ...prefOverrides }
  function togglePref(field) {
    const value = !prefs[field]
    setPrefOverrides(o => ({ ...o, [field]: value }))
    updatePref(field, value)
  }
  const birthdayBannerKey = `birthday_banner_${targetId}_${new Date().toDateString()}`
  const [bannerDismissed, setBannerDismissed] = useState(() => !!localStorage.getItem(birthdayBannerKey))

  // Deep-link: ?openNotifPrefs=1 → Glocke-Sheet direkt öffnen (aus der
  // Benachrichtigungs-Einstellungsübersicht)
  useEffect(() => {
    if (searchParams.get('openNotifPrefs') !== '1') return
    setShowNotifPrefs(true)
    setSearchParams(prev => { prev.delete('openNotifPrefs'); return prev }, { replace: true })
  }, [searchParams])

  useEffect(() => {
    if (user && targetId === user.id) navigate('/profile', { replace: true })
  }, [user, targetId])

  const targetIdRef = useRef(targetId)
  targetIdRef.current = targetId

  // Header aus Bootstrap (ein RPC mit den Tabs) oder Fallback-Fetch.
  useEffect(() => {
    if (!targetId || !user) return
    // Sofort-Vorschau behalten, bis Daten da sind
    if (tabsLoading && !bootMeta) return
    if (bootMeta?.profile?.id === targetId) {
      const full = bootMeta.profile
      setProfile(full)
      setLoading(false)
      writeProfileCache(targetId, full)
      return
    }
    // Tabs kamen über Fallback ohne bootMeta → separater Header-Fetch
    loadProfile()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetId, user?.id, tabsLoading, bootMeta])

  async function loadProfile() {
    const preview = initialPreview()
    if (preview) { setProfile(preview); setLoading(false) }
    else { setProfile(null); setLoading(true) }
    // Nur öffentliche Spalten fremder Profile; der Geburtstag kommt (nur bei
    // show_birthday) über get_visible_birthdays, Adresse/Koordinaten gar nicht.
    // Beide Requests laufen parallel, der Kopf wartet aber nicht auf den Geburtstag.
    const forId = targetId
    const bdayPromise = (targetId === user?.id
      ? supabase.rpc('get_my_profile')
      : supabase.rpc('get_visible_birthdays', { p_ids: [targetId] })
    ).then(({ data }) => (Array.isArray(data) ? data[0]?.birthday ?? null : null), () => null)
    try {
      const { data: profileData, error } = await supabase
        .from('profiles').select(PUBLIC_PROFILE_COLUMNS).eq('id', targetId).maybeSingle()
      if (forId !== targetIdRef.current) return
      if (error && preview) return // Vorschau behalten statt "nicht gefunden"
      setProfile(profileData ? { ...profileData, birthday: profileMemCache.get(forId)?.birthday ?? null } : null)
      setLoading(false)
      if (!profileData) return
      const birthday = await bdayPromise
      if (forId !== targetIdRef.current) return
      const full = { ...profileData, birthday }
      writeProfileCache(forId, full)
      setProfile(full)
    } finally {
      if (forId === targetIdRef.current) setLoading(false)
    }
  }

  async function handleStartChat() {
    setChatLoading(true)
    try {
      const { data: convId, error } = await supabase.rpc('start_direct_chat', { other_user_id: targetId })
      if (error) throw error
      navigate(`/chat/${convId}`)
    } catch (e) {
      const msg = e?.message || ''
      showToast(
        msg.includes('user_blocked') ? t('Chat nicht möglich – einer von euch hat den anderen blockiert')
          : msg.includes('dm_restricted') ? t('Diese Person nimmt Nachrichten nur von Geschwistern an')
          : t('Fehler beim Öffnen des Chats'),
        'error'
      )
    } finally {
      setChatLoading(false)
    }
  }

  // bootMeta.friendship ist ein Schnappschuss vom Laden der Seite. Nach einer
  // eigenen Aktion (Anfragen/Annehmen/Zurückziehen) gilt der Live-Stand aus
  // useFriendships – sonst blieb der Button z. B. nach „Anfrage gesendet" auf
  // „Anfragen" stehen und ein zweiter Tap schickte die Anfrage erneut.
  const [friendActed, setFriendActed] = useState(false)
  // Gemeinsame Geschwister (RPC, da friendships-RLS nur eigene Zeilen zeigt)
  const [mutual, setMutual] = useState([])
  useEffect(() => {
    setMutual([])
    if (!targetId || targetId === user?.id) return
    let cancelled = false
    supabase.rpc('get_mutual_connections', { p_user: targetId }).then(({ data, error }) => {
      if (!cancelled && !error && data) setMutual(data)
    })
    return () => { cancelled = true }
  }, [targetId, user?.id])
  useEffect(() => { setFriendActed(false) }, [targetId])

  async function handleFriendAction() {
    const status = (!friendActed && bootMeta?.friendship?.status) || getFriendshipStatus(targetId)
    setActionLoading(true)
    try {
      if (status === 'none') {
        await sendRequest(targetId)
        showToast(t('Anfrage gesendet ✓'))
      } else if (status === 'received') {
        const fid = getFriendship(targetId)?.id || bootMeta?.friendship?.id
        if (fid) { await acceptRequest(fid); showToast(t('Verbunden ✓')) }
      } else if (status === 'sent') {
        const fid = getFriendship(targetId)?.id || bootMeta?.friendship?.id
        if (fid) { await withdrawRequest(fid); showToast(t('Anfrage zurückgezogen')) }
      }
      setFriendActed(true)
    } catch (e) {
      showToast(e.message || t('Fehler'), 'error')
    } finally {
      setActionLoading(false)
    }
  }

  const status = (!friendActed && bootMeta?.friendship?.status) || getFriendshipStatus(targetId)
  // Direktnachrichten: standardmäßig an alle, außer die Person erlaubt nur Geschwister
  const canMessage = status === 'friends' || !profile?.dm_siblings_only
  const hasNotifPrefs = prefs.notify_prayer_requests || prefs.notify_feed_posts || prefs.notify_oikos_entries || prefs.notify_prayers_for_oikos || prefs.notify_storyline_entries

  function dismissBanner() {
    localStorage.setItem(birthdayBannerKey, '1')
    setBannerDismissed(true)
  }

  if (loading) {
    return (
      <div className="bg-bg min-h-full">
        <div style={{ padding: 16 }}>
          <div style={{ height: 140, borderRadius: 12, backgroundColor: 'var(--color-bg-secondary)' }} />
        </div>
      </div>
    )
  }

  if (!profile) {
    return (
      <div className="bg-bg min-h-full">
        <header className="flex items-center gap-2 px-4" style={headerBarStyle}>
          <button onClick={() => navigate(-1)} aria-label={t('Zurück')} style={iconBtnStyle}><ArrowLeft size={20} /></button>
          <h2 style={{ fontSize: 17, fontWeight: 700, color: 'var(--color-text)' }}>{t('Nicht gefunden')}</h2>
        </header>
        <p style={{ padding: 24, fontSize: 14, color: 'var(--color-text-tertiary)', textAlign: 'center' }}>
          {t('Dieser Nutzer existiert nicht.')}
        </p>
      </div>
    )
  }

  const displayName = profile.full_name || profile.username || t('Unbekannt')
  const countryObj = COUNTRIES.find(c => c.code === profile.country)
  const flag = countryObj ? countryToFlag(countryObj.code) : ''
  const cityLabel = [profile.city, countryObj?.name].filter(Boolean).join(' · ')
  const cityVisible = profile.show_city !== false && (cityLabel || flag)
  const onWorldMap = !!(profile.show_on_world_map && profile.has_location)
  const churchVisible = profile.show_church !== false && profile.church_name
  const bioVisible = profile.show_bio !== false && (profile.bio_text || profile.bio)
  const bioText = profile.bio_text || profile.bio
  const lastActiveText = profile.show_last_active ? formatLastActive(profile.last_active_at) : null
  const showBirthdayBanner = profile.show_birthday && isBirthdayToday(profile.birthday) && !bannerDismissed

  function FriendButton() {
    if (status === 'friends') return (
      <div style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6, padding: '9px 18px', borderRadius: 10, border: '1px solid var(--color-border)', fontSize: 14, color: 'var(--color-text)', fontWeight: 600 }}>
        <UserCheck size={15} /> {t('Verbunden')}
      </div>
    )
    if (status === 'sent') return (
      <button onClick={handleFriendAction} disabled={actionLoading} style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6, padding: '9px 18px', borderRadius: 10, border: '1px solid var(--color-border)', background: 'none', fontSize: 14, color: 'var(--color-text-secondary)', cursor: 'pointer' }}>
        <Clock size={14} /> {t('Ausstehend')}
      </button>
    )
    if (status === 'received') return (
      <button onClick={handleFriendAction} disabled={actionLoading} style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6, padding: '9px 18px', borderRadius: 10, border: 'none', backgroundColor: 'var(--color-accent)', color: 'var(--color-on-accent)', fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>
        <UserCheck size={15} /> {t('Annehmen')}
      </button>
    )
    return (
      <button onClick={handleFriendAction} disabled={actionLoading} style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6, padding: '9px 18px', borderRadius: 10, border: 'none', backgroundColor: 'var(--color-accent)', color: 'var(--color-on-accent)', fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>
        <UserPlus size={15} /> {actionLoading ? '…' : t('Anfragen')}
      </button>
    )
  }

  return (
    <div
      className="bg-bg min-h-full pb-24 md:pb-10 page-col"
      style={{ position: 'relative' }}
    >
      {/* Header bar */}
      <header className="flex items-center justify-between px-4" style={headerBarStyle}>
        <div className="flex items-center gap-1" style={{ minWidth: 0 }}>
          <button onClick={() => navigate(-1)} aria-label={t('Zurück')} style={iconBtnStyle}>
            <ArrowLeft size={20} />
          </button>
          <h2 style={{ fontSize: 17, fontWeight: 700, color: 'var(--color-text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            @{profile.username || '…'}
          </h2>
        </div>
        <div className="flex items-center">
          <button
            onClick={() => setShowNotifPrefs(true)}
            aria-label={t('Benachrichtigungen')}
            title={t('Benachrichtigungen')}
            style={{ ...iconBtnStyle, position: 'relative', color: hasNotifPrefs ? 'var(--color-accent-dark)' : 'var(--color-text)' }}
          >
            <Bell size={20} />
            {hasNotifPrefs && (
              <div style={{ position: 'absolute', top: 8, right: 8, width: 6, height: 6, borderRadius: '50%', backgroundColor: 'var(--color-accent)' }} />
            )}
          </button>
          <button onClick={() => setSharing(true)} aria-label={t('Profil teilen')} title={t('Profil teilen')} style={iconBtnStyle}>
            <Share2 size={19} />
          </button>
          <button onClick={() => setShowModeration(true)} aria-label={t('Melden oder blockieren')} title={t('Melden oder blockieren')} style={iconBtnStyle}>
            <MoreHorizontal size={20} />
          </button>
        </div>
      </header>

      {sharing && (
        <ShareSheet
          heading={t('Profil teilen')}
          preview={{ title: profile.full_name || profile.username, subtitle: profile.username ? `@${profile.username}` : undefined, image: profile.avatar_url, emoji: '👤' }}
          url={profileLink(targetId)}
          text={`👤 ${profile.full_name || profile.username} – ${t('auf Oikos Connect')}`}
          onClose={() => setSharing(false)}
        />
      )}

      {showModeration && (
        <ModerationSheet
          contentType="user"
          contentId={targetId}
          authorId={targetId}
          authorName={profile.full_name || profile.username}
          onClose={() => setShowModeration(false)}
          onBlocked={() => navigate(-1)}
        />
      )}

      {(blocksLoading && bootMeta ? bootMeta.blocked_by_me : isBlocked(targetId)) && (
        <div style={{ margin: '12px 16px 0', padding: '12px 14px', borderRadius: 12, display: 'flex', alignItems: 'center', gap: 10, backgroundColor: 'var(--color-bg-secondary)', color: 'var(--color-text-secondary)', fontSize: 13 }}>
          <Ban size={16} style={{ flexShrink: 0 }} />
          <span style={{ flex: 1 }}>{t('Du hast diese Person blockiert. Ihr seht gegenseitig keine Inhalte.')}</span>
          <button
            onClick={async () => {
              try { await unblock(targetId); showToast(t('Blockierung aufgehoben')) } catch { showToast(t('Aufheben fehlgeschlagen'), 'error') }
            }}
            style={{ border: 'none', background: 'none', color: 'var(--color-accent-dark)', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}
          >
            {t('Aufheben')}
          </button>
        </div>
      )}

      {/* Geburtstags-Banner */}
      {showBirthdayBanner && (
        <div style={{ margin: '12px 16px 0', padding: '16px', borderRadius: 16, background: 'linear-gradient(135deg, #FFF8E1, #FFECB3)', border: '1.5px solid #F9A825', position: 'relative' }}>
          <button onClick={dismissBanner} aria-label={t('Schließen')} style={{ position: 'absolute', top: 10, right: 10, border: 'none', background: 'none', cursor: 'pointer', color: '#795548', padding: 4 }}>
            <X size={16} />
          </button>
          <p style={{ fontSize: 16, fontWeight: 700, color: '#795548', margin: '0 0 4px' }}>
            {t('🎂 Heute hat {name} Geburtstag!', { name: displayName })}
          </p>
          <p style={{ fontSize: 13, color: '#8D6E63', margin: '0 0 12px' }}>
            {t('Schreib ihm/ihr eine Nachricht')}
          </p>
          {canMessage && (
            <button onClick={handleStartChat} disabled={chatLoading} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 16px', borderRadius: 10, border: 'none', backgroundColor: '#F9A825', color: 'white', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
              <MessageCircle size={14} /> {t('Gratulieren')}
            </button>
          )}
        </div>
      )}

      {photoOpen && profile.avatar_url && (
        <BodyPortal>
          <div
            onClick={() => setPhotoOpen(false)}
            style={{ position: 'fixed', inset: 0, zIndex: 100, background: 'rgba(0,0,0,0.9)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}
          >
            <button
              type="button"
              onClick={() => setPhotoOpen(false)}
              aria-label="Schließen"
              style={{ position: 'absolute', top: 'calc(env(safe-area-inset-top) + 12px)', right: 12, width: 40, height: 40, borderRadius: '50%', background: 'rgba(255,255,255,0.15)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
            >
              <X size={22} />
            </button>
            <img src={profile.avatar_url} alt="" style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain', borderRadius: 12 }} />
          </div>
        </BodyPortal>
      )}

      {/* Profile section */}
      <div className="px-4 pt-4 pb-4">
        <div className="flex items-start gap-4">
          {profile.avatar_url ? (
            <button type="button" onClick={() => setPhotoOpen(true)} aria-label="Profilfoto vergrößern" style={{ borderRadius: '50%', flexShrink: 0 }}>
              <Avatar profile={profile} />
            </button>
          ) : (
            <Avatar profile={profile} />
          )}

          {/* Counts (siblings + communities) */}
          <div className="flex-1 flex items-center justify-center gap-10">
            <button
              onClick={() => navigate(`/user/${targetId}/connections`)}
              className="flex flex-col items-center justify-center"
              style={{ border: 'none', background: 'none', cursor: 'pointer', padding: '8px 4px' }}
            >
              <span style={{ fontSize: 22, fontWeight: 700, color: 'var(--color-text)', lineHeight: 1 }}>
                {connectionsCount}
              </span>
              <span style={{ fontSize: 12, color: 'var(--color-text-secondary)', marginTop: 4 }}>
                {t('Geschwister')}
              </span>
            </button>

            <button
              onClick={() => setOverlay('communities')}
              className="flex flex-col items-center justify-center"
              style={{ border: 'none', background: 'none', cursor: 'pointer', padding: '8px 4px' }}
            >
              <span style={{ fontSize: 22, fontWeight: 700, color: 'var(--color-text)', lineHeight: 1 }}>
                {publicCommunities.length}
              </span>
              <span style={{ fontSize: 12, color: 'var(--color-text-secondary)', marginTop: 4 }}>
                {t('Communities')}
              </span>
            </button>
          </div>
        </div>

        {/* Name + Glaubens-Bezeichnung */}
        <div style={{ marginTop: 14, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 18, fontWeight: 700, color: 'var(--color-text)' }}>
            {displayName}
          </span>
          {profile.gender === 'brother' && (
            <span style={{ fontFamily: 'var(--font-ui)', fontSize: 11, fontWeight: 600, padding: '2px 9px', borderRadius: 20, backgroundColor: '#DBEAFE', color: '#1E40AF' }}>
              {t('🙋‍♂️ Bruder in Christus')}
            </span>
          )}
          {profile.gender === 'sister' && (
            <span style={{ fontFamily: 'var(--font-ui)', fontSize: 11, fontWeight: 600, padding: '2px 9px', borderRadius: 20, backgroundColor: '#FCE7F3', color: '#9D174D' }}>
              {t('🙋‍♀️ Schwester in Christus')}
            </span>
          )}
        </div>
        {profile.username && (
          <p style={{ marginTop: 1, fontSize: 14, color: 'var(--color-text-secondary)' }}>
            @{profile.username}
          </p>
        )}
        {mutual.length > 0 && (
          <button
            type="button"
            onClick={() => navigate(`/user/${targetId}/connections?mutual=1`)}
            style={{ marginTop: 6, border: 'none', background: 'none', padding: 0, cursor: 'pointer', display: 'block' }}
          >
            <MutualAvatars people={mutual} count={mutual.length} size={22} max={3} />
          </button>
        )}

        {/* Location + Church */}
        {(cityVisible || churchVisible) && (
          <p
            style={{
              marginTop: 8,
              fontSize: 13,
              color: 'var(--color-text-secondary)',
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              gap: 6,
            }}
          >
            {cityVisible && (onWorldMap ? (
              // Ort antippen → Weltkarte öffnet genau dieses Profil (?focus=)
              <button
                type="button"
                onClick={() => navigate(`/worldmap?focus=${profile.id}`)}
                aria-label={t('Auf der Weltkarte anzeigen')}
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: 4,
                  background: 'none', border: 'none', padding: 0, cursor: 'pointer',
                  font: 'inherit', color: 'var(--color-accent-dark)',
                }}
              >
                <MapPin size={13} /> {flag && `${flag} `}{cityLabel}
              </button>
            ) : (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <MapPin size={13} /> {flag && `${flag} `}{cityLabel}
              </span>
            ))}
            {cityVisible && churchVisible && <span aria-hidden> · </span>}
            {churchVisible && (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <Church size={13} /> {profile.church_name}
              </span>
            )}
          </p>
        )}

        {/* Birthday + last active */}
        {(profile.show_birthday && profile.birthday || lastActiveText) && (
          <p style={{ marginTop: 6, fontSize: 12, color: 'var(--color-text-tertiary)', display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
            {profile.show_birthday && profile.birthday && (
              <span>🎂 {formatBirthdayDisplay(profile.birthday)}</span>
            )}
            {profile.show_birthday && profile.birthday && lastActiveText && <span aria-hidden> · </span>}
            {lastActiveText && <span>{lastActiveText}</span>}
          </p>
        )}

        {/* Bio */}
        {bioVisible && (
          <p style={{ marginTop: 8, fontSize: 14, color: 'var(--color-text)', whiteSpace: 'pre-wrap', lineHeight: 1.5 }}>
            {bioText}
          </p>
        )}

        {/* Action buttons */}
        <div className="flex items-center gap-2" style={{ marginTop: 14 }}>
          <FriendButton />
          {canMessage && (
            <button
              onClick={handleStartChat}
              disabled={chatLoading}
              style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6, padding: '9px 18px', borderRadius: 10, border: '1px solid var(--color-border)', background: 'none', fontSize: 14, fontWeight: 600, color: 'var(--color-text)', cursor: 'pointer' }}
            >
              <MessageCircle size={15} /> {t('Nachricht')}
            </button>
          )}
        </div>
      </div>

      {/* Category tabs */}
      <div
        className="flex sticky z-10"
        style={{
          top: 52,
          backgroundColor: 'var(--color-bg)',
          borderTop: '1px solid var(--color-border)',
          borderBottom: '1px solid var(--color-border)',
        }}
      >
        {[
          { key: 'maps',    icon: MapIcon,   label: t('OIKOS Map') },
          { key: 'creeds',  icon: ScrollText, label: t('Bekenntnis') },
          { key: 'posts',   icon: Newspaper, label: t('Posts') },
          { key: 'prayers', icon: HandHeart, label: t('Gebete') },
          { key: 'reposts', icon: Repeat2,   label: t('Reposts') },
        ].map(tab => {
          const isActive = activeTab === tab.key
          const Icon = tab.icon
          return (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className="flex-1"
              style={{
                padding: '10px 0 8px',
                border: 'none',
                background: 'none',
                cursor: 'pointer',
                color: isActive ? 'var(--color-accent-dark)' : 'var(--color-text-tertiary)',
                borderBottom: isActive ? '2px solid var(--color-accent)' : '2px solid transparent',
                marginBottom: -1,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 4,
              }}
            >
              <Icon size={20} strokeWidth={isActive ? 2.4 : 2} />
              <span style={{ fontSize: 11, fontWeight: isActive ? 700 : 500 }}>{tab.label}</span>
            </button>
          )
        })}
      </div>

      {/* Tab content */}
      {tabsLoading ? (
        <p style={{ padding: 24, textAlign: 'center', color: 'var(--color-text-tertiary)', fontSize: 13 }}>
          {t('Lade…')}
        </p>
      ) : (
        <>
          {activeTab === 'maps' && (
            <MapsTab
              maps={maps}
              onOpen={(m) => navigate(`/user/${targetId}/map/${m.id}`)}
            />
          )}
          {activeTab === 'posts' && (
            <PostsTab
              posts={posts}
              currentUserId={user?.id}
              onReact={reactToPost}
              onRepost={toggleRepost}
              onBookmark={removeBookmark}
              onBookmarkSaved={markBookmarked}
            />
          )}
          {activeTab === 'reposts' && (
            <RepostsTab
              reposts={reposts}
              currentUserId={user?.id}
              onReact={reactToPost}
              onRepost={toggleRepost}
              onBookmark={removeBookmark}
              onBookmarkSaved={markBookmarked}
            />
          )}
          {activeTab === 'prayers' && <PrayersTab prayers={prayerRequests} profile={profile} />}
          {activeTab === 'creeds' && (
            <Suspense fallback={
              <p style={{ padding: 24, textAlign: 'center', color: 'var(--color-text-tertiary)', fontSize: 13 }}>{t('Lade…')}</p>
            }>
              <UserCreedsTab userId={targetId} displayName={profile?.full_name || profile?.username} />
            </Suspense>
          )}
        </>
      )}

      {/* Communities overlay */}
      {overlay === 'communities' && (
        <ProfileListOverlay
          title={t('Communities ({n})', { n: publicCommunities.length })}
          items={publicCommunities.map(c => ({
            id: c.id,
            title: c.name,
            subtitle: t('Öffentliche Community'),
          }))}
          emptyText={t('In keiner öffentlichen Community')}
          onClose={() => setOverlay(null)}
          onSelect={(it) => {
            setOverlay(null)
            navigate(`/community/${it.id}`)
          }}
        />
      )}

      {/* Notification Preferences Sheet */}
      {showNotifPrefs && (
        <>
          <div onClick={() => setShowNotifPrefs(false)} style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.35)', zIndex: 40 }} />
          <div style={{ position: 'fixed', bottom: 0, left: '50%', transform: 'translateX(-50%)', width: '100%', maxWidth: 480, backgroundColor: 'var(--color-bg)', borderRadius: '20px 20px 0 0', zIndex: 50, padding: '16px 20px calc(88px + env(safe-area-inset-bottom, 0px))' }}>
            <SheetHandle onClose={() => setShowNotifPrefs(false)} margin="0 auto 18px" />
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 20 }}>
              <Bell size={18} color="var(--color-accent)" />
              <h3 style={{ fontSize: 17, fontWeight: 700, color: 'var(--color-text)', margin: 0 }}>
                {t('Benachrichtigungen für {name}', { name: displayName })}
              </h3>
            </div>
            {NOTIFICATION_PREF_FIELDS.map(({ field, label, desc }) => (
              <div key={field} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 0', borderBottom: '1px solid var(--color-border)' }}>
                <div style={{ flex: 1, minWidth: 0, marginRight: 16 }}>
                  <p style={{ fontSize: 14, fontWeight: 600, color: 'var(--color-text)', margin: '0 0 2px' }}>{t(label)}</p>
                  <p style={{ fontSize: 12, color: 'var(--color-text-secondary)', margin: 0 }}>{t(desc)}</p>
                </div>
                <button onClick={() => togglePref(field)} style={{ width: 44, height: 26, borderRadius: 13, border: 'none', backgroundColor: prefs[field] ? 'var(--color-accent)' : 'var(--color-border)', cursor: 'pointer', position: 'relative', transition: 'background-color 0.2s', flexShrink: 0 }}>
                  <div style={{ width: 20, height: 20, borderRadius: '50%', backgroundColor: 'white', position: 'absolute', top: 3, left: prefs[field] ? 21 : 3, transition: 'left 0.2s', boxShadow: '0 1px 3px rgba(0,0,0,0.2)' }} />
                </button>
              </div>
            ))}
            <button onClick={() => setShowNotifPrefs(false)} style={{ width: '100%', padding: '13px 0', borderRadius: 14, border: 'none', marginTop: 20, backgroundColor: 'var(--color-accent)', color: 'var(--color-on-accent)', fontSize: 15, fontWeight: 600, cursor: 'pointer' }}>
              {t('Fertig')}
            </button>
          </div>
        </>
      )}

      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  )
}

// Styles
const headerBarStyle = {
  height: 52,
  borderBottom: '1px solid var(--color-border)',
  backgroundColor: 'var(--color-bg)',
  position: 'sticky',
  top: 0,
  zIndex: 10,
}
const iconBtnStyle = {
  width: 40,
  height: 40,
  border: 'none',
  background: 'none',
  cursor: 'pointer',
  color: 'var(--color-text)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  flexShrink: 0,
}
