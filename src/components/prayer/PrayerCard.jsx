import { useState, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { Pencil, Check, Trash2, Pin, Lock, Globe, Flag, ListPlus, MoreHorizontal } from 'lucide-react'
import Confetti from '../ui/Confetti'
import ProgressBar from './ProgressBar'
import PrayedBySheet from './PrayedBySheet'
import EditPrayerSheet from './EditPrayerSheet'
import { haptic } from '../../lib/haptics'
import { useToast } from '../../context/ToastContext'
import { summarizeLogs } from '../../hooks/usePrayerEngagement'
import BibleReferenceChip from '../bible/BibleReferenceChip'
import VerseInlineText, { verseBlocks } from '../bible/VerseInlineText'
import Translatable from '../common/Translatable'
import ModerationSheet from '../common/ModerationSheet'
import AnchoredMenu, { anchoredMenuItemStyle } from '../common/AnchoredMenu'
import AdminContentMenuItems from '../moderation/AdminContentMenuItems'
import ModerationHiddenNotice from '../moderation/ModerationHiddenNotice'
import AdminHighlightMenuItem from '../moderation/AdminHighlightMenuItem'
import { useModerationDeleted } from '../../lib/moderationState'
import { useIsAppAdmin } from '../../hooks/useIsAppAdmin'
import {
  timeAgo, formatLastPrayed, getInitials, authorName as displayName, KIND_OIKOS,
  prayerContext,
} from '../../lib/prayerModel'
import { hasEngaged } from '../../lib/prayerEngagement'
import { topicInfo } from '../../lib/feedKinds'
import FeedCardFrame from '../feed/FeedCardFrame'
import KindLabel from '../feed/KindLabel'
import PostEngagementBar from '../feed/PostEngagementBar'
import SavePostSheet from '../feed/SavePostSheet'
import './prayer-feed.css'
import { useT, tr } from '../../i18n'

// ════════════════════════════════════════════════════════════════════════
// Die EINE Gebets-Karte
// ════════════════════════════════════════════════════════════════════════
// Aufbau wie ein Beitrag (feed/PostCard): Kopf, Text, dieselbe Leiste mit
// Kommentar, Repost, Herz, Merken und Teilen. Als Gebet erkennbar an der zart
// blauen Karte (erhört: grün), dem Schildchen und der Zeile „🙏 Beten“.
// Kommentare stehen auf der eigenen Seite (/prayer/:id).
//
// prayer     – normalisiertes Gebet (lib/prayerModel)
// logs       – Gebets-Logs dieses Anliegens (aus usePrayerEngagement)
// engagement – { likes, reposts, bookmarked } (lib/prayerEngagement)
// goal       – optionales verknüpftes Gebetsziel
// focused    – auf der eigenen Seite: ganzer Text, volle Breite, kein Tipp zum Öffnen
// showLast   – „Du: gestern · Andere: heute“ (Listen und eigene Seite, im Feed nicht)
const GOAL_UNIT = { hours: 'Std', days: 'Tage' }
const PREVIEW = 240

function AvatarBubble({ name, size = 42, isChristian, avatarUrl, fill = false }) {
  if (avatarUrl) {
    return <img src={avatarUrl} alt="" style={{ width: size, height: size, borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }} />
  }
  return (
    <div style={{
      width: size, height: size, borderRadius: '50%', flexShrink: 0,
      backgroundColor: isChristian ? 'var(--color-accent)' : fill ? 'var(--color-fill)' : 'var(--color-bg-secondary)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      color: isChristian ? 'var(--color-on-accent)' : 'var(--color-text-secondary)',
      fontFamily: 'var(--font-ui)', fontSize: size * 0.32, fontWeight: 700,
    }}>{getInitials(name)}</div>
  )
}

function OverlappingPrayerAvatars({ prayersByUser, currentUserId, ring = 'var(--color-white)' }) {
  const shown = prayersByUser.slice(0, 3)
  return (
    <div style={{ display: 'flex', alignItems: 'center' }}>
      {shown.map((p, i) => {
        const name = p.userId === currentUserId ? tr('Du') : (p.profile?.full_name || p.profile?.username || '?')
        return (
          <div key={p.userId} style={{
            overflow: 'hidden', width: 26, height: 26, boxSizing: 'border-box', borderRadius: '50%', flexShrink: 0,
            backgroundColor: p.profile?.is_christian ? 'var(--color-accent)' : 'var(--color-bg-secondary)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            color: p.profile?.is_christian ? 'var(--color-on-accent)' : 'var(--color-text-secondary)',
            fontFamily: 'var(--font-ui)', fontSize: 8, fontWeight: 700,
            border: `2px solid ${ring}`, marginLeft: i > 0 ? -8 : 0,
            position: 'relative', zIndex: 3 - i,
          }}>{p.profile?.avatar_url ? <img src={p.profile.avatar_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : getInitials(name)}</div>
        )
      })}
    </div>
  )
}

export default function PrayerCard({
  prayer,
  logs,
  commentCount = 0,
  engagement,
  // Zähler werden noch geladen (und es gibt keinen gecachten Stand)
  engagementPending = false,
  currentUserId,
  goal = null,
  focused = false,
  showLast = false,
  // Linie in der Avatar-Spalte zum Kommentar darunter (/prayer/comment/:id)
  threadLineAfter = false,
  // Herkunfts-Zeile (Oikos-Person/Map bzw. Community). Dort ausschalten, wo
  // die Herkunft schon der Bildschirm selbst ist – Oikos-Person, Community.
  showContext = true,
  extraBadge = null,
  extraMenuItems = [],
  onPray,
  onComment,
  onToggle, // (prayer, 'like' | 'repost' | 'bookmark')
  onBookmarkSaved,
  onUpdate,
  onToggleAnswered,
  onDelete,
  onAddToList,
  onLaterPray,
  onForward,
  onOpenGoal,
}) {
  const { t } = useT()
  const { showToast } = useToast()
  const navigate = useNavigate()
  const [showPrayedBy, setShowPrayedBy] = useState(false)
  const [showMenu, setShowMenu] = useState(false)
  const menuBtnRef = useRef(null)
  const [showModeration, setShowModeration] = useState(false)
  const { isAppAdmin } = useIsAppAdmin()
  const moderationDeleted = useModerationDeleted('personal_prayer_request', prayer.id)
  const [showEdit, setShowEdit] = useState(false)
  const [showSave, setShowSave] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const [confetti, setConfetti] = useState(false)

  const isOwner = !!currentUserId && prayer.ownerId === currentUserId
  const isAnswered = prayer.isAnswered
  const author = prayer.author
  const name = displayName(prayer, currentUserId)
  const desc = prayer.description || ''
  const long = !focused && desc.length > PREVIEW
  const cut = text => (long && !expanded && text.length > PREVIEW ? text.slice(0, PREVIEW) + '…' : text)
  const cat = topicInfo(prayer.category)
  const context = showContext ? prayerContext(prayer) : null

  // Anzeigewerte aus den Logs
  const { prayersByUser, totalCount, myLastPrayedAt, othersLastPrayedAt } = summarizeLogs(logs, currentUserId)
  const peopleCount = prayersByUser.length
  const prayedToday = !!myLastPrayedAt && new Date(myLastPrayedAt).toDateString() === new Date().toDateString()
  const bookmarked = hasEngaged(engagement, 'bookmark')

  const goToOwner = prayer.ownerId ? () => navigate(`/user/${prayer.ownerId}`) : undefined
  const open = () => navigate(`/prayer/${prayer.id}`)
  // Knöpfe im Text öffnen nicht zusätzlich das Gebet
  const only = fn => e => { e.stopPropagation(); fn() }

  async function handlePray() {
    haptic('success')
    try {
      await onPray?.(prayer)
      showToast(t('🙏 Gebet wurde notiert'))
    } catch {
      showToast(t('Fehler beim Speichern'), 'error')
    }
  }

  async function handleToggleAnswered() {
    if (!isAnswered) { setConfetti(true); setTimeout(() => setConfetti(false), 3200) }
    await onToggleAnswered?.(prayer)
    showToast(isAnswered ? t('Als offen markiert') : t('🎉 Als erhört markiert!'))
  }

  if (moderationDeleted) return null

  const menu = showMenu && (
    <AnchoredMenu anchorRef={menuBtnRef} onClose={() => setShowMenu(false)} minWidth={215}>
      {extraMenuItems.map((mi) => (
        <button
          key={mi.label}
          onClick={() => { setShowMenu(false); mi.onClick() }}
          style={{ ...anchoredMenuItemStyle, ...(mi.danger ? { color: 'var(--color-error)' } : {}) }}
        >
          {mi.label}
        </button>
      ))}
      <button onClick={() => { setShowMenu(false); onAddToList?.(prayer) }} style={anchoredMenuItemStyle}>
        <ListPlus size={15} />{' '}{t('Zur Gebetsliste hinzufügen')}</button>
      <button onClick={() => { setShowMenu(false); onLaterPray?.(prayer) }} style={anchoredMenuItemStyle}>{t('⏰ Später beten')}</button>
      {isOwner && (
        <>
          <button onClick={() => { setShowMenu(false); onUpdate?.(prayer, { is_pinned: !prayer.isPinned }) }} style={anchoredMenuItemStyle}>
            <Pin size={15} /> {prayer.isPinned ? t('Nicht mehr anpinnen') : t('Oben anpinnen')}
          </button>
          <button onClick={() => { setShowMenu(false); setShowEdit(true) }} style={anchoredMenuItemStyle}>
            <Pencil size={15} />{' '}{t('Bearbeiten')}</button>
          <button onClick={() => { setShowMenu(false); handleToggleAnswered() }} style={anchoredMenuItemStyle}>
            <Check size={15} /> {isAnswered ? t('Als offen markieren') : t('Als erhört markieren')}
          </button>
          {/* Community-Anliegen behalten ihre Community-Sichtbarkeit –
              ein Privat-Schalter würde sie aus der Community entfernen. */}
          {prayer.visibility !== 'community' && (
            <button
              onClick={() => { setShowMenu(false); onUpdate?.(prayer, prayer.kind === KIND_OIKOS ? { is_public: !prayer.isPublic } : { visibility: prayer.isPublic ? 'private' : 'public' }) }}
              style={anchoredMenuItemStyle}
            >
              {prayer.isPublic ? <><Lock size={15} />{' '}{t('Privat machen')}</> : <><Globe size={15} />{' '}{t('Öffentlich machen')}</>}
            </button>
          )}
          <button onClick={() => { setShowMenu(false); onDelete?.(prayer) }} style={{ ...anchoredMenuItemStyle, color: 'var(--color-error)' }}>
            <Trash2 size={15} />{' '}{t('Löschen')}</button>
        </>
      )}
      {prayer.kind !== KIND_OIKOS && prayer.visibility === 'public' && (
        <AdminHighlightMenuItem kind="prayer" refId={prayer.id} label={prayer.title} onClose={() => setShowMenu(false)} />
      )}
      {!isOwner && prayer.ownerId && (
        <button onClick={() => { setShowMenu(false); setShowModeration(true) }} style={{ ...anchoredMenuItemStyle, color: 'var(--color-error)' }}>
          <Flag size={15} />{' '}{t('Melden / Blockieren')}</button>
      )}
      {isAppAdmin && !isOwner && prayer.kind !== KIND_OIKOS && (
        <AdminContentMenuItems
          contentType="personal_prayer_request"
          contentId={prayer.id}
          hiddenAt={prayer.raw?.moderation_hidden_at}
          onClose={() => setShowMenu(false)}
        />
      )}
    </AnchoredMenu>
  )

  const moderation = showModeration && (
    <ModerationSheet
      contentType={prayer.kind === KIND_OIKOS ? 'prayer_request' : 'personal_prayer_request'}
      contentId={prayer.id}
      authorId={prayer.ownerId}
      authorName={author?.full_name || author?.username}
      onClose={() => setShowModeration(false)}
    />
  )

  return (
    <>
      <Confetti show={confetti} />
      <div id={'prayer-' + prayer.id} className={'kind pf' + (isAnswered ? ' is-answered' : '') + (focused || threadLineAfter ? ' is-flat' : '') + (threadLineAfter ? ' is-thread' : '')}>
        <FeedCardFrame threadLineAfter={threadLineAfter}>
          <div className="feed-notice">
            {prayer.kind !== KIND_OIKOS && <ModerationHiddenNotice contentType="personal_prayer_request" contentId={prayer.id} hiddenAt={prayer.raw?.moderation_hidden_at} />}
          </div>
          <div className="pf-head">
            <button className="pf-plain" onClick={goToOwner} disabled={!goToOwner} aria-label={name}>
              <AvatarBubble name={name} size={40} isChristian={author?.is_christian} avatarUrl={author?.avatar_url} fill />
            </button>
            <div style={{ flex: 1, minWidth: 0 }}>
              <button className="pf-plain pf-name" onClick={goToOwner} disabled={!goToOwner}>
                <span>{name}</span>
                {prayer.isPinned && isOwner && <Pin size={12} fill="currentColor" aria-label={t('Angepinnt')} />}
              </button>
              <span className="pf-meta">
                <span>{timeAgo(prayer.createdAt)}</span>
                {cat && <><span aria-hidden>·</span><span>{cat.emoji} {cat.label}</span></>}
                {extraBadge && <><span aria-hidden>·</span><span style={{ color: extraBadge.color, fontWeight: 600 }}>{extraBadge.label}</span></>}
                {!prayer.isPublic && isOwner && <span className="pf-lock" title={t('Nur du')}><Lock size={12} role="img" aria-label={t('Nur du')} /></span>}
              </span>
            </div>
            {isAnswered
              ? <span className="kind kind-label is-badge" style={{ '--k': '#30B158' }}><Check size={13} strokeWidth={2.8} aria-hidden />{t('Erhört')}</span>
              : <KindLabel kind="gebet" badge />}
            <button ref={menuBtnRef} className="pf-more" onClick={() => setShowMenu(v => !v)} aria-label={t('Weitere Optionen')}>
              <MoreHorizontal size={18} />
            </button>
            {menu}
          </div>

          <div className="pf-body" onClick={focused ? undefined : open} style={focused ? undefined : { cursor: 'pointer' }}>
            <h3 className="pf-title">{prayer.title}</h3>
            {desc && (
              <Translatable text={desc}>
                {shown => <p className="pf-text"><VerseInlineText text={cut(shown)} attachments={prayer.bibleVerses} /></p>}
              </Translatable>
            )}
            {long && (
              <button className="pf-plain pf-link" onClick={only(() => setExpanded(v => !v))}>{expanded ? t('Weniger lesen') : t('Mehr lesen')}</button>
            )}
            {verseBlocks(prayer.raw, desc).map(att => (
              <BibleReferenceChip key={att.referenceLabel} attachment={att} variant="block" openAsSheet />
            ))}

            {/* Herkunft: für wen / aus welcher Map / von wem – bzw. Community */}
            {context && (
              <button className="pf-plain pf-origin" onClick={only(() => context.to && navigate(context.to))} disabled={!context.to}>
                <span>{context.icon}</span><span>{context.text}</span>
              </button>
            )}
            {goal && (
              <button className="pf-plain pf-goal" onClick={only(() => onOpenGoal?.(goal))}>
                {goal.goal_type === 'custom' ? <b>{goal.icon || '🎯'} {goal.title}</b> : (
                  <ProgressBar value={Number(goal.current_value) || 0} target={Number(goal.target_value)} color={goal.color || 'var(--color-accent)'} height={6} unitLabel={GOAL_UNIT[goal.goal_type] || 'Pers.'} />
                )}
              </button>
            )}
          </div>

          {/* Das Eigene am Gebet: mitbeten */}
          <div className="pf-pray-row">
            {peopleCount > 0 ? (
              <button className="pf-plain pf-people" onClick={() => setShowPrayedBy(true)}>
                <OverlappingPrayerAvatars prayersByUser={prayersByUser} currentUserId={currentUserId} ring="var(--pf-bg)" />
                <span>{peopleCount === 1 ? t('1 betet mit') : t('{n} beten mit', { n: peopleCount })}</span>
              </button>
            ) : engagementPending
              ? <span aria-hidden className="animate-pulse pf-wait" />
              : <span className="pf-people">{t('Noch keine Gebete')}</span>}
            <button className={'pf-pray' + (prayedToday ? ' is-done' : '')} onClick={handlePray}>
              {prayedToday ? <><Check size={15} strokeWidth={2.8} aria-hidden />{t('Gebetet')}</> : t('🙏 Beten')}
            </button>
          </div>
          {showLast && peopleCount > 0 && (
            <p className="pf-last">
              <span>{t('Du:')} {formatLastPrayed(myLastPrayedAt)}</span><span>{t('Andere:')} {formatLastPrayed(othersLastPrayedAt)}</span>
            </p>
          )}

          <PostEngagementBar
            commentCount={commentCount}
            onComment={() => (onComment ? onComment(prayer) : open())}
            reposted={hasEngaged(engagement, 'repost', currentUserId)}
            repostCount={engagement?.reposts.length}
            onRepost={prayer.isPublic ? () => onToggle?.(prayer, 'repost') : undefined}
            liked={hasEngaged(engagement, 'like', currentUserId)}
            likeCount={engagement?.likes.length}
            onLike={() => onToggle?.(prayer, 'like')}
            bookmarked={bookmarked}
            onBookmark={() => (bookmarked ? onToggle?.(prayer, 'bookmark') : setShowSave(true))}
            onShare={() => onForward?.(prayer)}
          />
        </FeedCardFrame>
      </div>
      {moderation}
      {showPrayedBy && (
        <PrayedBySheet prayersByUser={prayersByUser} totalCount={totalCount} currentUserId={currentUserId} onClose={() => setShowPrayedBy(false)} />
      )}
      {showEdit && <EditPrayerSheet prayer={prayer} onSave={updates => onUpdate?.(prayer, updates)} onClose={() => setShowEdit(false)} />}
      {showSave && (
        <SavePostSheet prayer={prayer} onClose={() => setShowSave(false)} onSaved={() => onBookmarkSaved?.(prayer)}
          onAddToList={onAddToList && (() => onAddToList(prayer))} />
      )}
    </>
  )
}
