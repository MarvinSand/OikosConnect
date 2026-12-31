import { useState, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { MoreHorizontal, Trash2 } from 'lucide-react'
import SavePostSheet from './SavePostSheet'
import PostEngagementBar from './PostEngagementBar'
import ReactionRow from './ReactionRow'
import QuestionChip from './QuestionChip'
import SharedContentCard from './SharedContentCard'
import KindLabel from './KindLabel'
import FeedCardFrame, { CONTENT_INSET } from './FeedCardFrame'
import MediaPlayer from '../common/MediaPlayer'
import ZoomImage from '../common/ZoomImage'
import Translatable from '../common/Translatable'
import ModerationSheet from '../common/ModerationSheet'
import AnchoredMenu, { anchoredMenuItemStyle } from '../common/AnchoredMenu'
import BibleReferenceChip from '../bible/BibleReferenceChip'
import VerseInlineText, { verseBlocks } from '../bible/VerseInlineText'
import AdminContentMenuItems from '../moderation/AdminContentMenuItems'
import ModerationHiddenNotice from '../moderation/ModerationHiddenNotice'
import AdminHighlightMenuItem from '../moderation/AdminHighlightMenuItem'
import { useModerationDeleted } from '../../lib/moderationState'
import { useIsAppAdmin } from '../../hooks/useIsAppAdmin'
import { useBlocks } from '../../hooks/useBlocks'
import { versesFromRow } from '../../lib/bibleLink'
import { isAutoBody } from '../../lib/sharedContent'
import { postKind } from '../../lib/feedKinds'
import { useT, tr, getLocale } from '../../i18n'

// ─── Karte eines Beitrags im Feed ────────────────────────────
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
      color: profile?.is_christian ? 'var(--color-on-accent)' : 'var(--color-bg)', fontFamily: 'var(--font-ui)', fontSize: size * 0.32, fontWeight: 700,
      overflow: 'hidden',
    }}>
      {profile?.avatar_url
        ? <img src={profile.avatar_url} alt={name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
        : initials}
    </div>
  )
}

// ─── Post Card ───────────────────────────────────────────────
export default function PostCard({ post, currentUserId, onReact, onDelete, onClick, onRepost, onBookmark, onBookmarkSaved, onShare, threadLineAfter }) {
  const { t } = useT()
  const navigate = useNavigate()
  const [showMenu, setShowMenu] = useState(false)
  const postMenuBtnRef = useRef(null)
  const { isAppAdmin } = useIsAppAdmin()
  const [showModeration, setShowModeration] = useState(false)
  const [showSaveSheet, setShowSaveSheet] = useState(false)
  const { isBlocked } = useBlocks()
  const moderationDeleted = useModerationDeleted('feed_post', post.id)
  const isOwn = post.author_id === currentUserId
  const author = post.profiles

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
      <div className="feed-notice">
        <ModerationHiddenNotice contentType="feed_post" contentId={post.id} hiddenAt={post.moderation_hidden_at} />
      </div>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 16px 8px' }}>
        <button onClick={() => navigate(`/user/${post.author_id}`)} style={{ border: 'none', background: 'none', padding: 0, cursor: 'pointer' }}>
          <FeedAvatar profile={author} size={40} />
        </button>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ fontFamily: 'var(--font-ui)', fontSize: 14.5, fontWeight: 700, letterSpacing: '-0.1px', color: 'var(--color-text)', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {author?.full_name || author?.username || t('Geschwister')}
            </span>
            {author?.is_christian && (
              <span style={{ flexShrink: 0, fontSize: 10, fontWeight: 700, padding: '2px 7px', borderRadius: 20, backgroundColor: 'var(--color-accent-light)', color: 'var(--color-accent-dark)', fontFamily: 'var(--font-ui)' }}>{t('Geschwister')}</span>
            )}
          </div>
          <span style={{ display: 'flex', alignItems: 'center', gap: 5, marginTop: 1, fontFamily: 'var(--font-ui)', fontSize: 12.5, color: 'var(--color-text-secondary)', whiteSpace: 'nowrap' }}>
            {timeAgoFeed(post.created_at)}
            <span aria-hidden>·</span>
            <KindLabel kind={postKind(post)} label={post.question ? t('Frage des Tages') : undefined} />
          </span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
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
                    style={{ ...anchoredMenuItemStyle, color: 'var(--color-error)' }}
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
        <QuestionChip post={post} />
        {post.title && (
          <p style={{ fontFamily: 'var(--font-ui)', fontSize: 15, fontWeight: 700, color: 'var(--color-text)', margin: '0 0 6px' }}>{post.title}</p>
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

        {!isAutoBody(post.body) && <Translatable text={post.body}>
          {shown => (
            <p style={{ fontFamily: 'var(--font-ui)', color: 'var(--color-text)', margin: 0, lineHeight: 1.5, fontSize: 15, overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' }}>
              <VerseInlineText text={shown === post.body ? displayBody : (bodyLong && !expanded ? shown.slice(0, 240) + '…' : shown)} attachments={versesFromRow(post)} />
            </p>
          )}
        </Translatable>}
        {bodyLong && (
          <button
            onClick={e => { e.stopPropagation(); setExpanded(v => !v) }}
            style={{ border: 'none', background: 'none', cursor: 'pointer', fontFamily: 'var(--font-ui)', fontSize: 14, color: 'var(--color-text-secondary)', padding: '4px 0 0', fontWeight: 600 }}
          >
            {expanded ? t('Weniger lesen') : t('Mehr lesen')}
          </button>
        )}
        <SharedContentCard post={post} />
      </div>

      {/* Engagement */}
      <ReactionRow reactions={post.reactions} userId={currentUserId} onReact={type => onReact(post.id, type)} style={{ padding: `0 16px 4px ${CONTENT_INSET}px` }} />
      <PostEngagementBar
        commentCount={post.commentCount}
        onComment={() => onClick(post)}
        reposted={reposted}
        repostCount={repostCount}
        onRepost={() => onRepost?.(post.id)}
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
