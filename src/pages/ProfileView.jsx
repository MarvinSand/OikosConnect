import { useState, useEffect, useRef, lazy, Suspense } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import {
  Settings, QrCode, Camera, MapPin, Map as MapIcon, Newspaper, HandHeart,
  Loader2, Maximize2, X, Repeat2, ScrollText, UserPlus, ChevronRight,
} from 'lucide-react'
import { useAuth } from '../hooks/useAuth'
import { useT } from '../i18n'
import { useProfile } from '../hooks/useProfile'
import { useProfileTabs } from '../hooks/useProfileTabs'
import { useNavCounts } from '../hooks/useNavCounts'
import { useOikosMaps } from '../hooks/useOikosMaps'
import { usePublicMap } from '../hooks/usePublicMap'
import CountBadge from '../components/common/CountBadge'
import ChurchLabel from '../components/common/ChurchLabel'
import SuggestedPeople from '../components/profile/SuggestedPeople'
import StreakRow from '../components/prayer/me/StreakRow'
const QrHubSheet = lazy(() => import('../components/common/QrHubSheet'))
import { useToast } from '../context/ToastContext'
import MapCanvas from '../components/map/MapCanvas'
import MapSettingsSheet from '../components/map/MapSettingsSheet'
import NewMapModal from '../components/map/NewMapModal'
import ProfileListOverlay from '../components/feed/ProfileListOverlay'
const ConnectionsOverlay = lazy(() => import('../components/feed/ConnectionsOverlay'))
import { Avatar, MapsTab, PostsTab, RepostsTab, PrayersTab } from '../components/profile/ProfileTabs'
import { useRefresh } from '../lib/pullRefresh'

// Bekenntnisse ziehen den Bibelstellen-/Editor-Code nach – erst laden, wenn
// der Tab wirklich geöffnet wird.
const CreedsTab = lazy(() => import('../components/profile/CreedsTab'))

// ─── Inline map preview ───────────────────────────────────────
function InlineMapPreview({ ownerId, mapId, onClose, onFullscreen }) {
  const { t } = useT()
  const { people, connections, ownerName, loading } = usePublicMap(ownerId, mapId)

  return (
    <div
      style={{
        position: 'relative',
        height: 320,
        margin: '12px',
        borderRadius: 12,
        border: '1px solid var(--color-border)',
        overflow: 'hidden',
        backgroundColor: 'var(--color-bg-secondary)',
      }}
    >
      {loading ? (
        <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Loader2 size={22} style={{ color: 'var(--color-text-tertiary)', animation: 'spin 1s linear infinite' }} />
        </div>
      ) : (
        <MapCanvas
          userName={ownerName}
          people={people}
          connections={connections}
          readOnly
          ownerDisconnectedIds={new Set(people.filter(p => p.owner_disconnected).map(p => p.id))}
        />
      )}

      {/* Close button (top-right) */}
      <button
        onClick={onClose}
        aria-label={t('Schließen')}
        style={{
          position: 'absolute',
          top: 8,
          right: 8,
          width: 32,
          height: 32,
          borderRadius: '50%',
          backgroundColor: 'var(--color-bg)',
          border: '1px solid var(--color-border)',
          cursor: 'pointer',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: 'var(--color-text)',
        }}
      >
        <X size={16} />
      </button>

      {/* Fullscreen button (bottom-right) */}
      <button
        onClick={onFullscreen}
        aria-label={t('Vollbild')}
        style={{
          position: 'absolute',
          bottom: 8,
          right: 8,
          width: 36,
          height: 36,
          borderRadius: 8,
          backgroundColor: 'var(--color-bg)',
          border: '1px solid var(--color-border)',
          cursor: 'pointer',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: 'var(--color-accent-dark)',
        }}
      >
        <Maximize2 size={18} />
      </button>
    </div>
  )
}

// ─── Main ─────────────────────────────────────────────────────
const PROFILE_TABS = ['maps', 'creeds', 'posts', 'prayers', 'reposts']

export default function ProfileView() {
  const { t } = useT()
  const navigate = useNavigate()
  const { user } = useAuth()
  const { profile, loading: profileLoading, error: profileError, reload: reloadProfile, uploadAvatar, tabSeed } = useProfile({ useCache: true })
  const {
    maps, posts, reposts, prayerRequests, connectionsCount, publicCommunities,
    loading: tabsLoading, reload, likePost, deletePost, toggleRepost, removeBookmark, markBookmarked,
  } = useProfileTabs(user?.id, { seed: tabSeed })
  useRefresh(reloadProfile)
  const { updateMap, deleteMap, createMap } = useOikosMaps({ skipLoad: true })
  const { showToast } = useToast()
  const { requests } = useNavCounts()
  const fileInputRef = useRef(null)
  // Link /profile?tab=creeds (Willkommen-Karte, App-Tour), auch wenn die Seite schon offen ist
  const [searchParams] = useSearchParams()
  const tabParam = searchParams.get('tab')
  const [activeTab, setActiveTab] = useState(PROFILE_TABS.includes(tabParam) ? tabParam : 'maps')
  useEffect(() => { if (PROFILE_TABS.includes(tabParam)) setActiveTab(tabParam) }, [tabParam])
  const [avatarUploading, setAvatarUploading] = useState(false)
  const [settingsMap, setSettingsMap] = useState(null)
  const [showQr, setShowQr] = useState(false)
  const [overlay, setOverlay] = useState(null) // 'siblings' | 'communities' | null
  const [showNewMap, setShowNewMap] = useState(false)

  async function handleAvatarChange(e) {
    const file = e.target.files?.[0]
    if (!file) return
    setAvatarUploading(true)
    try {
      await uploadAvatar(file)
      showToast(t('Profilbild aktualisiert ✓'))
    } catch {
      showToast(t('Fehler beim Hochladen'), 'error')
    } finally {
      setAvatarUploading(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  async function handleDeletePost(postId) {
    if (!window.confirm(t('Post wirklich löschen?'))) return
    await deletePost(postId)
    showToast(t('Post gelöscht'), 'info')
  }

  if (profileLoading) {
    return (
      <div className="bg-bg min-h-full">
        <div style={{ padding: 16 }}>
          <div style={{ height: 140, borderRadius: 12, backgroundColor: 'var(--color-bg-secondary)' }} />
        </div>
      </div>
    )
  }

  if (!profile && profileError) {
    return (
      <div className="bg-bg min-h-full flex flex-col items-center justify-center" style={{ padding: 32, gap: 12, textAlign: 'center' }}>
        <p style={{ fontSize: 15, color: 'var(--color-text)' }}>{t('Profil konnte gerade nicht geladen werden.')}</p>
        <p style={{ fontSize: 13, color: 'var(--color-text-muted)' }}>{t('Bitte prüfe deine Verbindung und versuche es erneut.')}</p>
        <button
          onClick={() => { reloadProfile(); reload?.() }}
          style={{ marginTop: 8, padding: '10px 20px', borderRadius: 999, border: 'none', backgroundColor: 'var(--color-text)', color: 'var(--color-bg)', fontWeight: 600, cursor: 'pointer' }}
        >
          {t('Erneut versuchen')}
        </button>
      </div>
    )
  }

  const cityVisible = profile?.show_city !== false && profile?.city
  const onWorldMap = !!(profile?.show_on_world_map && profile?.latitude != null && profile?.longitude != null)
  const hasCoords = profile?.latitude != null && profile?.longitude != null
  const churchVisible = profile?.show_church !== false && profile?.church_name
  const bioVisible = profile?.show_bio !== false && profile?.bio_text
  const displayName = profile?.full_name || profile?.username || '—'

  return (
    <div
      className="bg-bg min-h-full pb-24 md:pb-10 page-col"
      style={{ position: 'relative' }}
    >
      {/* Header bar */}
      <header
        className="flex items-center justify-between px-4"
        style={{
          height: 52,
          borderBottom: '1px solid var(--color-border)',
          backgroundColor: 'var(--color-bg)',
          position: 'sticky',
          top: 0,
          zIndex: 10,
        }}
      >
        <h2 style={{ fontSize: 17, fontWeight: 700, color: 'var(--color-text)', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          @{profile?.username || '…'}
        </h2>
        <div style={{ display: 'flex', alignItems: 'center' }}>
        <button
          onClick={() => setShowQr(true)}
          aria-label={t('Mein QR-Code')}
          style={{ width: 40, height: 40, border: 'none', background: 'none', cursor: 'pointer', color: 'var(--color-text)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
        >
          <QrCode size={22} />
        </button>
        <button
          onClick={() => navigate('/settings')}
          aria-label={t('Einstellungen')}
          style={{
            width: 40,
            height: 40,
            border: 'none',
            background: 'none',
            cursor: 'pointer',
            color: 'var(--color-text)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Settings size={22} />
        </button>
        </div>
      </header>
      {showQr && (
        <Suspense fallback={null}>
          <QrHubSheet onClose={() => setShowQr(false)} />
        </Suspense>
      )}

      {/* Profile section */}
      <div className="px-4 pt-4 pb-4">
        <div className="flex items-start gap-4">
          {/* Avatar with edit button */}
          <div style={{ position: 'relative' }}>
            <Avatar profile={profile} uploading={avatarUploading} />
            <button
              onClick={() => fileInputRef.current?.click()}
              disabled={avatarUploading}
              aria-label={t('Profilbild ändern')}
              style={{
                position: 'absolute',
                right: -2,
                bottom: -2,
                width: 26,
                height: 26,
                borderRadius: '50%',
                backgroundColor: 'var(--color-accent)',
                color: 'var(--color-on-accent)',
                border: '2px solid var(--color-bg)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
              }}
            >
              <Camera size={12} />
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              style={{ display: 'none' }}
              onChange={handleAvatarChange}
            />
          </div>

          {/* Counts (siblings + communities) */}
          <div className="flex-1 flex items-center justify-center gap-6 min-[360px]:gap-10">
            <button
              onClick={() => setOverlay('siblings')}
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
          {profile?.gender === 'brother' && (
            <span style={{ fontFamily: 'var(--font-ui)', fontSize: 11, fontWeight: 600, padding: '2px 9px', borderRadius: 20, backgroundColor: '#DBEAFE', color: '#1E40AF' }}>
              {t('🙋‍♂️ Bruder in Christus')}
            </span>
          )}
          {profile?.gender === 'sister' && (
            <span style={{ fontFamily: 'var(--font-ui)', fontSize: 11, fontWeight: 600, padding: '2px 9px', borderRadius: 20, backgroundColor: '#FCE7F3', color: '#9D174D' }}>
              {t('🙋‍♀️ Schwester in Christus')}
            </span>
          )}
        </div>
        {profile?.username && (
          <p style={{ marginTop: 1, fontSize: 14, color: 'var(--color-text-secondary)' }}>
            @{profile.username}
          </p>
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
              gap: '4px 12px',
            }}
          >
            {cityVisible && (onWorldMap ? (
              // Ort antippen → Weltkarte zentriert auf den eigenen Standort
              <button
                type="button"
                onClick={() => navigate(`/worldmap?focus=${user.id}`)}
                aria-label={t('Auf der Weltkarte anzeigen')}
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: 4,
                  background: 'none', border: 'none', padding: 0, cursor: 'pointer',
                  font: 'inherit', color: 'var(--color-accent-dark)', textAlign: 'left',
                }}
              >
                <MapPin size={13} /> {profile.city}
              </button>
            ) : hasCoords ? (
              // Standort vorhanden, aber nicht auf der Karte → Sichtbarkeit einstellen
              <button
                type="button"
                onClick={() => navigate('/settings?section=profile&anchor=location')}
                aria-label={t('Sichtbarkeit auf der Weltkarte einstellen')}
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: 4,
                  background: 'none', border: 'none', padding: 0, cursor: 'pointer',
                  font: 'inherit', color: 'var(--color-accent-dark)', textAlign: 'left',
                }}
              >
                <MapPin size={13} /> {profile.city}
              </button>
            ) : (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <MapPin size={13} /> {profile.city}
              </span>
            ))}
            {churchVisible && <ChurchLabel userId={user.id} name={profile.church_name} />}
          </p>
        )}

        {/* Bio */}
        {bioVisible && (
          <p
            style={{
              marginTop: 8,
              fontSize: 14,
              color: 'var(--color-text)',
              whiteSpace: 'pre-wrap',
              lineHeight: 1.5,
            }}
          >
            {profile.bio_text}
          </p>
        )}

        {/* Eigene Gebetsserie → „Mein Gebet“ */}
        <StreakRow style={{ marginTop: 14 }} />

        {/* Offene Geschwister-Anfragen (die Zahl am Profil-Tab der Navigation) */}
        {requests > 0 && (
          <div className="set-group" style={{ marginTop: 14 }}>
            <button type="button" className="set-row" onClick={() => navigate('/friends?tab=friends')} style={{ cursor: 'pointer' }}>
              <span className="set-icon"><UserPlus size={17} /></span>
              <span style={{ flex: 1, fontSize: 15, fontWeight: 600 }}>{t('Geschwister-Anfragen')}</span>
              <CountBadge count={requests} size={20} />
              <ChevronRight size={18} color="var(--color-text-tertiary)" />
            </button>
          </div>
        )}

        <SuggestedPeople />
      </div>

      {/* Category tabs */}
      <div
        data-sticky-top="" data-tour="profile-tabs" className="flex sticky z-10"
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
              onOpen={(m) => navigate(`/map/${m.id}`)}
              onSettings={setSettingsMap}
              onCreateMap={() => setShowNewMap(true)}
            />
          )}
          {activeTab === 'posts' && (
            <PostsTab
              posts={posts}
              currentUserId={user?.id}
              onLike={likePost}
              onDelete={handleDeletePost}
              onRepost={toggleRepost}
              onBookmark={removeBookmark}
              onBookmarkSaved={markBookmarked}
              onCreatePost={() => navigate('/friends?tab=feed&compose=1')}
            />
          )}
          {activeTab === 'reposts' && (
            <RepostsTab
              reposts={reposts}
              userId={user?.id}
              currentUserId={user?.id}
              onLike={likePost}
              onDelete={handleDeletePost}
              onRepost={toggleRepost}
              onBookmark={removeBookmark}
              onBookmarkSaved={markBookmarked}
            />
          )}
          {activeTab === 'prayers' && (
            <PrayersTab
              prayers={prayerRequests}
              profile={profile}
              onChanged={reload}
              onCreatePrayer={() => navigate('/prayers?create=1')}
            />
          )}
          {activeTab === 'creeds' && (
            <Suspense fallback={
              <p style={{ padding: 24, textAlign: 'center', color: 'var(--color-text-tertiary)', fontSize: 13 }}>{t('Lade…')}</p>
            }>
              <CreedsTab />
            </Suspense>
          )}
        </>
      )}

      {settingsMap && (
        <MapSettingsSheet
          map={settingsMap}
          updateMap={updateMap}
          deleteMap={async (id) => { await deleteMap(id); setSettingsMap(null); reload() }}
          onClose={() => { setSettingsMap(null); reload() }}
        />
      )}

      {showNewMap && (
        <NewMapModal
          onClose={() => setShowNewMap(false)}
          onCreate={async (opts) => {
            const newMap = await createMap(opts)
            if (newMap?.id) navigate(`/map/${newMap.id}`)
          }}
        />
      )}

      {overlay === 'siblings' && (
        <Suspense fallback={null}><ConnectionsOverlay onClose={() => setOverlay(null)} /></Suspense>
      )}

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

      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  )
}
