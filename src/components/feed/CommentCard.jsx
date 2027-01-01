import Translatable from '../common/Translatable'
import { useState, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { MoreHorizontal, Trash2, Pencil, Lock } from 'lucide-react'
import PostEngagementBar from './PostEngagementBar'
import ShareSheet from './ShareSheet'
import SavePostSheet from './SavePostSheet'
import FeedCardFrame, { CONTENT_INSET } from './FeedCardFrame'
import CommentInput from '../prayer/CommentInput'
import VerseInlineText, { textHasVerseLabel } from '../bible/VerseInlineText'
import BibleReferenceChip from '../bible/BibleReferenceChip'
import MediaPlayer from '../common/MediaPlayer'
import ZoomImage from '../common/ZoomImage'
import ModerationSheet from '../common/ModerationSheet'
import AnchoredMenu, { anchoredMenuItemStyle } from '../common/AnchoredMenu'
import AdminContentMenuItems from '../moderation/AdminContentMenuItems'
import ModerationHiddenNotice from '../moderation/ModerationHiddenNotice'
import { useModerationDeleted } from '../../lib/moderationState'
import { useBlocks } from '../../hooks/useBlocks'
import { useIsAppAdmin } from '../../hooks/useIsAppAdmin'
import { useT, tr, getLocale } from '../../i18n'

function timeAgo(iso) {
  const d = new Date(iso)
  const diff = Math.floor((new Date() - d) / 60000)
  if (diff < 1) return tr('Gerade eben')
  if (diff < 60) return tr('vor {n} Min.', { n: diff })
  const h = Math.floor(diff / 60)
  if (h < 24) return tr('vor {n} Std.', { n: h })
  const days = Math.floor(h / 24)
  if (days === 1) return tr('gestern')
  if (days < 7) return tr('vor {n} Tagen', { n: days })
  return d.toLocaleDateString(getLocale(), { day: 'numeric', month: 'short' })
}

function CommentAvatar({ profile, size = 40 }) {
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

const textStyle = { fontFamily: 'var(--font-ui)', color: 'var(--color-text)', margin: 0, overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' }

// Kommentar-Karte im selben Stil wie ein Feed-Post: gleiche Icon-Leiste
// (Kommentar/Repost/Like/Bookmark/Teilen); Klick öffnet den Kommentar als
// eigenen Thread mit all seinen Antworten (/feed/comment/:id, /prayer/comment/:id).
//
// Kommentare an Gebeten (hooks/usePrayerThread) tragen `comment.note` mit Foto, Ton,
// Versen und Sichtbarkeit und lassen sich bearbeiten (onUpdate). Repost und Teilen
// fehlen, wenn der Handler fehlt bzw. canShare aus ist.
// replyTo = Profil, auf dessen Kommentar geantwortet wurde; focused = Hauptkommentar der Seite
export default function CommentCard({
  comment, currentUserId, onLike, onRepost, onBookmark, onBookmarkSaved, onDelete, onUpdate, onPrivateReply, onClick,
  canShare = true, replyTo = null, focused = false, threadLineBefore, threadLineAfter,
}) {
  const { t } = useT()
  const navigate = useNavigate()
  const [showMenu, setShowMenu] = useState(false)
  const menuBtnRef = useRef(null)
  const [showModeration, setShowModeration] = useState(false)
  const { isAppAdmin } = useIsAppAdmin()
  const [showSaveSheet, setShowSaveSheet] = useState(false)
  const [showShareSheet, setShowShareSheet] = useState(false)
  const [editing, setEditing] = useState(false)
  const { isBlocked } = useBlocks()
  const note = comment.note
  const contentType = note ? 'prayer_note' : 'feed_comment'
  const moderationDeleted = useModerationDeleted(contentType, comment.id)
  const isOwn = comment.author_id === currentUserId
  const author = comment.profiles

  const liked = (comment.likes || []).some(l => l.user_id === currentUserId)
  const reposted = (comment.reposts || []).some(r => r.user_id === currentUserId)

  if (!isOwn && isBlocked(comment.author_id)) return null
  if (moderationDeleted) return null

  const inset = focused ? 16 : CONTENT_INSET
  const item = (label, fn, icon, danger) => (
    <button onClick={() => { setShowMenu(false); fn() }} style={{ ...anchoredMenuItemStyle, ...(danger && { color: 'var(--color-error)' }) }}>{icon}{label}</button>
  )

  return (
    <FeedCardFrame threadLineBefore={threadLineBefore} threadLineAfter={threadLineAfter}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 16px 8px' }}>
        <button onClick={() => navigate(`/user/${comment.author_id}`)} style={{ border: 'none', background: 'none', padding: 0, cursor: 'pointer' }}>
          <CommentAvatar profile={author} />
        </button>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ fontFamily: 'var(--font-ui)', fontSize: 14.5, fontWeight: 700, letterSpacing: '-0.1px', color: 'var(--color-text)', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {author?.full_name || author?.username || t('Geschwister')}
            </span>
            {note?.is_public === false && (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, flexShrink: 0, fontSize: 11, fontWeight: 600, padding: '2px 8px', borderRadius: 20, backgroundColor: 'var(--color-accent-light)', color: 'var(--color-accent-dark)', fontFamily: 'var(--font-ui)' }}><Lock size={10} aria-hidden />{t('nur Ersteller')}</span>
            )}
          </div>
          <span style={{ display: 'block', fontFamily: 'var(--font-ui)', fontSize: 12.5, color: 'var(--color-text-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {timeAgo(comment.created_at)}{note?.edited_at ? ` (${t('bearbeitet')})` : ''}
            {replyTo && <> · {t('Antwort an')} <span style={{ color: 'var(--color-accent-dark)', fontWeight: 600 }}>{replyTo.full_name || replyTo.username || t('Geschwister')}</span></>}
          </span>
        </div>
        <button ref={menuBtnRef} onClick={() => setShowMenu(v => !v)} aria-label={t('Optionen')} style={{ border: 'none', background: 'none', cursor: 'pointer', padding: 4, color: 'var(--color-text-light)', display: 'flex' }}>
          <MoreHorizontal size={16} />
        </button>
        {showMenu && (
          <AnchoredMenu anchorRef={menuBtnRef} onClose={() => setShowMenu(false)} minWidth={isOwn ? 150 : 220}>
            {isOwn ? (
              <>
                {onUpdate && item(t('Bearbeiten'), () => setEditing(true), <Pencil size={14} />)}
                {item(t('Löschen'), () => onDelete?.(comment.id), <Trash2 size={14} />, true)}
              </>
            ) : (
              <>
                {onPrivateReply && item(t('Privat antworten'), () => onPrivateReply(comment), <Lock size={14} />)}
                {item(t('Melden / Blockieren'), () => setShowModeration(true), null, true)}
                {isAppAdmin && !note && (
                  <AdminContentMenuItems
                    contentType="feed_comment"
                    contentId={comment.id}
                    hiddenAt={comment.moderation_hidden_at}
                    onClose={() => setShowMenu(false)}
                  />
                )}
              </>
            )}
          </AnchoredMenu>
        )}
        {showModeration && (
          <ModerationSheet
            contentType={contentType}
            contentId={comment.id}
            authorId={comment.author_id}
            authorName={author?.full_name || author?.username}
            onClose={() => setShowModeration(false)}
          />
        )}
      </div>

      {comment.moderation_hidden_at && (
        <div style={{ padding: `0 16px 0 ${inset}px` }}>
          <ModerationHiddenNotice contentType="feed_comment" contentId={comment.id} hiddenAt={comment.moderation_hidden_at} />
        </div>
      )}

      {/* Content */}
      {editing ? (
        <div style={{ padding: `0 16px 10px ${inset}px` }}>
          <CommentInput
            initial={note}
            hideVisibility={!!comment.parent_id}
            onCancel={() => setEditing(false)}
            onSubmit={async x => { await onUpdate(comment, x); setEditing(false) }}
          />
        </div>
      ) : (
        <div onClick={focused ? undefined : () => onClick?.(comment)} style={{ padding: `0 16px 10px ${inset}px`, cursor: focused ? undefined : 'pointer' }}>
          {comment.body && (
            <Translatable text={comment.body}>
              {shown => <p style={{ ...textStyle, fontSize: focused ? 16 : 14.5, lineHeight: 1.55 }}><VerseInlineText text={shown} attachments={note?.bible_verses} /></p>}
            </Translatable>
          )}
          {note && <NoteExtras note={note} />}
        </div>
      )}

      {/* Engagement */}
      <PostEngagementBar
        commentCount={comment.replyCount}
        onComment={() => onClick?.(comment)}
        reposted={reposted}
        repostCount={comment.reposts?.length}
        onRepost={onRepost && (() => onRepost(comment.id))}
        liked={liked}
        likeCount={comment.likes?.length}
        onLike={() => onLike?.(comment.id)}
        bookmarked={comment.bookmarked}
        bookmarkCount={comment.bookmark_count}
        onBookmark={() => {
          if (comment.bookmarked) onBookmark?.(comment.id)
          else setShowSaveSheet(true)
        }}
        onShare={canShare ? () => setShowShareSheet(true) : undefined}
        inset={inset}
      />

      {showSaveSheet && (
        <SavePostSheet
          {...(note ? { noteId: comment.id } : { commentId: comment.id })}
          onClose={() => setShowSaveSheet(false)}
          onSaved={() => onBookmarkSaved?.(comment.id)}
        />
      )}

      {showShareSheet && (
        <ShareSheet comment={comment} onClose={() => setShowShareSheet(false)} />
      )}
    </FeedCardFrame>
  )
}

// Anhänge eines Kommentars am Gebet: Foto, Ton, Verse ohne Erwähnung im Text, Gebet
function NoteExtras({ note }) {
  return (
    <>
      {note.photo_url && <div style={{ marginTop: 8 }}><ZoomImage src={note.photo_url} style={{ width: '100%', maxHeight: 300, objectFit: 'cover', borderRadius: 12, display: 'block' }} /></div>}
      {note.media_url && <div style={{ marginTop: 8 }} onClick={e => e.stopPropagation()}><MediaPlayer src={note.media_url} kind={note.media_type} duration={note.media_duration} maxWidth={320} /></div>}
      {(note.bible_verses || []).filter(v => !textHasVerseLabel(note.text, v)).map(v => (
        <div key={v.referenceLabel} style={{ marginTop: 8 }}><BibleReferenceChip attachment={v} variant="block" showVerse={false} /></div>
      ))}
      {note.prayer_ref?.title && (
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 8, padding: '9px 12px', borderRadius: 12, backgroundColor: 'var(--color-fill)', fontFamily: 'var(--font-ui)', fontSize: 13.5, fontWeight: 600, color: 'var(--color-text)' }}>
          <span>🙏</span><span style={{ overflowWrap: 'anywhere' }}>{note.prayer_ref.title}</span>
        </div>
      )}
    </>
  )
}
