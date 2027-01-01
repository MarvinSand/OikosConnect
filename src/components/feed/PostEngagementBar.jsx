import { MessageSquare, Repeat2, Heart, Bookmark, Share } from 'lucide-react'
import { CARD_INSET } from './FeedCardFrame'
import { useT } from '../../i18n'
import { haptic } from '../../lib/haptics'

function fmtCount(n) {
  if (!n) return ''
  if (n < 1000) return String(n)
  if (n < 1_000_000) return `${(n / 1000).toFixed(n % 1000 >= 100 ? 1 : 0)}k`
  return `${(n / 1_000_000).toFixed(1)}M`
}

// Leiste unter Beiträgen, Gebeten und Kommentaren: Kommentar · Repost · Herz ·
// Merken · Teilen. Was nicht geht (z. B. Repost bei privaten Gebeten), lässt
// den Handler weg, dann fehlt der Knopf.
export default function PostEngagementBar({
  commentCount = 0,
  onComment,
  reposted = false,
  repostCount = 0,
  onRepost,
  liked = false,
  likeCount = 0,
  onLike,
  bookmarked = false,
  bookmarkCount = 0,
  onBookmark,
  onShare,
  // Linke Einrückung: in Listen fluchtet die Leiste mit dem Text neben dem
  // Avatar, bei fokussierten Beiträgen läuft sie über die volle Breite.
  inset = CARD_INSET,
}) {
  const { t } = useT()
  const item = (active, activeColor) => ({
    display: 'flex', alignItems: 'center', gap: 6, border: 'none', background: 'none',
    cursor: 'pointer', fontFamily: 'var(--font-ui)', fontSize: 13, fontWeight: active ? 700 : 500,
    color: active ? activeColor : 'var(--color-text-muted)', padding: '6px 4px',
  })

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 4, padding: `2px 16px 8px calc(${typeof inset === 'number' ? `${inset}px` : inset} - 4px)` }}>
      <button onClick={e => { e.stopPropagation(); onComment?.() }} style={{ ...item(false), flex: 1 }} aria-label={t('Kommentieren')}>
        <MessageSquare size={18} strokeWidth={1.8} />
        {commentCount > 0 && <span>{fmtCount(commentCount)}</span>}
      </button>

      {onRepost && <button onClick={e => { e.stopPropagation(); haptic('light'); onRepost() }} aria-pressed={reposted} style={{ ...item(reposted, '#0F9D58'), flex: 1 }} aria-label={t('Repost')}>
        <Repeat2 size={19} strokeWidth={1.8} />
        {repostCount > 0 && <span>{fmtCount(repostCount)}</span>}
      </button>}

      {onLike && <button onClick={e => { e.stopPropagation(); if (!liked) haptic('light'); onLike() }} aria-pressed={liked} style={{ ...item(liked, '#E0245E'), flex: 1 }} aria-label={t('Gefällt mir')}>
        <Heart key={liked ? 'on' : 'off'} className={liked ? 'like-pop' : undefined} size={18} strokeWidth={1.8} fill={liked ? '#E0245E' : 'none'} />
        {likeCount > 0 && <span>{fmtCount(likeCount)}</span>}
      </button>}

      <button onClick={e => { e.stopPropagation(); haptic('light'); onBookmark?.() }} aria-pressed={bookmarked} style={{ ...item(bookmarked, 'var(--color-accent-dark)'), flex: 1 }} aria-label={t('Merken')}>
        <Bookmark size={18} strokeWidth={1.8} fill={bookmarked ? 'var(--color-accent-dark)' : 'none'} />
        {bookmarkCount > 0 && <span>{fmtCount(bookmarkCount)}</span>}
      </button>

      {onShare && <button onClick={e => { e.stopPropagation(); onShare() }} style={item(false)} aria-label={t('Teilen')}>
        <Share size={18} strokeWidth={1.8} />
      </button>}
    </div>
  )
}
