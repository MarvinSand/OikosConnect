import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Settings, Lock, Globe, Users as UsersIcon, Home as HomeIcon, Loader2,
} from 'lucide-react'
import PostCard from '../feed/PostCard'
import { usePrayerMarks } from '../../hooks/usePrayerMarks'
import PrayerCardList from '../prayer/PrayerCardList'
import { normalizePrayer, KIND_OIKOS, KIND_PERSONAL } from '../../lib/prayerModel'
import ShareSheet from '../feed/ShareSheet'
import { useAuth } from '../../hooks/useAuth'
import { useT } from '../../i18n'

// ─── Helpers ──────────────────────────────────────────────────
export function getInitials(name) {
  if (!name) return '?'
  return name.trim().split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase()
}

export function Avatar({ profile, size = 80, uploading }) {
  const initials = getInitials(profile?.full_name || profile?.username)
  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: '50%',
        overflow: 'hidden',
        border: '1px solid var(--color-border)',
        backgroundColor: 'var(--color-bg-secondary)',
        color: 'var(--color-text-secondary)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontSize: size * 0.32,
        fontWeight: 700,
        flexShrink: 0,
        position: 'relative',
      }}
    >
      {profile?.avatar_url ? (
        <img src={profile.avatar_url} alt="" width={size} height={size} loading="lazy" decoding="async" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
      ) : (
        initials
      )}
      {uploading && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            backgroundColor: 'rgba(0,0,0,0.4)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Loader2 size={24} color="white" style={{ animation: 'spin 1s linear infinite' }} />
        </div>
      )}
    </div>
  )
}

export function VisibilityIcon({ visibility }) {
  if (visibility === 'private') return <Lock size={12} style={{ color: 'var(--color-text-tertiary)' }} />
  if (visibility === 'public') return <Globe size={12} style={{ color: 'var(--color-text-tertiary)' }} />
  if (visibility === 'all_siblings') return <UsersIcon size={12} style={{ color: 'var(--color-text-tertiary)' }} />
  if (visibility === 'community') return <HomeIcon size={12} style={{ color: 'var(--color-text-tertiary)' }} />
  return null
}

export const VISIBILITY_LABEL = {
  private: 'Privat',
  public: 'Öffentlich',
  all_siblings: 'Geschwister',
  specific_include: 'Geschwister',
  specific_exclude: 'Geschwister',
  community: 'Community',
}

// ─── Maps tab ─────────────────────────────────────────────────
// onOpen(map) is required. onSettings / onCreateMap are optional – when omitted
// (e.g. viewing someone else's profile) the per-map settings button and the
// "Neue Map" tile are hidden, making the tab read-only.
// Wiederverwendbarer Leerzustand mit optionalem Aktions-Button (eigenes Profil)
function TabEmptyState({ emoji, title, subtitle, buttonLabel, onClick }) {
  return (
    <div style={{ textAlign: 'center', padding: '48px 24px' }}>
      <p style={{ fontSize: 38, margin: '0 0 12px' }}>{emoji}</p>
      <p style={{ fontSize: 15, fontWeight: 700, color: 'var(--color-text)', margin: '0 0 6px' }}>{title}</p>
      {subtitle && (
        <p style={{ fontSize: 13, color: 'var(--color-text-secondary)', margin: '0 0 18px', lineHeight: 1.5 }}>{subtitle}</p>
      )}
      {onClick && buttonLabel && (
        <button
          onClick={onClick}
          style={{
            display: 'inline-flex', alignItems: 'center', gap: 6, padding: '11px 20px',
            borderRadius: 999, border: 'none', backgroundColor: 'var(--color-accent)',
            color: 'var(--color-on-accent)', fontSize: 14, fontWeight: 700, cursor: 'pointer',
          }}
        >
          {buttonLabel}
        </button>
      )}
    </div>
  )
}

export function MapsTab({ maps, onOpen, onSettings, onCreateMap }) {
  const { t } = useT()
  if (maps.length === 0) {
    return onCreateMap ? (
      <TabEmptyState
        emoji="🗺"
        title={t('Noch keine Oikos Map')}
        subtitle={t('Erstelle deine erste Oikos Map und halte fest, für wen du betest.')}
        buttonLabel={t('+ Oikos Map erstellen')}
        onClick={onCreateMap}
      />
    ) : (
      <p style={{ textAlign: 'center', padding: '40px 20px', color: 'var(--color-text-tertiary)', fontSize: 14 }}>
        {t('Keine sichtbaren Maps')}
      </p>
    )
  }
  return (
    <div className="py-3">
      <div className="grid grid-cols-2 gap-3 px-3">
        {maps.map(m => (
          <div
            key={m.id}
            style={{
              display: 'flex',
              flexDirection: 'column',
              borderRadius: 12,
              border: '1px solid var(--color-border)',
              backgroundColor: 'var(--color-bg)',
              overflow: 'hidden',
            }}
          >
            <button
              onClick={() => onOpen(m)}
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'flex-start',
                gap: 6,
                padding: '14px 12px 10px',
                border: 'none',
                background: 'none',
                cursor: 'pointer',
                textAlign: 'left',
              }}
            >
              <span style={{ fontSize: 22 }}>🗺</span>
              <p style={{ margin: 0, fontSize: 14, fontWeight: 600, color: 'var(--color-text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '100%' }}>
                {m.name}
              </p>
              <p style={{ margin: 0, fontSize: 12, color: 'var(--color-text-secondary)' }}>
                {m.personCount === 1 ? t('1 Person') : t('{n} Personen', { n: m.personCount || 0 })}
              </p>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11, color: 'var(--color-text-tertiary)' }}>
                <VisibilityIcon visibility={m.visibility} />
                {t(VISIBILITY_LABEL[m.visibility] || 'Privat')}
              </span>
            </button>

            {onSettings && m.kind !== 'siblings' && (
              <button
                onClick={() => onSettings(m)}
                aria-label={t('Map-Einstellungen')}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: '8px 0',
                  background: 'none',
                  border: 'none',
                  borderTop: '1px solid var(--color-border)',
                  cursor: 'pointer',
                  color: 'var(--color-text-secondary)',
                }}
              >
                <Settings size={16} />
              </button>
            )}
          </div>
        ))}

        {/* New map tile (own profile only) */}
        {onCreateMap && (
          <button
            onClick={onCreateMap}
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              borderRadius: 12,
              border: '1.5px dashed var(--color-border)',
              backgroundColor: 'var(--color-bg-secondary)',
              cursor: 'pointer',
              padding: '24px 12px',
              minHeight: 120,
            }}
          >
            <span style={{ fontSize: 24, color: 'var(--color-accent-dark)' }}>+</span>
            <p style={{ margin: 0, fontSize: 13, fontWeight: 600, color: 'var(--color-accent-dark)' }}>
              {t('Neue Map')}
            </p>
          </button>
        )}
      </div>
    </div>
  )
}

// ─── Posts tab ────────────────────────────────────────────────
export function PostsTab({ posts, currentUserId, onLike, onDelete, onRepost, onBookmark, onBookmarkSaved, onCreatePost }) {
  const { t } = useT()
  const navigate = useNavigate()
  const [sharePost, setSharePost] = useState(null)
  if (posts.length === 0) {
    return onCreatePost ? (
      <TabEmptyState
        emoji="📝"
        title={t('Noch keine Posts')}
        subtitle={t('Teile deinen ersten Beitrag mit der Community.')}
        buttonLabel={t('+ Beitrag erstellen')}
        onClick={onCreatePost}
      />
    ) : (
      <p style={{ textAlign: 'center', padding: '40px 20px', color: 'var(--color-text-tertiary)', fontSize: 14 }}>
        {t('Noch keine Posts')}
      </p>
    )
  }
  return (
    <div className="px-3 py-3">
      {posts.map(p => (
        <PostCard
          key={p.id}
          post={p}
          currentUserId={currentUserId}
          onLike={onLike}
          onDelete={onDelete}
          onClick={post => navigate(`/feed/post/${post.id}`)}
          onRepost={onRepost}
          onBookmark={onBookmark}
          onBookmarkSaved={onBookmarkSaved}
          onShare={setSharePost}
        />
      ))}
      {sharePost && (
        <ShareSheet post={sharePost} onClose={() => setSharePost(null)} />
      )}
    </div>
  )
}

// ─── Reposts tab ──────────────────────────────────────────────
export function RepostsTab({ reposts, userId, currentUserId, onLike, onDelete, onRepost, onBookmark, onBookmarkSaved }) {
  const { t } = useT()
  const navigate = useNavigate()
  const [sharePost, setSharePost] = useState(null)
  const { prayers, loading, reload } = usePrayerMarks('repost', userId)
  if (reposts.length === 0 && loading) return null
  if (reposts.length === 0 && prayers.length === 0) {
    return (
      <p style={{ textAlign: 'center', padding: '40px 20px', color: 'var(--color-text-tertiary)', fontSize: 14 }}>
        {t('Noch keine Reposts')}
      </p>
    )
  }
  return (
    <div className="py-3 card-list">
      {prayers.length > 0 && <PrayerCardList prayers={prayers} onChanged={reload} />}
      {reposts.map(p => (
        <PostCard
          key={p.id}
          post={p}
          currentUserId={currentUserId}
          onLike={onLike}
          onDelete={onDelete}
          onClick={post => navigate(`/feed/post/${post.id}`)}
          onRepost={onRepost}
          onBookmark={onBookmark}
          onBookmarkSaved={onBookmarkSaved}
          onShare={setSharePost}
        />
      ))}
      {sharePost && (
        <ShareSheet post={sharePost} onClose={() => setSharePost(null)} />
      )}
    </div>
  )
}

// ─── Prayers tab ──────────────────────────────────────────────
export function PrayersTab({ prayers, profile, onChanged, onCreatePrayer }) {
  const { t } = useT()
  const { user } = useAuth()
  const currentUserId = user?.id
  if (prayers.length === 0) {
    return onCreatePrayer ? (
      <TabEmptyState
        emoji="🙏"
        title={t('Noch keine Gebetsanliegen')}
        subtitle={t('Teile dein erstes Gebetsanliegen mit deinen Geschwistern.')}
        buttonLabel={t('+ Gebetsanliegen erstellen')}
        onClick={onCreatePrayer}
      />
    ) : (
      <p style={{ textAlign: 'center', padding: '40px 20px', color: 'var(--color-text-tertiary)', fontSize: 14 }}>
        {t('Noch keine Gebetsanliegen geteilt')}
      </p>
    )
  }

  // useProfileTabs liefert `source: 'personal' | 'person'` – daraus die
  // gemeinsame Gebets-Form bauen.
  const normalized = prayers.map(p => {
    const n = normalizePrayer(
      { ...p, owner_id: profile?.id, profiles: profile },
      { kind: p.source === 'person' ? KIND_OIKOS : KIND_PERSONAL },
    )
    if (p.source !== 'person') return n
    // Oikos-Gebet: Herkunftszeile „Für <Person> · <Map>“ mit Link zur Map.
    const isOwnMap = profile?.id === currentUserId
    return {
      ...n,
      personName: p.person_name || null,
      mapId: p.map_id || null,
      mapName: p.map_name || null,
      mapOwnerId: profile?.id || null,
      mapOwnerName: isOwnMap ? null : (profile?.full_name || profile?.username || null),
      isOwnMap,
    }
  })

  return (
    <div className="flex flex-col px-3 py-3">
      <PrayerCardList prayers={normalized} onChanged={onChanged} />
    </div>
  )
}
