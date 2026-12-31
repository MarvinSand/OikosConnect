import { useState, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  MoreVertical, Pencil, Check, Trash2, Pin, Lock, Globe, Flag,
  MessageCircle, MessageSquare, BookmarkPlus, Share, Share2, ChevronDown, ChevronUp, MoreHorizontal,
} from 'lucide-react'
import Confetti from '../ui/Confetti'
import ProgressBar from './ProgressBar'
import PrayedBySheet from './PrayedBySheet'
import EditPrayerSheet from './EditPrayerSheet'
import CommentInput from './CommentInput'
import { haptic } from '../../lib/haptics'
import MediaPlayer from '../common/MediaPlayer'
import { useToast } from '../../context/ToastContext'
import { summarizeLogs } from '../../hooks/usePrayerEngagement'
import BibleReferenceChip from '../bible/BibleReferenceChip'
import VerseInlineText, { verseBlocks, textHasVerseLabel } from '../bible/VerseInlineText'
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
import { topicInfo, kindInfo } from '../../lib/feedKinds'
import FeedCardFrame, { CONTENT_INSET } from '../feed/FeedCardFrame'
import KindLabel from '../feed/KindLabel'
import './prayer-feed.css'
import { useT, tr } from '../../i18n'

// ════════════════════════════════════════════════════════════════════════
// Die EINE Gebets-Karte
// ════════════════════════════════════════════════════════════════════════
// Design: Gebetsanliegen aus der Oikos-Map. Wird überall verwendet – Oikos-
// Person, Community, For-You-Feed, Gebetsliste, erhörte Gebete.
//
// prayer  – normalisiertes Gebet (lib/prayerModel)
// logs    – Gebets-Logs dieses Anliegens (aus usePrayerEngagement)
// notes   – Kommentare
// goal    – optionales verknüpftes Gebetsziel
// variant – 'card' (Standard) oder 'feed': im gemeinsamen Feed sitzt das Gebet im selben
//           Rahmen wie ein Beitrag, das Anliegen selbst in einem blau getönten Feld.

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

// Woher stammt dieses Gebet – kleiner Kontext-Hinweis, damit im
// „Alle Gebete"-Feed erkennbar bleibt, worüber man es sieht.
const SOURCE_LABELS = {
  get oikos() { return 'Oikos' },
  get community() { return tr('Community') },
  get shared() { return tr('Geteilt') },
  get sibling() { return tr('Geschwister') },
}

// Ein Kommentar + seine öffentlichen Antworten. Nur eine Ebene tief –
// „direkt unter dem Gebet im Kommentarbereich" reicht für Antworten.
function formatNoteTime(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  const sameYear = d.getFullYear() === new Date().getFullYear()
  return d.toLocaleString(undefined, {
    day: '2-digit', month: '2-digit', ...(sameYear ? {} : { year: 'numeric' }),
    hour: '2-digit', minute: '2-digit',
  })
}

function CommentThread({ note, replies, currentUserId, replyingTo, setReplyingTo, onSubmitReply, onDelete, onPrivateReply, onUpdate }) {
  const { t } = useT()
  const isReplying = replyingTo === note.id
  const [editingId, setEditingId] = useState(null)

  function renderRow(n, isReply) {
    const isOwn = n.author_id === currentUserId
    if (editingId === n.id) {
      return (
        <div style={{ flex: 1, minWidth: 0 }}>
          <CommentInput
            initial={n}
            onCancel={() => setEditingId(null)}
            onSubmit={async x => { await onUpdate(n, x); setEditingId(null) }}
          />
        </div>
      )
    }
    return (
      <div style={{ display: 'flex', gap: 8 }}>
        <AvatarBubble name={n.profiles?.full_name || n.profiles?.username || tr('Du')} size={isReply ? 26 : 32} fill avatarUrl={n.profiles?.avatar_url} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ backgroundColor: 'var(--color-fill)', borderRadius: '4px 16px 16px 16px', padding: '9px 13px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 2 }}>
              <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--color-text)', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {isOwn ? t('Du') : (n.profiles?.full_name || n.profiles?.username || t('Unbekannt'))}
              </span>
              {n.is_public === false && (
                <span style={{ fontSize: 10.5, fontWeight: 600, color: 'var(--color-accent-dark)', backgroundColor: 'var(--color-accent-light)', borderRadius: 999, padding: '1px 7px', whiteSpace: 'nowrap' }}>{t('nur Ersteller')}</span>
              )}
              <span style={{ marginLeft: 'auto', flexShrink: 0, fontSize: 11, color: 'var(--color-text-tertiary)', whiteSpace: 'nowrap' }}>
                {formatNoteTime(n.created_at)}{n.edited_at ? ` (${t('bearbeitet')})` : ''}
              </span>
            </div>
            {n.text && (
              <p style={{ margin: 0, fontSize: 14, color: 'var(--color-text)', lineHeight: 1.45, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                <VerseInlineText text={n.text} attachments={n.bible_verses} />
              </p>
            )}
            {n.photo_url && <img src={n.photo_url} alt="" loading="lazy" style={{ width: '100%', maxHeight: 260, objectFit: 'cover', borderRadius: 8, marginTop: 6, display: 'block' }} />}
            {n.media_url && <div style={{ marginTop: 6 }}><MediaPlayer src={n.media_url} kind={n.media_type} duration={n.media_duration} maxWidth={280} /></div>}
            {(n.bible_verses || []).filter(v => !textHasVerseLabel(n.text, v)).map(v => (
              <div key={v.referenceLabel} style={{ marginTop: 6 }}><BibleReferenceChip attachment={v} variant="block" showVerse={false} /></div>
            ))}
            {n.prayer_ref?.title && (
              <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginTop: 6, padding: '6px 8px', borderRadius: 8, backgroundColor: 'var(--color-bg)', fontSize: 12, fontWeight: 600, color: 'var(--color-text)' }}>
                <span>🙏</span><span style={{ overflowWrap: 'anywhere' }}>{n.prayer_ref.title}</span>
              </div>
            )}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginTop: 3, paddingLeft: 13 }}>
            {!isReply && (
              <button onClick={() => setReplyingTo(isReplying ? null : n.id)} style={commentActionLink}>
                {t('Antworten')}</button>
            )}
            {!isOwn && (
              <button onClick={() => onPrivateReply(n)} style={commentActionLink}>{t('Privat antworten')}</button>
            )}
            {isOwn && (
              <button onClick={() => setEditingId(n.id)} style={commentActionLink}>
                {t('Bearbeiten')}</button>
            )}
            {isOwn && (
              <button onClick={() => onDelete(n)} style={{ ...commentActionLink, color: 'var(--color-error)' }}>
                {t('Löschen')}</button>
            )}
          </div>
        </div>
      </div>
    )
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {renderRow(note, false)}
      {replies.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginLeft: 22, paddingLeft: 10, borderLeft: '2px solid var(--color-border)' }}>
          {replies.map(r => <div key={r.id}>{renderRow(r, true)}</div>)}
        </div>
      )}
      {isReplying && (
        <div style={{ marginLeft: 22 }}>
          <CommentInput
            hideVisibility
            onSubmit={async x => { await onSubmitReply(x); setReplyingTo(null) }}
            placeholder={t('Antworten…')}
          />
        </div>
      )}
    </div>
  )
}

export default function PrayerCard({
  variant = 'card',
  prayer,
  logs,
  notes,
  // Zähler werden noch geladen (und es gibt keinen gecachten Stand)
  engagementPending = false,
  currentUserId,
  goal = null,
  showSourceBadge = false,
  // Herkunfts-Zeile (Oikos-Person/Map bzw. Community). Dort ausschalten, wo
  // die Herkunft schon der Bildschirm selbst ist – Oikos-Person, Community.
  showContext = true,
  extraBadge = null,
  extraMenuItems = [],
  onPray,
  onComment,
  onDeleteComment,
  onUpdateComment,
  onPrivateReply,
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
  const [expanded, setExpanded] = useState(false)
  const [confetti, setConfetti] = useState(false)
  const [showComments, setShowComments] = useState(false)
  const [replyingTo, setReplyingTo] = useState(null)

  const isOwner = !!currentUserId && prayer.ownerId === currentUserId
  const isAnswered = prayer.isAnswered
  const feed = variant === 'feed'
  const author = prayer.author
  const name = displayName(prayer, currentUserId)
  const desc = prayer.description || ''
  const shortDesc = desc.length > 120 ? desc.slice(0, 120) + '…' : desc
  const commentList = notes || []

  // Anzeigewerte aus den Logs
  const { prayersByUser, totalCount, myLastPrayedAt, othersLastPrayedAt } = summarizeLogs(logs, currentUserId)
  const peopleCount = prayersByUser.length

  const sourceLabel = showSourceBadge ? SOURCE_LABELS[prayer.source] : null
  const cat = topicInfo(prayer.category)
  const context = showContext ? prayerContext(prayer) : null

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

  // Bausteine, die beide Darstellungen teilen
  const menu = showMenu && (
    <AnchoredMenu anchorRef={menuBtnRef} onClose={() => setShowMenu(false)} minWidth={215} preferred={feed ? 'auto' : 'above'}>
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
        <BookmarkPlus size={15} />{' '}{t('Zur Gebetsliste hinzufügen')}</button>
      <button onClick={() => { setShowMenu(false); onLaterPray?.(prayer) }} style={anchoredMenuItemStyle}>{t('⏰ Später beten')}</button>
      {isOwner && (
        <>
          {feed && (
            <button onClick={() => { setShowMenu(false); onUpdate?.(prayer, { is_pinned: !prayer.isPinned }) }} style={anchoredMenuItemStyle}>
              <Pin size={15} /> {prayer.isPinned ? t('Nicht mehr anpinnen') : t('Oben anpinnen')}
            </button>
          )}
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

  const comments = showComments && (
    <div style={{ marginTop: 10 }}>
      {commentList.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginBottom: 10 }}>
          {commentList.filter(n => !n.reply_to_id).map(n => (
            <CommentThread
              key={n.id}
              note={n}
              replies={commentList.filter(r => r.reply_to_id === n.id)}
              currentUserId={currentUserId}
              replyingTo={replyingTo}
              setReplyingTo={setReplyingTo}
              onSubmitReply={x => onComment?.(prayer, x.text, true, n.id, x)}
              onUpdate={(note, x) => onUpdateComment?.(prayer, note, x.text, x.isPublic, x)}
              onDelete={note => onDeleteComment?.(prayer, note)}
              onPrivateReply={note => onPrivateReply?.(prayer, note)}
            />
          ))}
        </div>
      )}
      <CommentInput onSubmit={x => onComment?.(prayer, x.text, x.isPublic, null, x)} />
    </div>
  )

  const text = (
    <>
      {/* Beschreibung */}
      {desc && (
        <div style={{ marginBottom: 4 }}>
          <Translatable text={desc}>
            {shown => (
              <p style={{ fontFamily: 'var(--font-ui)', fontSize: 14.5, color: 'var(--color-text-secondary)', lineHeight: 1.6, margin: 0, whiteSpace: 'pre-wrap' }}>
                <VerseInlineText text={shown === desc ? (expanded ? desc : shortDesc) : (expanded || shown.length <= 120 ? shown : shown.slice(0, 120) + '…')} attachments={prayer.bibleVerses} />
              </p>
            )}
          </Translatable>
          {desc.length > 120 && (
            <button onClick={() => setExpanded(v => !v)} style={linkBtn}>
              {expanded ? t('Weniger anzeigen') : t('Mehr anzeigen')}
            </button>
          )}
        </div>
      )}

      {/* Verknüpfte Bibelstelle */}
      {verseBlocks(prayer.raw, desc).map(att => (
        <BibleReferenceChip key={att.referenceLabel} attachment={att} variant="block" openAsSheet />
      ))}
    </>
  )

  const origin = (
    <>
      {/* Herkunft: für wen / aus welcher Map / von wem – bzw. Community */}
      {context && (
        <button
          onClick={() => context.to && navigate(context.to)}
          style={{
            display: 'flex', alignItems: 'center', gap: 6, marginTop: 10,
            border: 'none', background: 'none', padding: 0, textAlign: 'left',
            cursor: context.to ? 'pointer' : 'default',
            fontFamily: 'var(--font-ui)', fontSize: 12.5, color: 'var(--color-text-secondary)',
          }}
        >
          <span style={{ flexShrink: 0 }}>{context.icon}</span>
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {context.text}
          </span>
        </button>
      )}

      {/* Gebetsziel */}
      {goal && (
        <div
          onClick={() => onOpenGoal?.(goal)}
          style={{ marginTop: 12, padding: '12px 14px', borderRadius: 12, border: '1px solid var(--color-border)', backgroundColor: 'var(--color-bg-secondary)', cursor: onOpenGoal ? 'pointer' : 'default' }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: goal.goal_type === 'custom' ? 0 : 8 }}>
            <span style={{ fontSize: 15 }}>{goal.icon || '🎯'}</span>
            <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--color-text-secondary)' }}>
              {goal.goal_type === 'hours' ? t('Stunden-Ziel') : goal.goal_type === 'days' ? t('Tage-Ziel') : goal.goal_type === 'custom' ? t('Individuelles Ziel') : t('Personen-Ziel')}
            </span>
            {goal.goal_type !== 'custom' && (
              <span style={{ marginLeft: 'auto', fontSize: 12, color: 'var(--color-text-tertiary)' }}>
                🙏 {goal.participant_count || 0}{' '}{t('dabei')}</span>
            )}
          </div>
          {goal.goal_type === 'custom' ? (
            <p style={{ margin: '4px 0 0', fontSize: 13, fontWeight: 600, color: 'var(--color-text)' }}>{goal.title}</p>
          ) : (
            <ProgressBar
              value={Number(goal.current_value) || 0}
              target={Number(goal.target_value)}
              color={goal.color || 'var(--color-accent)'}
              unitLabel={goal.goal_type === 'hours' ? 'Std' : goal.goal_type === 'days' ? 'Tage' : 'Pers.'}
            />
          )}
        </div>
      )}
    </>
  )

  const sheets = (
    <>
      {showPrayedBy && (
        <PrayedBySheet
          prayersByUser={prayersByUser}
          totalCount={totalCount}
          currentUserId={currentUserId}
          onClose={() => setShowPrayedBy(false)}
        />
      )}
      {showEdit && (
        <EditPrayerSheet
          prayer={prayer}
          onSave={updates => onUpdate?.(prayer, updates)}
          onClose={() => setShowEdit(false)}
        />
      )}
    </>
  )

  if (feed) {
    const prayedToday = !!myLastPrayedAt && new Date(myLastPrayedAt).toDateString() === new Date().toDateString()
    const goToOwner = prayer.ownerId ? () => navigate(`/user/${prayer.ownerId}`) : undefined
    return (
      <>
        <Confetti show={confetti} />
        <div id={'prayer-' + prayer.id} className="pf">
          <FeedCardFrame>
            {prayer.kind !== KIND_OIKOS && prayer.raw?.moderation_hidden_at && (
              <div style={{ padding: '10px 16px 0' }}>
                <ModerationHiddenNotice contentType="personal_prayer_request" contentId={prayer.id} hiddenAt={prayer.raw.moderation_hidden_at} />
              </div>
            )}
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
                  <span aria-hidden>·</span>
                  <KindLabel kind="gebet" />
                  {!prayer.isPublic && isOwner && <span className="pf-lock"><Lock size={11} aria-hidden />{t('Nur du')}</span>}
                </span>
              </div>
              <button ref={menuBtnRef} className="pf-more" onClick={() => setShowMenu(v => !v)} aria-label={t('Weitere Optionen')}>
                <MoreHorizontal size={18} />
              </button>
              {menu}
            </div>

            <div style={{ padding: `0 16px 0 ${CONTENT_INSET}px` }}>
              <div className={'kind pf-panel' + (isAnswered ? ' is-answered' : '')} style={{ '--k': isAnswered ? '#30B158' : kindInfo('gebet').color }}>
                {(isAnswered || cat) && (
                  <div className="pf-tags">
                    {isAnswered && <span className="pf-tag is-done">{t('🎉 Erhört')}</span>}
                    {cat && <span className="pf-tag">{cat.emoji} {cat.label}</span>}
                  </div>
                )}
                <h3 className="pf-title">{prayer.title}</h3>
                {text}
                {origin}
                <div className="pf-foot">
                  <button className="pf-plain pf-people" onClick={() => setShowPrayedBy(true)} disabled={!peopleCount}>
                    {peopleCount > 0 ? (
                      <>
                        <OverlappingPrayerAvatars prayersByUser={prayersByUser} currentUserId={currentUserId} ring="var(--k-soft)" />
                        <span>{peopleCount === 1 ? t('1 betet mit') : t('{n} beten mit', { n: peopleCount })}</span>
                      </>
                    ) : engagementPending
                      ? <span aria-hidden className="animate-pulse pf-wait" />
                      : <span>{t('Noch keine Gebete')}</span>}
                  </button>
                  <button className={'pf-pray' + (prayedToday ? ' is-done' : '')} onClick={handlePray}>
                    {prayedToday ? <><Check size={15} strokeWidth={2.8} aria-hidden />{t('Gebetet')}</> : t('🙏 Beten')}
                  </button>
                </div>
              </div>
            </div>

            <div className="pf-bar" style={{ paddingLeft: CONTENT_INSET - 4 }}>
              <button onClick={() => setShowComments(v => !v)} aria-expanded={showComments} aria-label={t('Kommentieren')}>
                <MessageSquare size={18} strokeWidth={1.8} />{commentList.length > 0 && commentList.length}
              </button>
              <button onClick={() => onAddToList?.(prayer)} aria-label={t('Zur Gebetsliste hinzufügen')}>
                <BookmarkPlus size={18} strokeWidth={1.8} />{t('Liste')}
              </button>
              <button onClick={() => onForward?.(prayer)} aria-label={t('Teilen')}>
                <Share size={18} strokeWidth={1.8} />
              </button>
            </div>
            {comments && <div style={{ padding: '0 16px 14px' }}>{comments}</div>}
          </FeedCardFrame>
        </div>
        {moderation}
        {sheets}
      </>
    )
  }

  return (
    <>
      <Confetti show={confetti} />
      <div
        id={'prayer-' + prayer.id}
        style={{
          backgroundColor: 'var(--color-white)',
          borderRadius: 20, padding: '16px 18px',
          border: isAnswered ? '1.5px solid var(--color-accent)' : '1px solid var(--color-border)',
          boxShadow: 'var(--shadow-sm)',
          marginBottom: 2,
        }}
      >
        {prayer.kind !== KIND_OIKOS && (
          <ModerationHiddenNotice contentType="personal_prayer_request" contentId={prayer.id} hiddenAt={prayer.raw?.moderation_hidden_at} />
        )}
        {/* Kopf: Avatar + Name + Zeit + Menü */}
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, marginBottom: 12 }}>
          {prayer.ownerId ? (
            <button
              onClick={() => navigate(`/user/${prayer.ownerId}`)}
              style={{ border: 'none', background: 'none', padding: 0, cursor: 'pointer', flexShrink: 0 }}
            >
              <AvatarBubble name={name} size={42} isChristian={author?.is_christian} avatarUrl={author?.avatar_url} />
            </button>
          ) : (
            <AvatarBubble name={name} size={42} isChristian={author?.is_christian} avatarUrl={author?.avatar_url} />
          )}
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginBottom: 2 }}>
              {prayer.ownerId ? (
                <button
                  onClick={() => navigate(`/user/${prayer.ownerId}`)}
                  style={{ border: 'none', background: 'none', padding: 0, cursor: 'pointer', textAlign: 'left' }}
                >
                  <p style={{ fontFamily: 'var(--font-ui)', fontSize: 15, fontWeight: 700, color: 'var(--color-text)', margin: 0, lineHeight: 1.2 }}>
                    {name}
                  </p>
                </button>
              ) : (
                <p style={{ fontFamily: 'var(--font-ui)', fontSize: 15, fontWeight: 700, color: 'var(--color-text)', margin: 0, lineHeight: 1.2 }}>
                  {name}
                </p>
              )}
              {author?.gender === 'brother' && !isOwner && <span style={genderBadge}>{t('Bruder')}</span>}
              {author?.gender === 'sister' && !isOwner && <span style={genderBadge}>{t('Schwester')}</span>}
              {isAnswered && (
                <span style={{ ...genderBadge, backgroundColor: 'var(--color-accent-light)', color: 'var(--color-accent-dark)', fontWeight: 700 }}>{t('🎉 Erhört')}</span>
              )}
              {cat && <span style={genderBadge}>{cat.emoji} {cat.label}</span>}
              {sourceLabel && <span style={genderBadge}>{sourceLabel}</span>}
              {extraBadge && (
                <span style={{ ...genderBadge, color: extraBadge.color || 'var(--color-text-secondary)', borderColor: extraBadge.color || 'var(--color-border)' }}>
                  {extraBadge.label}
                </span>
              )}
            </div>
            <p style={{ fontSize: 11, fontWeight: 500, color: 'var(--color-text-tertiary)', margin: 0 }}>
              {!isOwner && author?.username ? `@${author.username} · ` : ''}{timeAgo(prayer.createdAt)}
            </p>
          </div>

          {/* Anpinnen + ⋯ (Besitzer) */}
          {isOwner && (
            <div style={{ display: 'flex', alignItems: 'center', flexShrink: 0 }}>
              <button
                onClick={() => onUpdate?.(prayer, { is_pinned: !prayer.isPinned })}
                title={prayer.isPinned ? t('Nicht mehr anpinnen') : t('Oben anpinnen')}
                style={iconBtn(prayer.isPinned ? 'var(--color-accent)' : 'var(--color-text-tertiary)')}
              >
                <Pin size={16} fill={prayer.isPinned ? 'var(--color-accent)' : 'none'} />
              </button>
            </div>
          )}
        </div>

        {/* Titel */}
        <h3 style={{
          fontFamily: 'var(--font-ui)', fontSize: 17, fontWeight: 700,
          color: isAnswered ? 'var(--color-text-secondary)' : 'var(--color-text)',
          margin: `0 0 ${desc ? 8 : 0}px`, lineHeight: 1.3,
          textDecoration: isAnswered ? 'line-through' : 'none',
        }}>
          {prayer.title}
        </h3>

        {text}

        {origin}

        {/* Gebets-Zeile */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginTop: 16, paddingTop: 12, borderTop: '1px solid var(--color-border)' }}>
          <button
            onClick={() => peopleCount > 0 && setShowPrayedBy(true)}
            style={{ display: 'flex', alignItems: 'center', gap: 8, border: 'none', background: 'none', padding: 0, cursor: peopleCount > 0 ? 'pointer' : 'default', minWidth: 0, textAlign: 'left' }}
          >
            {peopleCount > 0 ? (
              <>
                <OverlappingPrayerAvatars prayersByUser={prayersByUser} currentUserId={currentUserId} />
                <span style={{ fontFamily: 'var(--font-ui)', fontSize: 13.5, fontWeight: 500, color: 'var(--color-text-secondary)', lineHeight: 1.35 }}>
                  <span style={{ whiteSpace: 'nowrap' }}>{peopleCount} {peopleCount === 1 ? t('Person') : t('Personen')} ·</span>{' '}
                  <span style={{ whiteSpace: 'nowrap' }}>{totalCount} {totalCount === 1 ? t('Gebet') : t('Gebete')}</span>
                </span>
              </>
            ) : engagementPending ? (
              // Platzhalter statt „Noch keine Gebete", solange die Zahlen laden
              <span aria-hidden="true" className="animate-pulse" style={{ display: 'inline-block', width: 150, height: 26, borderRadius: 20, backgroundColor: 'var(--color-bg-secondary)', border: '1px solid var(--color-border)' }} />
            ) : (
              <span style={{ fontFamily: 'var(--font-ui)', fontSize: 13.5, color: 'var(--color-text-tertiary)', whiteSpace: 'nowrap' }}>{t('Noch keine Gebete')}</span>
            )}
          </button>

          <button onClick={handlePray} style={prayBtn}>{t('🙏 Beten')}</button>
        </div>

        {/* Letztes Gebet – eigenes und fremdes */}
        <div style={{ display: 'flex', gap: 14, marginTop: 8, flexWrap: 'wrap', visibility: engagementPending ? 'hidden' : 'visible' }}>
          <span style={{ fontFamily: 'var(--font-ui)', fontSize: 12, color: 'var(--color-text-tertiary)' }}>{t('Du:')}{' '}{formatLastPrayed(myLastPrayedAt)}
          </span>
          <span style={{ fontFamily: 'var(--font-ui)', fontSize: 12, color: 'var(--color-text-tertiary)' }}>{t('Andere:')}{' '}{formatLastPrayed(othersLastPrayedAt)}
          </span>
        </div>

        {/* Aktionen: Kommentar · Liste · Weiterleiten · Besitzer-Menü */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 'clamp(5px, 2vw, 8px)', marginTop: 12, paddingTop: 10, borderTop: '1px solid var(--color-border)' }}>
          <button onClick={() => setShowComments(v => !v)} style={actionBtn}>
            <MessageCircle size={14} />{t('Kommentar')}{commentList.length > 0 ? ` · ${commentList.length}` : ''}
            {showComments ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
          </button>

          <button onClick={() => onForward?.(prayer)} aria-label={t('Teilen')} style={actionBtn}>
            <Share2 size={14} />{t('Teilen')}
          </button>

          <div style={{ marginLeft: 'auto', flexShrink: 0 }}>
            <button ref={menuBtnRef} onClick={() => setShowMenu(v => !v)} aria-label={t('Weitere Optionen')} style={{ ...actionBtn, padding: '6px 10px' }}>
              <MoreVertical size={16} />
            </button>
            {menu}
          </div>
        </div>
        {moderation}

        {comments}
      </div>

      {sheets}
    </>
  )
}

const genderBadge = {
  fontFamily: 'var(--font-ui)', fontSize: 11, padding: '2px 8px', borderRadius: 20,
  backgroundColor: 'var(--color-fill)', color: 'var(--color-text-secondary)',
  fontWeight: 600, border: '1px solid transparent', whiteSpace: 'nowrap',
}
const iconBtn = color => ({
  border: 'none', background: 'none', cursor: 'pointer', padding: 6,
  borderRadius: '50%', color, display: 'flex',
})
const linkBtn = {
  border: 'none', background: 'none', cursor: 'pointer', fontFamily: 'var(--font-ui)',
  fontSize: 13, color: 'var(--color-accent-dark)', fontWeight: 600, padding: '4px 0', marginTop: 2,
}
const prayBtn = {
  display: 'flex', alignItems: 'center', gap: 6, padding: '9px 18px', borderRadius: 999,
  border: 'none', backgroundColor: 'var(--color-accent)',
  color: 'var(--color-on-accent)', fontFamily: 'var(--font-ui)', fontSize: 14, fontWeight: 700,
  cursor: 'pointer', flexShrink: 0, whiteSpace: 'nowrap',
}
const actionBtn = {
  display: 'flex', alignItems: 'center', gap: 6, padding: '8px clamp(9px, 3.4vw, 14px)', borderRadius: 999, whiteSpace: 'nowrap',
  border: 'none', background: 'var(--color-fill)',
  color: 'var(--color-text-secondary)', fontSize: 13, fontWeight: 600, cursor: 'pointer',
}
const commentActionLink = {
  display: 'flex', alignItems: 'center', gap: 4, border: 'none', background: 'none', whiteSpace: 'nowrap',
  cursor: 'pointer', fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: 600,
  color: 'var(--color-text-secondary)', padding: '3px 0',
}
