import { useState, useMemo } from 'react'
import PageHeader from '../components/layout/PageHeader'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import { useSavedPosts } from '../hooks/useSavedPosts'
import { useBookmarkCollections } from '../hooks/useBookmarkCollections'
import { usePrayerMarks } from '../hooks/usePrayerMarks'
import { usePrayerCards } from '../components/prayer/PrayerCardList'
import PostCard from '../components/feed/PostCard'
import ShareSheet from '../components/feed/ShareSheet'
import { useT } from '../i18n'

// Alles Gemerkte: Beiträge und Gebete zusammen, zuletzt Gemerktes zuerst
export default function SavedPostsView() {
  const { t } = useT()
  const navigate = useNavigate()
  const { user } = useAuth()
  const { posts, loading: loadingPosts, removeBookmark, likePost, toggleRepost } = useSavedPosts()
  const { prayers, loading: loadingPrayers, reload } = usePrayerMarks('bookmark', user?.id)
  const cards = usePrayerCards(prayers, { onChanged: reload })
  const loading = loadingPosts || loadingPrayers
  const { collections } = useBookmarkCollections()
  const [sharePost, setSharePost] = useState(null)
  const [activeCollection, setActiveCollection] = useState('all') // 'all' | 'none' | collection id

  const saved = useMemo(() => [...posts.map(post => ({ post })), ...prayers.map(prayer => ({ prayer }))]
    .map(x => ({ ...x, ...(({ markedAt, collectionId }) => ({ markedAt, collectionId }))(x.post || x.prayer) }))
    .sort((a, b) => new Date(b.markedAt) - new Date(a.markedAt)), [posts, prayers])
  const filtered = saved.filter(x => activeCollection === 'all' || (activeCollection === 'none' ? !x.collectionId : x.collectionId === activeCollection))

  const chips = [
    { key: 'all', label: t('Alle') },
    ...collections.map(c => ({ key: c.id, label: c.name })),
    { key: 'none', label: t('Ohne Kategorie') },
  ]

  return (
    <div className="min-h-full bg-bg pb-24 page-col">
      <PageHeader title={t('Gemerkt')}>
        {collections.length > 0 && (
          <div style={{ display: 'flex', gap: 6, overflowX: 'auto', padding: '2px 16px 10px' }} className="hide-scrollbar">
            {chips.map(c => {
              const active = activeCollection === c.key
              return (
                <button
                  key={c.key}
                  onClick={() => setActiveCollection(c.key)}
                  style={{
                    flexShrink: 0, padding: '6px 14px', borderRadius: 20,
                    border: `1.5px solid ${active ? 'var(--color-accent)' : 'var(--color-warm-3)'}`,
                    backgroundColor: active ? 'rgba(90,200,250,0.12)' : 'var(--color-bg-secondary)',
                    color: active ? 'var(--color-accent-dark)' : 'var(--color-text-secondary)',
                    fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: active ? 700 : 500,
                    cursor: 'pointer', whiteSpace: 'nowrap',
                  }}
                >
                  {c.label}
                </button>
              )
            })}
          </div>
        )}
      </PageHeader>

      <div style={{ padding: '16px 0 0' }}>
        {loading && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: '0 16px' }}>
            {[0, 1, 2].map(i => (
              <div key={i} style={{ height: 120, borderRadius: 16, backgroundColor: 'var(--color-bg-secondary)', animation: 'pulse 1.5s ease-in-out infinite' }} />
            ))}
          </div>
        )}

        {!loading && filtered.length === 0 && (
          <div style={{ textAlign: 'center', padding: '48px 20px' }}>
            <p style={{ fontSize: 32, margin: '0 0 10px' }}>🔖</p>
            <p style={{ fontFamily: 'var(--font-ui)', fontSize: 14, color: 'var(--color-text-muted)', lineHeight: 1.6, margin: 0 }}>
              {saved.length === 0 ? t('Noch nichts gemerkt. Tippe bei einem Beitrag oder Gebet auf das Lesezeichen.') : t('Nichts in dieser Kategorie.')}
            </p>
          </div>
        )}

        {!loading && filtered.length > 0 && (
          <div className="card-list">
            {filtered.map(({ post, prayer }) => (prayer ? <div key={prayer.key}>{cards.render(prayer)}</div> : (
              <PostCard
                key={post.id}
                post={post}
                currentUserId={user?.id}
                onLike={likePost}
                onClick={p => navigate(`/feed/post/${p.id}`)}
                onRepost={toggleRepost}
                onBookmark={removeBookmark}
                onShare={setSharePost}
              />
            )))}
          </div>
        )}
      </div>
      {cards.sheets}
      {sharePost && <ShareSheet post={sharePost} onClose={() => setSharePost(null)} />}
    </div>
  )
}
