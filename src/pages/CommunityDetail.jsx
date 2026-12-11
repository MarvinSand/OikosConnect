import { useState, lazy, Suspense, useEffect, useRef } from 'react'
import { useParams, useNavigate, useSearchParams } from 'react-router-dom'
import {
  ArrowLeft, Settings, Copy, LogOut,
  MoreVertical, Shield, Plus, Trash2, MapPin, Clock, Pin, Globe, Lock, Users,
  ShieldOff, UserMinus, User, MessageSquare, RefreshCw, Pencil, X, Check, ChevronRight,
  MessageCircle, CalendarDays, HandHeart, HelpCircle, QrCode, Video, Network
} from 'lucide-react'
import CommunityLinksPanel from '../components/community/CommunityLinksPanel'
import CommunityParentRequest from '../components/community/CommunityParentRequest'
import { useCommunityLinks } from '../hooks/useCommunityLinks'
const CallRoomsPanel = lazy(() => import('../components/community/CallRoomsPanel'))
import QrShareSheet from '../components/common/QrShareSheet'
import { communityLink } from '../lib/qrLinks'
import CommunityTabs from '../components/community/CommunityTabs'
import MemberAvatarStack from '../components/community/MemberAvatarStack'
import { useSheetDismiss } from '../hooks/useSheetDismiss'
import StudyScheduleEditor, { emptySchedule, scheduleInvalid, scheduleToRow } from '../components/bible/StudyScheduleEditor'
import { nextOccurrenceRange, formatRecurrenceLabel } from '../lib/recurrence'
import MembersSheet from '../components/community/MembersSheet'
import { communityCover, getInitials as getCommunityInitials } from '../lib/communityTheme'
import { useAuth } from '../hooks/useAuth'
import { useCommunityDetail } from '../hooks/useCommunityDetail'
import { useCommunities } from '../hooks/useCommunities'
import { useCommunityPrayers } from '../hooks/useCommunityPrayers'
import PrayerCardList from '../components/prayer/PrayerCardList'
import { useToast } from '../context/ToastContext'
import { supabase } from '../lib/supabase'
import { compressImage } from '../lib/image'
import AnchoredMenu, { anchoredMenuItemStyle } from '../components/common/AnchoredMenu'
import ModerationSheet from '../components/common/ModerationSheet'
import AdminContentMenuItems from '../components/moderation/AdminContentMenuItems'
import ModerationHiddenNotice from '../components/moderation/ModerationHiddenNotice'
import AdminHighlightMenuItem from '../components/moderation/AdminHighlightMenuItem'
import { useModerationDeleted } from '../lib/moderationState'
import { useIsAppAdmin } from '../hooks/useIsAppAdmin'
import { useT, tr, getLang } from '../i18n'
const AddressAutocomplete = lazy(() => import('../components/common/AddressAutocomplete'))
import CommunityLocationsEditor from '../components/community/CommunityLocationsEditor'
// Community-Chat = derselbe Chat wie in Direktnachrichten (Long-Press-Menü, Reaktionen,
// Antworten, Weiterleiten, Pinnen, Gebet/Vers/Foto) – erst beim Öffnen des Chat-Tabs laden
const ChatPanel = lazy(() => import('./ConversationView'))
const RequestJoinSheet = lazy(() => import('../components/community/CommunitySheets').then(m => ({ default: m.RequestJoinSheet })))

// ─── Shared header styles ─────────────────────────────────────
const glassBtn = {
  width: 38, height: 38, borderRadius: '50%', flexShrink: 0,
  display: 'flex', alignItems: 'center', justifyContent: 'center',
  border: 'none', cursor: 'pointer',
  backgroundColor: 'rgba(0,0,0,0.28)', backdropFilter: 'blur(6px)',
}
const plainHeaderBtn = {
  width: 38, height: 38, borderRadius: '50%', flexShrink: 0,
  display: 'flex', alignItems: 'center', justifyContent: 'center',
  border: 'none', cursor: 'pointer', backgroundColor: 'transparent',
}
const metaChip = {
  display: 'inline-flex', alignItems: 'center', gap: 5,
  fontFamily: 'Lora, serif', fontSize: 11.5, fontWeight: 600,
  color: 'var(--color-text-secondary)', backgroundColor: 'var(--color-bg-secondary)',
  border: '1px solid var(--color-border)', padding: '4px 10px', borderRadius: 999,
}

// ─── Helpers ──────────────────────────────────────────────────
function timeAgo(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  const now = new Date()
  const diffMs = now - d
  const diffMin = Math.floor(diffMs / 60000)
  if (diffMin < 1) return tr('gerade')
  if (diffMin < 60) return tr('vor {n} Min.', { n: diffMin })
  const diffH = Math.floor(diffMin / 60)
  if (diffH < 24) return tr('vor {n} Std.', { n: diffH })
  return d.toLocaleDateString((getLang() === 'en' ? 'en-US' : 'de-DE'), { day: 'numeric', month: 'short' })
}

// ─── Avatar ───────────────────────────────────────────────────
function Avatar({ name, size = 38, isChristian, avatarUrl }) {
  const initials = (name || '?').trim().split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase()
  if (avatarUrl) {
    return <img src={avatarUrl} alt="" style={{ width: size, height: size, borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }} />
  }
  return (
    <div style={{
      width: size, height: size, borderRadius: '50%', flexShrink: 0,
      backgroundColor: isChristian ? 'var(--color-accent)' : 'var(--color-warm-1)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      color: 'var(--color-bg)', fontFamily: 'Lora, serif', fontSize: size * 0.33, fontWeight: 700,
    }}>
      {initials}
    </div>
  )
}

// ─── Post Card (Redesigned) ───────────────────────────────────

function CommunityReportsTab({ communityId }) {
  const { t } = useT()
  const { showToast } = useToast()
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)

  async function load() {
    setLoading(true)
    const { data, error } = await supabase
      .from('content_reports')
      .select('id, content_type, content_id, reason, status, target_author_id, created_at, action_taken')
      .eq('community_id', communityId)
      .eq('status', 'open')
      .order('created_at', { ascending: false })
      .limit(100)
    if (error) showToast(t('Meldungen laden fehlgeschlagen'), 'error')
    setRows(data || [])
    setLoading(false)
  }

  useEffect(() => { load() }, [communityId])

  async function act(row, kind) {
    setBusy(true)
    try {
      if (kind === 'hide') {
        const { error } = await supabase.rpc('moderation_hide_content', {
          p_content_type: row.content_type, p_content_id: row.content_id, p_note: note || null,
        })
        if (error) throw error
      }
      if (kind === 'delete') {
        const { error } = await supabase.rpc('moderation_soft_delete_content', {
          p_content_type: row.content_type, p_content_id: row.content_id, p_note: note || null,
        })
        if (error) throw error
      }
      const { error } = await supabase.rpc('moderation_resolve_report', {
        p_report_id: row.id,
        p_status: kind === 'dismiss' ? 'dismissed' : 'resolved',
        p_action_taken: kind,
        p_note: note || null,
      })
      if (error) throw error
      showToast(t('Erledigt'))
      setNote('')
      await load()
    } catch (e) {
      showToast(e.message || t('Fehler'), 'error')
    }
    setBusy(false)
  }

  if (loading) return <p style={{ padding: 16, color: 'var(--color-text-secondary)' }}>{t('Laden…')}</p>
  if (rows.length === 0) return (
    // Gleiches Muster wie die leeren Zustände der anderen Tabs
    <div style={{ textAlign: 'center', padding: '30px 16px' }}>
      <p style={{ fontSize: 32, margin: '0 0 8px' }}>🛡️</p>
      <p style={{ fontFamily: 'Lora, serif', fontSize: 13, color: 'var(--color-text-muted)', fontStyle: 'italic', margin: 0 }}>{t('Keine offenen Meldungen in dieser Community.')}</p>
    </div>
  )

  return (
    <div style={{ padding: 12 }}>
      <textarea value={note} onChange={e => setNote(e.target.value)} placeholder={t('Notiz (optional)…')} rows={2}
        style={{ width: '100%', boxSizing: 'border-box', padding: 10, borderRadius: 10, border: '1px solid var(--color-border)', marginBottom: 12, fontSize: 13 }} />
      {rows.map(r => (
        <div key={r.id} style={{ background: 'var(--color-white)', border: '1px solid var(--color-border)', borderRadius: 12, padding: 12, marginBottom: 10 }}>
          <div style={{ fontWeight: 700, fontSize: 13 }}>{r.content_type}</div>
          <div style={{ fontSize: 12, color: 'var(--color-text-secondary)', margin: '4px 0 8px' }}>{r.reason}</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            <button disabled={busy} onClick={() => act(r, 'dismiss')} style={{ fontSize: 12, padding: '6px 10px', borderRadius: 8, border: '1px solid var(--color-border)', background: 'var(--color-bg)', cursor: 'pointer' }}>{t('Verwerfen')}</button>
            <button disabled={busy} onClick={() => act(r, 'hide')} style={{ fontSize: 12, padding: '6px 10px', borderRadius: 8, border: '1px solid var(--color-border)', background: 'var(--color-bg)', cursor: 'pointer' }}>{t('Verstecken')}</button>
            <button disabled={busy} onClick={() => act(r, 'delete')} style={{ fontSize: 12, padding: '6px 10px', borderRadius: 8, border: '1px solid var(--color-border)', background: 'var(--color-bg)', color: '#C0392B', cursor: 'pointer' }}>{t('Löschen')}</button>
          </div>
        </div>
      ))}
    </div>
  )
}

function PostCard({ post, currentUserId, isAdmin, onDelete, onTogglePin, canHighlight = false }) {
  const { t } = useT()
  const [showFull, setShowFull] = useState(false)
  const [openMenu, setOpenMenu] = useState(false)
  const [showModeration, setShowModeration] = useState(false)
  const menuBtnRef = useRef(null)
  const { isAppAdmin } = useIsAppAdmin()
  const moderationDeleted = useModerationDeleted('community_post', post.id)
  const name = post.profiles?.full_name || post.profiles?.username || tr('Unbekannt')
  const isPinned = post.is_pinned
  const isOwn = post.author_id === currentUserId
  const longContent = post.content && post.content.length > 200

  if (moderationDeleted) return null

  return (
    <div style={{
      backgroundColor: isPinned ? 'rgba(201,168,76,0.05)' : 'var(--color-white)',
      borderRadius: 14,
      padding: '14px 16px',
      marginBottom: 12,
      border: `1px solid ${isPinned ? 'var(--color-accent)' : 'var(--color-warm-3)'}`,
      borderLeft: `4px solid ${isPinned ? 'var(--color-accent)' : 'var(--color-warm-1)'}`,
      boxShadow: '0 1px 4px rgba(58,46,36,0.06)',
      position: 'relative',
    }}>
      <ModerationHiddenNotice contentType="community_post" contentId={post.id} hiddenAt={post.moderation_hidden_at} show={isAppAdmin || isAdmin} />
      {isPinned && (
        <div style={{ position: 'absolute', top: 10, right: 44, display: 'flex', alignItems: 'center', gap: 4 }}>
          <span style={{ fontFamily: 'Lora, serif', fontSize: 10, fontWeight: 600, color: 'var(--color-gold-text)', backgroundColor: 'rgba(201,168,76,0.15)', padding: '2px 7px', borderRadius: 20 }}>{t('📌 Angepinnt')}</span>
        </div>
      )}

      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, marginBottom: 10 }}>
        <Avatar name={name} size={36} isChristian={post.profiles?.is_christian} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <p style={{ fontFamily: 'Lora, serif', fontSize: 13, fontWeight: 600, color: 'var(--color-text)', margin: '0 0 1px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{name}</p>
          <p style={{ fontFamily: 'Lora, serif', fontSize: 11, color: 'var(--color-text-light)', margin: 0 }}>{timeAgo(post.created_at)}</p>
        </div>

        <div style={{ flexShrink: 0 }}>
          <button ref={menuBtnRef} onClick={() => setOpenMenu(v => !v)} style={{ border: 'none', background: 'none', cursor: 'pointer', padding: 4, color: 'var(--color-text-light)' }}>
            <MoreVertical size={15} />
          </button>
          {openMenu && (
            <AnchoredMenu anchorRef={menuBtnRef} onClose={() => setOpenMenu(false)} minWidth={200}>
              {isAdmin && (
                <button
                  onClick={() => { setOpenMenu(false); onTogglePin(post.id, !isPinned) }}
                  style={anchoredMenuItemStyle}
                >
                  <Pin size={13} /> {isPinned ? t('Loslösen') : t('Anpinnen')}
                </button>
              )}
              {(isAdmin || isOwn) && (
                <button
                  onClick={() => { setOpenMenu(false); onDelete(post.id) }}
                  style={{ ...anchoredMenuItemStyle, color: '#C0392B' }}
                >
                  <Trash2 size={13} />{' '}{t('Löschen')}</button>
              )}
              {!isOwn && (
                <button
                  onClick={() => { setOpenMenu(false); setShowModeration(true) }}
                  style={{ ...anchoredMenuItemStyle, color: '#C0392B' }}
                >{t('Melden')}</button>
              )}
              {canHighlight && (
                <AdminHighlightMenuItem kind="community_post" refId={post.id} label={post.title || post.content} onClose={() => setOpenMenu(false)} />
              )}
              {(isAppAdmin || isAdmin) && !isOwn && (
                <AdminContentMenuItems
                  contentType="community_post"
                  contentId={post.id}
                  hiddenAt={post.moderation_hidden_at}
                  onClose={() => setOpenMenu(false)}
                />
              )}
            </AnchoredMenu>
          )}
          {showModeration && (
            <ModerationSheet
              contentType="community_post"
              contentId={post.id}
              authorId={post.author_id}
              authorName={name}
              onClose={() => setShowModeration(false)}
            />
          )}
        </div>
      </div>

      {post.title && (
        <p style={{ fontFamily: 'Lora, serif', fontSize: 16, fontWeight: 700, color: 'var(--color-text)', margin: '0 0 6px', lineHeight: 1.4 }}>
          {post.title}
        </p>
      )}

      <p style={{ fontFamily: 'Lora, serif', fontSize: 14, color: 'var(--color-text)', margin: 0, lineHeight: 1.7, whiteSpace: 'pre-wrap', wordBreak: 'break-word', overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: showFull ? 'unset' : 6, WebkitBoxOrient: 'vertical' }}>
        {post.content}
      </p>
      {longContent && !showFull && (
        <button onClick={() => setShowFull(true)} style={{ border: 'none', background: 'none', cursor: 'pointer', fontFamily: 'Lora, serif', fontSize: 12, color: 'var(--color-warm-1)', padding: '4px 0 0', fontStyle: 'italic' }}>{t('Mehr anzeigen…')}</button>
      )}
    </div>
  )
}

// ─── Create Announcement Sheet (Admin) ───────────────────────
function CreateAnnouncementSheet({ onClose, onSubmit, canPin = false }) {
  const { t } = useT()
  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [isPinned, setIsPinned] = useState(false)
  const [saving, setSaving] = useState(false)

  async function handleSubmit() {
    if (!content.trim()) return
    setSaving(true)
    await onSubmit({ title: title.trim() || null, content: content.trim(), is_pinned: canPin && isPinned })
    setSaving(false)
    onClose()
  }

  return (
    <>
      <div onClick={onClose} style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(58,46,36,0.35)', zIndex: 60 }} />
      <div style={{ position: 'fixed', bottom: 0, left: '50%', transform: 'translateX(-50%)', width: '100%', maxWidth: 480, backgroundColor: 'var(--color-white)', borderRadius: '20px 20px 0 0', zIndex: 70, padding: '16px 20px 48px', animation: 'sheetSlideUp 0.25s ease-out', maxHeight: '85vh', overflowY: 'auto' }}>
        <div style={{ width: 36, height: 4, borderRadius: 2, backgroundColor: 'var(--color-warm-3)', margin: '0 auto 18px' }} />
        <h3 style={sheetTitle}>{t('Ankündigung schreiben')}</h3>

        <label style={lbl}>{t('Titel (optional)')}</label>
        <input type="text" value={title} onChange={e => setTitle(e.target.value)} placeholder={t('z.B. Wichtige Info')} style={inp} />

        <label style={{ ...lbl, marginTop: 12 }}>{t('Inhalt *')}</label>
        <textarea
          autoFocus
          value={content}
          onChange={e => setContent(e.target.value.slice(0, 1000))}
          placeholder={t('Was möchtest du mitteilen?')}
          rows={5}
          style={{ ...inp, resize: 'vertical' }}
        />
        <p style={{ fontFamily: 'Lora, serif', fontSize: 11, color: 'var(--color-text-light)', textAlign: 'right', marginTop: 2 }}>{content.length}/1000</p>

        {canPin && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 12, padding: '10px 12px', borderRadius: 12, backgroundColor: 'var(--color-warm-4)', border: '1px solid var(--color-warm-3)' }}>
          <div>
            <p style={{ fontFamily: 'Lora, serif', fontSize: 13, fontWeight: 600, color: 'var(--color-text)', margin: '0 0 1px' }}>{t('📌 Anpinnen')}</p>
            <p style={{ fontFamily: 'Lora, serif', fontSize: 11, color: 'var(--color-text-muted)', margin: 0 }}>{t('Immer oben anzeigen')}</p>
          </div>
          <button
            onClick={() => setIsPinned(v => !v)}
            style={{ width: 44, height: 26, borderRadius: 13, border: 'none', backgroundColor: isPinned ? 'var(--color-accent)' : 'var(--color-warm-3)', cursor: 'pointer', position: 'relative', transition: 'background-color 0.2s', flexShrink: 0 }}
          >
            <div style={{ width: 20, height: 20, borderRadius: '50%', backgroundColor: 'white', position: 'absolute', top: 3, left: isPinned ? 21 : 3, transition: 'left 0.2s', boxShadow: '0 1px 3px rgba(0,0,0,0.2)' }} />
          </button>
        </div>
        )}

        <button
          onClick={handleSubmit}
          disabled={!content.trim() || saving}
          style={{ width: '100%', padding: '13px 0', borderRadius: 14, border: 'none', marginTop: 18, backgroundColor: content.trim() ? 'var(--color-warm-1)' : 'var(--color-warm-3)', color: 'var(--color-bg)', fontFamily: 'Lora, serif', fontSize: 15, fontWeight: 600, cursor: content.trim() ? 'pointer' : 'not-allowed' }}
        >
          {saving ? t('Veröffentliche…') : t('Veröffentlichen')}
        </button>
      </div>
    </>
  )
}

// ─── Event Card (Redesigned) ──────────────────────────────────
function EventCard({ event, myStatus, onRsvp, currentUserId, isAdmin, onDelete }) {
  const { t } = useT()
  const [showModeration, setShowModeration] = useState(false)
  const occ = event.recurrence_freq ? nextOccurrenceRange(event) : null
  const date = occ?.start || new Date(event.starts_at)
  const recurLabel = formatRecurrenceLabel(event)
  const dayNum = date.getDate()
  const monthStr = date.toLocaleDateString((getLang() === 'en' ? 'en-US' : 'de-DE'), { month: 'short' })
  const weekdayStr = date.toLocaleDateString((getLang() === 'en' ? 'en-US' : 'de-DE'), { weekday: 'long' })
  const timeStr = date.toLocaleTimeString((getLang() === 'en' ? 'en-US' : 'de-DE'), { hour: '2-digit', minute: '2-digit' })
  const isPast = event.recurrence_freq ? !occ : date < new Date()
  const isOwn = event.created_by === currentUserId

  const rsvpOptions = [
    { status: 'going', label: t('✓ Dabei'), activeColor: 'var(--color-accent)' },
    { status: 'maybe', label: t('? Vielleicht'), activeColor: 'var(--color-accent)' },
    { status: 'not_going', label: t('✗ Absagen'), activeColor: '#C0392B' },
  ]

  return (
    <div style={{ backgroundColor: 'var(--color-white)', borderRadius: 16, marginBottom: 12, border: '1px solid var(--color-warm-3)', overflow: 'hidden', opacity: isPast ? 0.65 : 1, boxShadow: '0 2px 8px rgba(58,46,36,0.07)' }}>
      <div style={{ display: 'flex', alignItems: 'stretch', padding: '14px 14px 10px' }}>
        {/* Date block */}
        <div style={{ width: 54, backgroundColor: 'var(--color-warm-4)', borderRadius: 12, padding: '8px 4px', textAlign: 'center', flexShrink: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', marginRight: 14 }}>
          <p style={{ fontFamily: 'Lora, serif', fontSize: 24, fontWeight: 700, color: 'var(--color-warm-1)', margin: 0, lineHeight: 1 }}>{dayNum}</p>
          <p style={{ fontFamily: 'Lora, serif', fontSize: 10, color: 'var(--color-text-muted)', margin: '2px 0 0', textTransform: 'uppercase', letterSpacing: '0.5px' }}>{monthStr}</p>
          <p style={{ fontFamily: 'Lora, serif', fontSize: 9, color: 'var(--color-text-light)', margin: '2px 0 0' }}>{weekdayStr.slice(0, 2)}.</p>
        </div>

        {/* Event info */}
        <div style={{ flex: 1, minWidth: 0 }}>
          <p style={{ fontFamily: 'Lora, serif', fontSize: 15, fontWeight: 700, color: 'var(--color-text)', margin: '0 0 5px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{event.title}</p>
          <p style={{ fontFamily: 'Lora, serif', fontSize: 12, color: 'var(--color-text-muted)', margin: '0 0 3px', display: 'flex', alignItems: 'center', gap: 5 }}>
            <Clock size={11} />{' '}{t('{weekdayStr}, {timeStr} Uhr', { weekdayStr, timeStr })}</p>
          {recurLabel && (
            <p style={{ fontFamily: 'Lora, serif', fontSize: 11, color: 'var(--color-accent-dark)', margin: '0 0 3px', fontWeight: 600 }}>🔁 {recurLabel}</p>
          )}
          {event.location && (
            <p style={{ fontFamily: 'Lora, serif', fontSize: 12, color: 'var(--color-text-muted)', margin: '0 0 3px', display: 'flex', alignItems: 'center', gap: 5 }}>
              <MapPin size={11} /> {event.location}
            </p>
          )}
          {event.description && (
            <p style={{ fontFamily: 'Lora, serif', fontSize: 12, color: 'var(--color-text-light)', margin: '4px 0 0', fontStyle: 'italic', lineHeight: 1.5 }}>{event.description}</p>
          )}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, flexShrink: 0, alignSelf: 'flex-start' }}>
          {(isOwn || isAdmin) && (
            <button onClick={() => onDelete(event.id)} style={{ border: 'none', background: 'none', cursor: 'pointer', padding: 4, color: 'var(--color-text-light)' }}>
              <Trash2 size={14} />
            </button>
          )}
          {!isOwn && (
            <button onClick={() => setShowModeration(true)} aria-label={t('Melden')} style={{ border: 'none', background: 'none', cursor: 'pointer', padding: 4, color: 'var(--color-text-light)', fontSize: 11, fontFamily: 'Lora, serif' }}>{t('Melden')}</button>
          )}
        </div>
        {showModeration && (
          <ModerationSheet
            contentType="community_event"
            contentId={event.id}
            authorId={event.created_by}
            authorName={t('Event')}
            onClose={() => setShowModeration(false)}
          />
        )}
      </div>

      {!isPast && (
        <div style={{ display: 'flex', gap: 0, borderTop: '1px solid var(--color-warm-3)' }}>
          {rsvpOptions.map(({ status, label, activeColor }, i) => (
            <button
              key={status}
              onClick={() => onRsvp(event.id, myStatus === status ? null : status)}
              style={{
                flex: 1, padding: '9px 0', cursor: 'pointer',
                border: 'none',
                borderRight: i < 2 ? '1px solid var(--color-warm-3)' : 'none',
                backgroundColor: myStatus === status ? activeColor : 'transparent',
                color: myStatus === status ? 'white' : 'var(--color-text-muted)',
                fontFamily: 'Lora, serif', fontSize: 12,
                fontWeight: myStatus === status ? 600 : 400,
                transition: 'all 0.15s',
              }}
            >
              {label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

// ─── Create Event Form ────────────────────────────────────────
function CreateEventForm({ onClose, onSubmit }) {
  const { t } = useT()
  const [title, setTitle] = useState('')
  const [sched, setSched] = useState(() => ({ ...emptySchedule(), recurrence_freq: null, recurrence_weekdays: [] }))
  const sheetRef = useSheetDismiss(onClose, 'translateX(-50%)')
  const [location, setLocation] = useState('')
  const [description, setDescription] = useState('')
  const [saving, setSaving] = useState(false)
  const { showToast } = useToast()

  async function handleSubmit() {
    if (!title.trim() || scheduleInvalid(sched)) return
    setSaving(true)
    const { error } = await onSubmit({ title: title.trim(), ...scheduleToRow(sched), location: location.trim() || null, description: description.trim() || null })
    if (!error) { showToast(t('Termin erstellt ✓')); onClose() }
    else showToast(t('Fehler beim Erstellen'), 'error')
    setSaving(false)
  }

  const canSubmit = title.trim() && !scheduleInvalid(sched)
  return (
    <>
      <div onClick={onClose} style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(58,46,36,0.35)', zIndex: 60 }} />
      <div ref={sheetRef} style={{ position: 'fixed', bottom: 0, left: '50%', transform: 'translateX(-50%)', width: '100%', maxWidth: 480, maxHeight: '90vh', overflowY: 'auto', backgroundColor: 'var(--color-white)', borderRadius: '20px 20px 0 0', zIndex: 70, padding: '16px 20px calc(48px + env(safe-area-inset-bottom, 0px))', animation: 'sheetSlideUp 0.25s ease-out' }}>
        <div data-sheet-drag style={{ touchAction: 'none', margin: '-16px -20px 0', padding: '16px 20px 0' }}>
          <div style={{ width: 36, height: 4, borderRadius: 2, backgroundColor: 'var(--color-warm-3)', margin: '0 auto 18px' }} />
          <h3 style={sheetTitle}>{t('Termin erstellen')}</h3>
        </div>
        <label style={lbl}>{t('Titel *')}</label>
        <input autoFocus type="text" value={title} onChange={e => setTitle(e.target.value)} placeholder={t('z.B. Hauskreis')} style={inp} />
        <div style={{ marginTop: 12 }}>
          <StudyScheduleEditor value={sched} onChange={setSched} />
        </div>
        <label style={{ ...lbl, marginTop: 12 }}>{t('Ort')}</label>
        <input type="text" value={location} onChange={e => setLocation(e.target.value)} placeholder={t('z.B. Gemeindehaus')} style={inp} />
        <label style={{ ...lbl, marginTop: 12 }}>{t('Beschreibung')}</label>
        <textarea value={description} onChange={e => setDescription(e.target.value)} placeholder={t('Was erwartet euch?')} rows={2} style={{ ...inp, resize: 'none' }} />
        <button onClick={handleSubmit} disabled={!canSubmit || saving} style={{ width: '100%', padding: '13px 0', borderRadius: 14, border: 'none', marginTop: 18, backgroundColor: canSubmit ? 'var(--color-warm-1)' : 'var(--color-warm-3)', color: 'var(--color-bg)', fontFamily: 'Lora, serif', fontSize: 15, fontWeight: 600, cursor: canSubmit ? 'pointer' : 'not-allowed' }}>
          {saving ? t('Erstelle…') : t('Termin erstellen')}
        </button>
      </div>
    </>
  )
}


// ─── Add Prayer Sheet ─────────────────────────────────────────
function AddPrayerSheet({ onClose, onSubmit }) {
  const { t } = useT()
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [saving, setSaving] = useState(false)

  async function handleSubmit() {
    if (!title.trim()) return
    setSaving(true)
    await onSubmit(title.trim(), description.trim() || null)
    setSaving(false)
    onClose()
  }

  return (
    <>
      <div onClick={onClose} style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(58,46,36,0.35)', zIndex: 60 }} />
      <div style={{ position: 'fixed', bottom: 0, left: '50%', transform: 'translateX(-50%)', width: '100%', maxWidth: 480, backgroundColor: 'var(--color-white)', borderRadius: '20px 20px 0 0', zIndex: 70, padding: '16px 20px 48px', animation: 'sheetSlideUp 0.25s ease-out' }}>
        <div style={{ width: 36, height: 4, borderRadius: 2, backgroundColor: 'var(--color-warm-3)', margin: '0 auto 18px' }} />
        <h3 style={sheetTitle}>{t('🙏 Gebet teilen')}</h3>
        <label style={lbl}>{t('Worum geht es? *')}</label>
        <input autoFocus type="text" value={title} onChange={e => setTitle(e.target.value)} placeholder={t('z.B. Heilung für meine Mutter')} style={inp} onKeyDown={e => e.key === 'Enter' && !e.shiftKey && handleSubmit()} />
        <label style={{ ...lbl, marginTop: 12 }}>{t('Beschreibung (optional)')}</label>
        <textarea value={description} onChange={e => setDescription(e.target.value.slice(0, 500))} placeholder={t('Mehr Details…')} rows={3} style={{ ...inp, resize: 'none' }} />
        <button onClick={handleSubmit} disabled={!title.trim() || saving} style={{ width: '100%', padding: '13px 0', borderRadius: 14, border: 'none', marginTop: 18, backgroundColor: title.trim() ? 'var(--color-warm-1)' : 'var(--color-warm-3)', color: 'var(--color-bg)', fontFamily: 'Lora, serif', fontSize: 15, fontWeight: 600, cursor: title.trim() ? 'pointer' : 'not-allowed' }}>
          {saving ? t('Teile…') : t('Gebet teilen 🙏')}
        </button>
      </div>
    </>
  )
}

// ─── Fragen an die Gemeinde ────────────────────────────────────
// ─── Beitrittsanfrage im Chat ─────────────────────────────────
// Admins nehmen an oder lehnen ab (Ablehnung optional mit Text); alle
// Mitglieder sehen den Stand. Status kommt live aus community_join_requests.
function formatDateTime(iso) {
  if (!iso) return ''
  return new Date(iso).toLocaleString(getLang() === 'en' ? 'en-US' : 'de-DE', {
    day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
  })
}

function JoinRequestCard({ msg, isAdmin, onDecide }) {
  const { t } = useT()
  const { user } = useAuth()
  const [req, setReq] = useState(null)
  const [deciderName, setDeciderName] = useState('')
  const [declining, setDeclining] = useState(false)
  const [approving, setApproving] = useState(false)
  const [history, setHistory] = useState('all')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const name = msg.profiles?.full_name || msg.profiles?.username || tr('Jemand')

  useEffect(() => {
    if (!msg.join_request_id) return
    let active = true
    supabase
      .from('community_join_requests')
      .select('id, status, message, decision_note, created_at, decided_by, decided_at')
      .eq('id', msg.join_request_id)
      .maybeSingle()
      .then(({ data }) => { if (active) setReq(data) })
    return () => { active = false }
  }, [msg.join_request_id])

  // Wer die Anfrage entschieden hat (Name nachladen)
  const deciderId = req?.decided_by
  useEffect(() => {
    if (!deciderId) { setDeciderName(''); return }
    let active = true
    supabase.from('profiles').select('full_name, username').eq('id', deciderId).maybeSingle()
      .then(({ data }) => { if (active) setDeciderName(data?.full_name || data?.username || '') })
    return () => { active = false }
  }, [deciderId])

  async function decide(approve) {
    setBusy(true)
    const ok = await onDecide(msg.join_request_id, approve, approve ? null : note.trim() || null, history)
    setBusy(false)
    if (ok) {
      setReq(r => ({ ...(r || {}), status: approve ? 'approved' : 'declined', decision_note: approve ? null : note.trim() || null, decided_by: user?.id, decided_at: new Date().toISOString() }))
      setDeclining(false)
      setApproving(false)
    }
  }

  const status = req?.status || 'pending'
  const text = req?.message ?? msg.text
  return (
    <div style={{ display: 'flex', justifyContent: 'center', margin: '8px 0 10px' }}>
      <div style={{ width: '88%', backgroundColor: 'var(--color-white)', border: '1.5px solid var(--color-warm-3)', borderRadius: 16, padding: '12px 14px' }}>
        <p style={{ fontFamily: 'Lora, serif', fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.5px', color: 'var(--color-accent)', margin: '0 0 4px' }}>{t('🙋 Beitrittsanfrage')}</p>
        <p style={{ fontFamily: 'Lora, serif', fontSize: 14, fontWeight: 700, color: 'var(--color-text)', margin: 0 }}>{t('{name} möchte beitreten', { name })}</p>
        <p style={{ fontFamily: 'Lora, serif', fontSize: 11, color: 'var(--color-text-light)', margin: '2px 0 0' }}>{t('Gesendet am {time}', { time: formatDateTime(req?.created_at || msg.created_at) })}</p>
        {text && <p style={{ fontFamily: 'Lora, serif', fontSize: 13, color: 'var(--color-text-secondary)', margin: '6px 0 0', lineHeight: 1.45, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{text}</p>}

        {status === 'pending' && isAdmin && !declining && !approving && (
          <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
            <button disabled={busy} onClick={() => setDeclining(true)} style={{ flex: 1, padding: '8px 0', borderRadius: 10, border: '1.5px solid var(--color-warm-3)', background: 'none', fontFamily: 'Lora, serif', fontSize: 13, fontWeight: 600, color: 'var(--color-text-muted)', cursor: 'pointer' }}>{t('Ablehnen')}</button>
            <button disabled={busy} onClick={() => setApproving(true)} style={{ flex: 1, padding: '8px 0', borderRadius: 10, border: 'none', backgroundColor: 'var(--color-warm-1)', color: 'var(--color-bg)', fontFamily: 'Lora, serif', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>{t('Annehmen')}</button>
          </div>
        )}
        {status === 'pending' && isAdmin && approving && (
          <div style={{ marginTop: 10 }}>
            <p style={{ fontFamily: 'Lora, serif', fontSize: 13, fontWeight: 700, color: 'var(--color-text)', margin: '0 0 6px' }}>{t('Welchen Chatverlauf soll {name} sehen?', { name })}</p>
            {[['none', 'Kein Verlauf (ab jetzt)'], ['7d', 'Letzte 7 Tage'], ['30d', 'Letzte 30 Tage'], ['all', 'Gesamter Verlauf']].map(([val, label]) => (
              <label key={val} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 0', fontFamily: 'Lora, serif', fontSize: 13, color: 'var(--color-text)', cursor: 'pointer' }}>
                <input type="radio" name={`hist-${msg.id}`} checked={history === val} onChange={() => setHistory(val)} style={{ accentColor: 'var(--color-accent)' }} />
                {t(label)}
              </label>
            ))}
            <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
              <button disabled={busy} onClick={() => setApproving(false)} style={{ flex: 1, padding: '8px 0', borderRadius: 10, border: '1.5px solid var(--color-warm-3)', background: 'none', fontFamily: 'Lora, serif', fontSize: 13, color: 'var(--color-text-muted)', cursor: 'pointer' }}>{t('Zurück')}</button>
              <button disabled={busy} onClick={() => decide(true)} style={{ flex: 1, padding: '8px 0', borderRadius: 10, border: 'none', backgroundColor: 'var(--color-warm-1)', color: 'var(--color-bg)', fontFamily: 'Lora, serif', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>{busy ? '…' : t('Annehmen')}</button>
            </div>
          </div>
        )}
        {status === 'pending' && isAdmin && declining && (
          <div style={{ marginTop: 10 }}>
            <textarea autoFocus value={note} onChange={e => setNote(e.target.value.slice(0, 500))} rows={2} placeholder={t('Begründung (optional)')} style={{ ...inp, resize: 'none' }} />
            <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
              <button disabled={busy} onClick={() => setDeclining(false)} style={{ flex: 1, padding: '8px 0', borderRadius: 10, border: '1.5px solid var(--color-warm-3)', background: 'none', fontFamily: 'Lora, serif', fontSize: 13, color: 'var(--color-text-muted)', cursor: 'pointer' }}>{t('Zurück')}</button>
              <button disabled={busy} onClick={() => decide(false)} style={{ flex: 1, padding: '8px 0', borderRadius: 10, border: 'none', backgroundColor: '#C0392B', color: '#fff', fontFamily: 'Lora, serif', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>{busy ? '…' : t('Ablehnen')}</button>
            </div>
          </div>
        )}
        {status === 'pending' && !isAdmin && (
          <p style={{ fontFamily: 'Lora, serif', fontSize: 12, fontStyle: 'italic', color: 'var(--color-text-muted)', margin: '8px 0 0' }}>{t('Wartet auf Entscheidung der Admins')}</p>
        )}
        {status === 'approved' && (
          <div style={{ margin: '8px 0 0' }}>
            <p style={{ fontFamily: 'Lora, serif', fontSize: 12, fontWeight: 600, color: 'var(--color-accent)', margin: 0 }}>{t('✓ Angenommen')}</p>
            {(deciderName || req?.decided_at) && (
              <p style={{ fontFamily: 'Lora, serif', fontSize: 11, color: 'var(--color-text-light)', margin: '2px 0 0' }}>
                {deciderName ? t('von {name}', { name: deciderName }) : ''}{deciderName && req?.decided_at ? ' · ' : ''}{req?.decided_at ? formatDateTime(req.decided_at) : ''}
              </p>
            )}
          </div>
        )}
        {status === 'declined' && (
          <div style={{ margin: '8px 0 0' }}>
            <p style={{ fontFamily: 'Lora, serif', fontSize: 12, fontWeight: 600, color: '#C0392B', margin: 0 }}>{t('✕ Abgelehnt')}</p>
            {(deciderName || req?.decided_at) && (
              <p style={{ fontFamily: 'Lora, serif', fontSize: 11, color: 'var(--color-text-light)', margin: '2px 0 0' }}>
                {deciderName ? t('von {name}', { name: deciderName }) : ''}{deciderName && req?.decided_at ? ' · ' : ''}{req?.decided_at ? formatDateTime(req.decided_at) : ''}
              </p>
            )}
            {req?.decision_note && <p style={{ fontFamily: 'Lora, serif', fontSize: 12, color: 'var(--color-text-secondary)', margin: '3px 0 0', fontStyle: 'italic' }}>„{req.decision_note}“</p>}
          </div>
        )}
      </div>
    </div>
  )
}

function QuestionCard({ q, currentUserId, onAnswer }) {
  const { t } = useT()
  const [answering, setAnswering] = useState(false)
  const [text, setText] = useState('')
  const [saving, setSaving] = useState(false)
  const askerName = q.asker?.full_name || q.asker?.username || (q.asked_by === currentUserId ? tr('Du') : tr('Jemand'))

  async function handleSubmit() {
    if (!text.trim()) return
    setSaving(true)
    await onAnswer(q.id, text.trim())
    setSaving(false)
    setAnswering(false)
    setText('')
  }

  return (
    <div style={{ backgroundColor: 'var(--color-white)', borderRadius: 14, padding: '14px 16px', marginBottom: 12, border: '1px solid var(--color-warm-3)', boxShadow: '0 1px 4px rgba(58,46,36,0.06)' }}>
      <p style={{ fontFamily: 'Lora, serif', fontSize: 11, color: 'var(--color-text-light)', margin: '0 0 4px' }}>{askerName} · {timeAgo(q.created_at)}</p>
      <p style={{ fontFamily: 'Lora, serif', fontSize: 14, fontWeight: 600, color: 'var(--color-text)', margin: '0 0 8px', lineHeight: 1.5 }}>{q.question}</p>

      {q.status === 'answered' ? (
        <div style={{ padding: '10px 12px', borderRadius: 10, backgroundColor: 'var(--color-warm-4)', border: '1px solid var(--color-warm-3)' }}>
          <p style={{ fontFamily: 'Lora, serif', fontSize: 11, fontWeight: 600, color: 'var(--color-accent)', margin: '0 0 3px', textTransform: 'uppercase', letterSpacing: '0.4px' }}>{t('Antwort')}</p>
          <p style={{ fontFamily: 'Lora, serif', fontSize: 13, color: 'var(--color-text)', margin: 0, lineHeight: 1.5, whiteSpace: 'pre-wrap' }}>{q.answer}</p>
        </div>
      ) : answering ? (
        <div>
          <textarea autoFocus value={text} onChange={e => setText(e.target.value.slice(0, 500))} placeholder={t('Antwort schreiben…')} rows={3} style={{ ...inp, resize: 'none' }} />
          <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
            <button onClick={() => setAnswering(false)} style={{ flex: 1, padding: '9px 0', borderRadius: 10, border: '1.5px solid var(--color-warm-3)', background: 'none', fontFamily: 'Lora, serif', fontSize: 13, color: 'var(--color-text-muted)', cursor: 'pointer' }}>{t('Abbrechen')}</button>
            <button onClick={handleSubmit} disabled={!text.trim() || saving} style={{ flex: 1, padding: '9px 0', borderRadius: 10, border: 'none', backgroundColor: text.trim() ? 'var(--color-warm-1)' : 'var(--color-warm-3)', color: 'var(--color-bg)', fontFamily: 'Lora, serif', fontSize: 13, fontWeight: 600, cursor: text.trim() ? 'pointer' : 'not-allowed' }}>
              {saving ? t('Sende…') : t('Antworten')}
            </button>
          </div>
        </div>
      ) : (
        <button onClick={() => setAnswering(true)} style={{ padding: '7px 14px', borderRadius: 10, border: '1.5px solid var(--color-warm-3)', background: 'none', fontFamily: 'Lora, serif', fontSize: 12.5, fontWeight: 600, color: 'var(--color-warm-1)', cursor: 'pointer' }}>{t('Antworten')}</button>
      )}
    </div>
  )
}

// ─── Member Profile Sheet (Discord Style) ──────────────────────
function MemberProfileSheet({ member, isSelf, isAdmin, adminCount, onClose, onRoleChange, onRemove }) {
  const { t } = useT()
  const navigate = useNavigate()
  const profile = member.profile || {}
  const name = profile.full_name || profile.username || tr('Unbekannt')
  const isLastAdmin = adminCount <= 1 && member.role === 'admin'
  const sheetRef = useSheetDismiss(onClose, 'translateX(-50%)')
  const { showToast } = useToast()
  const [chatBusy, setChatBusy] = useState(false)
  const identityLabel = profile.is_christian === false
    ? t('Noch nicht Christ/in')
    : profile.gender === 'brother' ? t('Bruder in Christus')
    : profile.gender === 'sister' ? t('Schwester in Christus')
    : t('Bruder/Schwester in Christus')

  async function startChat() {
    if (chatBusy) return
    setChatBusy(true)
    const { data: convId, error } = await supabase.rpc('start_direct_chat', { other_user_id: member.user_id })
    setChatBusy(false)
    if (error) { showToast(t('Fehler beim Öffnen des Chats'), 'error'); return }
    onClose(); navigate(`/chat/${convId}`)
  }

  // z-Index über der Mitgliederliste (MembersSheet: 60/61), sonst öffnet sich
  // das Profil dahinter.
  return (
    <>
      <div onClick={onClose} className="fixed inset-0 bg-black/20 backdrop-blur-[1px] z-[70] transition-opacity" />
      <div ref={sheetRef} className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-[480px] bg-surface rounded-t-[28px] z-[71] p-6 pb-12 shadow-[0_-8px_30px_rgba(44,36,22,0.15)] animate-[sheetSlideUp_0.25s_ease-out]">
        <div className="w-10 h-1.5 bg-warm-3 rounded-full mx-auto mb-6" />
        
        <div className="flex items-center gap-4 mb-5">
          <Avatar name={name} size={64} isChristian={profile.is_christian} avatarUrl={profile.avatar_url} />
          <div>
            <h3 className="font-serif text-[20px] font-bold text-dark m-0 leading-tight flex items-center gap-2">
              {name} {isSelf && <span className="text-xs text-dark-light font-normal">{t('(Du)')}</span>}
              {member.role === 'admin' && <span className="text-[10px] px-2 py-0.5 rounded-full bg-gold-light text-yellow-900 border border-gold">{t('ADMIN')}</span>}
            </h3>
            <p className="font-serif text-[14px] text-dark-muted m-0">@{profile.username || '—'}</p>
            <p className="font-serif text-[12.5px] font-semibold text-accent-dark m-0 mt-1">{identityLabel}</p>
          </div>
        </div>

        {profile.bio && (
          <div className="bg-bg border border-warm-3 rounded-xl p-4 mb-5">
            <p className="font-sans text-[11px] font-bold text-dark-muted uppercase tracking-wider mb-1">{t('Über mich')}</p>
            <p className="font-serif text-[14px] text-dark leading-relaxed m-0 italic">"{profile.bio}"</p>
          </div>
        )}

        <div className="flex flex-col gap-3">
          {!isSelf && (
            <div className="flex gap-3">
              <button
                onClick={startChat} disabled={chatBusy}
                className="flex-1 py-3.5 flex items-center justify-center gap-2 rounded-xl bg-warm-1 text-bg font-serif font-bold text-[15px] shadow-sm hover:bg-warm-2 transition-colors"
              >
                <MessageSquare size={18} />{' '}{t('Nachricht senden')}</button>
              <button
                onClick={() => { onClose(); navigate(`/user/${member.user_id}`) }}
                className="flex-1 py-3.5 flex items-center justify-center gap-2 rounded-xl border-[1.5px] border-warm-3 text-dark font-serif font-bold text-[15px] transition-colors"
              >
                <User size={18} />{' '}{t('Profil anzeigen')}</button>
            </div>
          )}

          {isAdmin && !isSelf && (
            <div className="mt-4 pt-4 border-t border-warm-3 flex flex-col gap-2">
              <p className="font-sans text-[11px] font-bold text-dark-muted uppercase tracking-wider mb-1">{t('Admin-Aktionen')}</p>
              
              {!isLastAdmin && (
                <button
                  onClick={() => { onClose(); onRoleChange(member.user_id, member.role === 'admin' ? 'member' : 'admin') }}
                  className="w-full py-3 flex items-center justify-center gap-2 rounded-xl border-[1.5px] border-warm-3 text-dark font-serif font-bold text-[14px] hover:bg-warm-4 transition-colors"
                >
                  {member.role === 'admin' ? <ShieldOff size={16} /> : <Shield size={16} />}
                  {member.role === 'admin' ? t('Admin-Rechte entziehen') : t('Zum Admin machen')}
                </button>
              )}
              
              <button
                onClick={() => { onClose(); onRemove(member.user_id) }}
                style={{ backgroundColor: 'rgba(239,68,68,0.12)', borderColor: 'rgba(239,68,68,0.35)', color: 'var(--color-error)' }}
                className="w-full py-3 flex items-center justify-center gap-2 rounded-xl border font-serif font-bold text-[14px] transition-colors"
              >
                <UserMinus size={16} />{' '}{t('Mitglied entfernen')}</button>
            </div>
          )}
          
          {isSelf && (
            <button
              onClick={() => { onClose(); navigate(`/profile`) }}
              className="w-full py-3 flex items-center justify-center gap-2 rounded-xl border border-warm-3 text-dark font-serif font-bold text-[14px]"
            >
              <User size={16} />{' '}{t('Mein Profil bearbeiten')}</button>
          )}
        </div>
      </div>
    </>
  )
}

function SettingsSheet({
  community, isAdmin, isOwner, currentUserId, onClose, onLeave, onUpdate, onDelete, links,
  joinRequests, onRespondJoinRequest,
}) {
  const { t } = useT()
  const { showToast } = useToast()
  const [showLeaveConfirm, setShowLeaveConfirm] = useState(false)
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)
  const [deleteTyped, setDeleteTyped] = useState('')
  const [deleting, setDeleting] = useState(false)
  const [name, setName] = useState(community.name || '')
  const [description, setDescription] = useState(community.description || '')
  const [isPublic, setIsPublic] = useState(community.is_public || false)
  const [joinMode, setJoinMode] = useState(community.join_mode || 'open')
  const isGemeinde = community.community_type === 'gemeinde'
  const [location, setLocation] = useState(community.address ? { address: community.address, lat: community.latitude, lng: community.longitude, shortName: community.address } : null)
  const [meetingInfo, setMeetingInfo] = useState(community.meeting_info || '')
  const [saving, setSaving] = useState(false)
  const [showQr, setShowQr] = useState(false)
  const [bannerBusy, setBannerBusy] = useState(false)
  const [avatarBusy, setAvatarBusy] = useState(false)
  const bannerInputRef = useRef(null)
  const avatarInputRef = useRef(null)
  const isChanged =
    name !== community.name || description !== (community.description || '') ||
    isPublic !== community.is_public || joinMode !== (community.join_mode || 'open') ||
    meetingInfo !== (community.meeting_info || '') ||
    (isGemeinde && location?.address && location.address !== community.address)

  // Avatar-Upload: <community_id>/avatar.jpg im Bucket community-avatars.
  // Nur Admins dürfen schreiben (RLS, siehe phase58_community_admin.sql).
  async function handleAvatarPick(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setAvatarBusy(true)
    try {
      const { blob, contentType, ext } = await compressImage(file, 400, 0.8)
      const path = `${community.id}/avatar.${ext}`
      await supabase.storage.from('community-avatars').remove([
        `${community.id}/avatar.jpg`, `${community.id}/avatar.webp`, path,
      ])
      const { error: upErr } = await supabase.storage
        .from('community-avatars')
        .upload(path, blob, { contentType, upsert: true, cacheControl: '31536000' })
      if (upErr) throw upErr
      const { data } = supabase.storage.from('community-avatars').getPublicUrl(path)
      await onUpdate({ avatar_url: `${data.publicUrl}?t=${Date.now()}` })
      showToast(t('Profilbild aktualisiert ✓'))
    } catch (err) {
      console.error('[CommunityDetail] Avatar-Upload fehlgeschlagen:', err)
      showToast(t('Fehler beim Hochladen'), 'error')
    } finally {
      setAvatarBusy(false)
    }
  }

  async function handleAvatarRemove() {
    setAvatarBusy(true)
    try {
      await supabase.storage.from('community-avatars').remove([`${community.id}/avatar.jpg`, `${community.id}/avatar.webp`])
      await onUpdate({ avatar_url: null })
      showToast(t('Profilbild entfernt'))
    } catch {
      showToast(t('Fehler beim Entfernen'), 'error')
    } finally {
      setAvatarBusy(false)
    }
  }

  async function handleDeleteCommunity() {
    setDeleting(true)
    try {
      await onDelete()
    } finally {
      setDeleting(false)
    }
  }

  // Banner-Upload: <community_id>/banner.jpg im Bucket community-banners.
  // Nur Admins dürfen schreiben (RLS, siehe phase57_community_prayers.sql).
  async function handleBannerPick(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setBannerBusy(true)
    try {
      const { blob, contentType, ext } = await compressImage(file, 1080, 0.8)
      const path = `${community.id}/banner.${ext}`
      await supabase.storage.from('community-banners').remove([
        `${community.id}/banner.jpg`, `${community.id}/banner.webp`, path,
      ])
      const { error: upErr } = await supabase.storage
        .from('community-banners')
        .upload(path, blob, { contentType, upsert: true, cacheControl: '31536000' })
      if (upErr) throw upErr
      const { data } = supabase.storage.from('community-banners').getPublicUrl(path)
      // Cache-Buster, damit das neue Bild sofort erscheint
      await onUpdate({ banner_url: `${data.publicUrl}?t=${Date.now()}` })
      showToast(t('Banner aktualisiert ✓'))
    } catch (err) {
      console.error('[CommunityDetail] Banner-Upload fehlgeschlagen:', err)
      showToast(t('Fehler beim Hochladen'), 'error')
    } finally {
      setBannerBusy(false)
    }
  }

  async function handleBannerRemove() {
    setBannerBusy(true)
    try {
      await supabase.storage.from('community-banners').remove([`${community.id}/banner.jpg`, `${community.id}/banner.webp`])
      await onUpdate({ banner_url: null })
      showToast(t('Banner entfernt'))
    } catch {
      showToast(t('Fehler beim Entfernen'), 'error')
    } finally {
      setBannerBusy(false)
    }
  }

  async function handleSave() {
    setSaving(true)
    // Beitritt-nur-mit-Anfrage ergibt nur bei öffentlichen Communities Sinn –
    // wird die Community privat gemacht, fällt der Modus automatisch zurück.
    const updates = { name, description, is_public: isPublic, join_mode: isPublic ? joinMode : 'open' }
    if (isGemeinde) {
      updates.meeting_info = meetingInfo.trim() || null
      if (location?.address) {
        updates.address = location.address
        updates.latitude = location.lat
        updates.longitude = location.lng
      }
    }
    await onUpdate(updates)
    setSaving(false)
    showToast(t('Community gespeichert ✓'))
    onClose()
  }

  async function generateNewCode() {
    const invite_code = Math.random().toString(36).substring(2, 8).toUpperCase()
    await onUpdate({ invite_code })
    showToast(t('Code erneuert ✓'))
  }

  async function copyCode() {
    // Vorher „kopiert" auch dann, wenn die Zwischenablage (z. B. im iOS-
    // WebView ohne Nutzergeste) den Zugriff verweigert hat
    try {
      await navigator.clipboard.writeText(community.invite_code || '')
      showToast(t('Code kopiert ✓'))
    } catch {
      showToast(t('Code: {v1}', { v1: community.invite_code || '' }), 'info')
    }
  }

  const sheetRef = useSheetDismiss(onClose, 'translateX(-50%)')

  return (
    <>
      {showQr && (
        <QrShareSheet title={community.name} subtitle={community.is_public ? t('Öffentliche Community') : t('Einladung per QR-Code')} url={communityLink(community)} onClose={() => setShowQr(false)} />
      )}
      <div onClick={onClose} className="fixed inset-0 bg-black/40 backdrop-blur-[2px] z-50 transition-opacity" />
      <div ref={sheetRef} className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-[480px] bg-surface rounded-t-[32px] z-50 pt-4 px-6 pb-12 max-h-[90vh] overflow-y-auto shadow-glass animate-[sheetSlideUp_0.3s_ease-out]">
        <div className="w-9 h-1 bg-warm-3 rounded-full mx-auto mb-5" />
        
        <div className="flex items-center justify-between mb-6">
          <h3 className="font-serif text-[22px] font-bold text-dark m-0">{t('Community Einstellungen')}</h3>
        </div>

        {isAdmin ? (
          <div className="flex flex-col gap-4">
            <div>
              <label className="font-serif text-sm font-semibold text-dark-muted mb-1.5 block">{t('Name')}</label>
              <input type="text" value={name} onChange={e => setName(e.target.value)} className="w-full bg-bg border-[1.5px] border-warm-3 rounded-xl px-4 py-2.5 font-serif text-[15px] focus:outline-none focus:border-warm-1" />
            </div>
            
            <div>
              <label className="font-serif text-sm font-semibold text-dark-muted mb-1.5 block">{t('Beschreibung')}</label>
              <textarea value={description} onChange={e => setDescription(e.target.value)} rows={3} className="w-full bg-bg border-[1.5px] border-warm-3 rounded-xl px-4 py-2.5 font-serif text-[15px] resize-none focus:outline-none focus:border-warm-1" />
            </div>

            {isGemeinde && (
              <>
                <div>
                  <label className="font-serif text-sm font-semibold text-dark-muted mb-1.5 block">{t('Standort')}</label>
                  <Suspense fallback={<div style={{ height: 44, borderRadius: 10, background: 'var(--color-bg-secondary)' }} />}>
                    <AddressAutocomplete value={location} onChange={setLocation} placeholder={t('Adresse der Gemeinde…')} showMapPreview />
                  </Suspense>
                </div>
                <div>
                  <label className="font-serif text-sm font-semibold text-dark-muted mb-1.5 block">{t('Treffzeit')}</label>
                  <input type="text" value={meetingInfo} onChange={e => setMeetingInfo(e.target.value.slice(0, 120))} placeholder={t('z.B. Wöchentlich, Mittwoch 19 Uhr')} className="w-full bg-bg border-[1.5px] border-warm-3 rounded-xl px-4 py-2.5 font-serif text-[15px] focus:outline-none focus:border-warm-1" />
                </div>
                <CommunityLocationsEditor communityId={community.id} />
              </>
            )}

            {links && <CommunityParentRequest communityId={community.id} links={links} />}

            {/* Profilbild */}
            <div>
              <label className="font-serif text-sm font-semibold text-dark-muted mb-1.5 block">{t('Profilbild')}</label>
              <div className="flex items-center gap-3">
                <div
                  className="w-16 h-16 rounded-2xl border border-warm-3 bg-warm-4 overflow-hidden flex-shrink-0 flex items-center justify-center"
                  style={community.avatar_url ? { backgroundImage: `url(${community.avatar_url})`, backgroundSize: 'cover', backgroundPosition: 'center' } : undefined}
                >
                  {!community.avatar_url && <span className="text-[10px] text-dark-light italic px-1 text-center">{t('Kein Bild')}</span>}
                </div>
                <input ref={avatarInputRef} type="file" accept="image/*" onChange={handleAvatarPick} className="hidden" />
                <div className="flex gap-2 flex-1">
                  <button
                    onClick={() => avatarInputRef.current?.click()}
                    disabled={avatarBusy}
                    className="flex-1 py-2.5 rounded-xl border border-warm-3 font-serif text-[14px] text-dark disabled:opacity-50"
                  >
                    {avatarBusy ? t('Lädt…') : community.avatar_url ? t('Ändern') : t('Hochladen')}
                  </button>
                  {community.avatar_url && (
                    <button
                      onClick={handleAvatarRemove}
                      disabled={avatarBusy}
                      className="px-4 py-2.5 rounded-xl border border-warm-3 font-serif text-[14px] text-dark-muted disabled:opacity-50"
                    >{t('Entfernen')}</button>
                  )}
                </div>
              </div>
            </div>

            {/* Banner */}
            <div>
              <label className="font-serif text-sm font-semibold text-dark-muted mb-1.5 block">{t('Banner')}</label>
              <div
                className="w-full h-[104px] rounded-xl border border-warm-3 bg-warm-4 overflow-hidden flex items-center justify-center"
                style={community.banner_url ? { backgroundImage: `url(${community.banner_url})`, backgroundSize: 'cover', backgroundPosition: 'center' } : undefined}
              >
                {!community.banner_url && (
                  <p className="font-serif text-[13px] text-dark-light italic m-0">{t('Kein Banner – der Kopf bleibt schlicht.')}</p>
                )}
              </div>
              <input ref={bannerInputRef} type="file" accept="image/*" onChange={handleBannerPick} className="hidden" />
              <div className="flex gap-2 mt-2">
                <button
                  onClick={() => bannerInputRef.current?.click()}
                  disabled={bannerBusy}
                  className="flex-1 py-2.5 rounded-xl border border-warm-3 font-serif text-[14px] text-dark disabled:opacity-50"
                >
                  {bannerBusy ? t('Lädt…') : community.banner_url ? t('Banner ändern') : t('Banner hochladen')}
                </button>
                {community.banner_url && (
                  <button
                    onClick={handleBannerRemove}
                    disabled={bannerBusy}
                    className="px-4 py-2.5 rounded-xl border border-warm-3 font-serif text-[14px] text-dark-muted disabled:opacity-50"
                  >{t('Entfernen')}</button>
                )}
              </div>
            </div>

            {/* Zugang: Öffentlich / Mit Anfrage / Privat */}
            <div className="bg-warm-4 border border-warm-3 rounded-xl p-3">
              <p className="font-sans text-[11px] font-bold text-dark-muted uppercase tracking-widest mb-2 px-1">{t('Zugang')}</p>
              <div className="flex flex-col gap-2">
                {[
                  { key: 'open', label: t('Öffentlich'), hint: t('Jeder kann direkt beitreten und mitlesen.'), Icon: Globe },
                  { key: 'request', label: t('Mit Anfrage'), hint: t('Sichtbar bei „Entdecken“, Beitritt braucht deine Freigabe.'), Icon: HandHeart },
                  ...(isGemeinde ? [] : [{ key: 'private', label: t('Privat'), hint: t('Nur per Einladungscode oder QR-Code.'), Icon: Lock }]),
                ].map(opt => {
                  const current = !isPublic ? 'private' : joinMode
                  const active = current === opt.key
                  return (
                    <button
                      key={opt.key}
                      onClick={() => {
                        if (opt.key === 'private') { setIsPublic(false); setJoinMode('open') }
                        else { setIsPublic(true); setJoinMode(opt.key) }
                      }}
                      className={`flex items-center gap-3 text-left rounded-xl p-3 border-[1.5px] ${active ? 'border-accent bg-accent-light' : 'border-warm-3 bg-surface'}`}
                    >
                      <opt.Icon size={18} color={active ? 'var(--color-accent)' : 'var(--color-text-muted)'} />
                      <span className="flex-1 min-w-0">
                        <span className="block font-serif text-[14px] font-bold text-dark">{opt.label}</span>
                        <span className="block font-serif text-[12px] text-dark-muted leading-tight">{opt.hint}</span>
                      </span>
                      {active && <Check size={16} color="var(--color-accent)" />}
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Offene Beitrittsanfragen */}
            {joinRequests.length > 0 && (
              <div className="bg-surface border-[1.5px] border-warm-3 rounded-xl p-4">
                <p className="font-sans text-[11px] font-bold text-dark-muted uppercase tracking-widest mb-3">{t('Beitrittsanfragen ({length})', { length: joinRequests.length })}</p>
                <div className="flex flex-col gap-3">
                  {joinRequests.map(r => {
                    const reqName = r.profile?.full_name || r.profile?.username || tr('Unbekannt')
                    return (
                      <div key={r.id} className="flex items-center gap-3">
                        <Avatar name={reqName} size={36} isChristian={r.profile?.is_christian} avatarUrl={r.profile?.avatar_url} />
                        <p className="flex-1 min-w-0 font-serif text-[14px] font-semibold text-dark m-0 truncate">{reqName}</p>
                        <button
                          onClick={() => onRespondJoinRequest(r.id, false)}
                          className="px-3 py-2 rounded-lg border border-warm-3 text-dark-muted font-serif text-[13px] font-semibold"
                        >{t('Ablehnen')}</button>
                        <button
                          onClick={() => onRespondJoinRequest(r.id, true)}
                          className="px-3 py-2 rounded-lg bg-warm-1 text-bg font-serif text-[13px] font-semibold"
                        >{t('Annehmen')}</button>
                      </div>
                    )
                  })}
                </div>
              </div>
            )}

            <button
              onClick={() => setShowQr(true)}
              className="w-full py-3 flex items-center justify-center gap-2 rounded-xl border border-warm-3 text-dark font-serif font-bold text-[14px] mt-2"
            >
              <QrCode size={16} />{' '}{t('QR-Code teilen')}</button>

            {!isPublic && community.invite_code && (
              <div className="bg-surface border-[1.5px] border-warm-3 rounded-xl p-4 mt-2">
                <p className="font-sans text-[11px] font-bold text-dark-muted uppercase tracking-widest mb-3 flex items-center gap-1.5">
                  <Shield size={12} />{' '}{t('Einladungscode')}</p>
                <div className="flex items-center justify-between">
                  <span className="font-serif text-[24px] font-bold text-dark tracking-[0.2em]">{community.invite_code}</span>
                  <div className="flex gap-2">
                    <button onClick={generateNewCode} className="p-2 border border-warm-3 rounded-lg text-dark-muted hover:bg-black/5" title={t('Code erneuern')}>
                      <RefreshCw size={16} />
                    </button>
                    <button onClick={copyCode} className="flex items-center gap-1.5 px-3 py-2 border-[1.5px] border-warm-1 rounded-lg text-warm-1 font-semibold text-sm hover:bg-warm-1 hover:text-bg transition-colors">
                      <Copy size={14} />{' '}{t('Kopieren')}</button>
                  </div>
                </div>
              </div>
            )}

            <button onClick={handleSave} disabled={!isChanged || saving} className={`w-full py-3.5 rounded-xl font-serif text-[15px] font-bold mt-2 transition-all ${isChanged ? 'bg-warm-1 text-bg shadow-md' : 'bg-warm-3 text-dark-muted'}`}>
              {saving ? t('Speichere...') : t('Änderungen speichern')}
            </button>
          </div>
        ) : (
          <div className="mb-6">
            <p className="font-serif text-[15px] text-dark-muted italic">{t('Nur Administratoren können die Einstellungen dieser Community bearbeiten.')}</p>
            {/* Öffentliche / „Mit Anfrage“-Communities: jedes Mitglied darf den QR-Code teilen */}
            {community.is_public && (
              <button
                onClick={() => setShowQr(true)}
                className="w-full py-3 flex items-center justify-center gap-2 rounded-xl border border-warm-3 text-dark font-serif font-bold text-[14px] mt-4"
              >
                <QrCode size={16} />{' '}{t('QR-Code teilen')}</button>
            )}
          </div>
        )}

        <div className="mt-8 pt-6 border-t border-warm-3">
          {!showLeaveConfirm ? (
            <button onClick={() => setShowLeaveConfirm(true)} className="flex items-center justify-center gap-2 w-full py-3.5 rounded-xl border-[1.5px] border-red-200 text-red-600 font-serif text-[15px] font-bold hover:bg-red-50 transition-colors">
              <LogOut size={18} />{' '}{t('Community verlassen')}</button>
          ) : (
            <div className="bg-red-50 rounded-xl p-5 border border-red-200">
              <p className="font-serif text-[15px] text-red-900 text-center mb-4">{t('Wirklich')}{' '}<strong>{community.name}</strong>{t(' verlassen?')}</p>
              <div className="flex gap-3">
                <button onClick={() => setShowLeaveConfirm(false)} className="flex-1 py-3 rounded-xl bg-surface border border-red-200 text-dark-muted font-bold font-serif">{t('Abbrechen')}</button>
                <button onClick={onLeave} className="flex-1 py-3 rounded-xl bg-red-600 text-white font-bold font-serif shadow-sm">{t('Verlassen')}</button>
              </div>
            </div>
          )}
        </div>

        {/* Nur der Ersteller darf die Community löschen. */}
        {isOwner && (
          <div className="mt-4 pt-4 border-t border-warm-3">
            {!showDeleteConfirm ? (
              <button
                onClick={() => setShowDeleteConfirm(true)}
                className="flex items-center justify-center gap-2 w-full py-3.5 rounded-xl border-[1.5px] border-red-300 bg-red-50 text-red-700 font-serif text-[15px] font-bold hover:bg-red-100 transition-colors"
              >
                <Trash2 size={18} />{' '}{t('Community löschen')}</button>
            ) : (
              <div className="bg-red-50 rounded-xl p-5 border border-red-300">
                <p className="font-serif text-[15px] text-red-900 mb-2">{t('Löscht')}{' '}<strong>{community.name}</strong>{t(' endgültig – Chat, Beiträge, Events und Gebete aller Mitglieder gehen unwiderruflich verloren.')}</p>
                <p className="font-serif text-[13px] text-red-800 mb-3">{t('Gib zum Bestätigen den Namen')}{' '}<strong>{community.name}</strong>{t(' ein:')}</p>
                <input
                  type="text" value={deleteTyped} onChange={e => setDeleteTyped(e.target.value)}
                  placeholder={community.name}
                  className="w-full bg-surface border-[1.5px] border-red-300 rounded-xl px-4 py-2.5 font-serif text-[15px] mb-3 focus:outline-none"
                />
                <div className="flex gap-3">
                  <button
                    onClick={() => { setShowDeleteConfirm(false); setDeleteTyped('') }}
                    className="flex-1 py-3 rounded-xl bg-surface border border-red-300 text-dark-muted font-bold font-serif"
                  >{t('Abbrechen')}</button>
                  <button
                    onClick={handleDeleteCommunity}
                    disabled={deleteTyped !== community.name || deleting}
                    className="flex-1 py-3 rounded-xl bg-red-600 text-white font-bold font-serif shadow-sm disabled:opacity-40"
                  >
                    {deleting ? t('Löscht…') : t('Endgültig löschen')}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </>
  )
}

// ─── Shared styles ────────────────────────────────────────────
const sheetTitle = { fontFamily: 'Lora, serif', fontSize: 18, fontWeight: 600, color: 'var(--color-text)', marginBottom: 16 }
const lbl = { display: 'block', fontFamily: 'Lora, serif', fontSize: 12, fontWeight: 500, color: 'var(--color-text-muted)', marginBottom: 6 }
const inp = { width: '100%', padding: '10px 13px', borderRadius: 12, border: '1.5px solid var(--color-warm-3)', backgroundColor: 'var(--color-bg)', fontFamily: 'Lora, serif', fontSize: 14, color: 'var(--color-text)', display: 'block' }

// ─── CommunityDetail (Main) ───────────────────────────────────
export default function CommunityDetail() {
  const { t } = useT()
  const { id } = useParams()
  const navigate = useNavigate()
  const { user } = useAuth()
  const { showToast } = useToast()
  const { leaveCommunity, deleteCommunity } = useCommunities()

  const {
    community, members, myMembership, isAdmin, isOwner, adminCount,
    loading, conversationId, reload, changeRole, removeMember,
    posts, createPost, deletePost, togglePinPost,
    events, myRsvps, createEvent, deleteEvent, rsvpEvent,
    updateCommunity, joinRequests, respondToJoinRequest,
    questions, answerQuestion,
  } = useCommunityDetail(id)
  const { prayers, loading: prayersLoading, createPrayer, reload: reloadPrayers } = useCommunityPrayers(id, conversationId)

  // Deep-Link aus Benachrichtigungen: /community/:id?tab=questions|events
  const [searchParams] = useSearchParams()
  const [activeTab, setActiveTab] = useState(() => {
    const t = searchParams.get('tab')
    return ['chat', 'board', 'events', 'prayers', 'rooms', 'groups', 'questions', 'reports'].includes(t) ? t : 'chat'
  })
  const [showSettings, setShowSettings] = useState(false)
  const links = useCommunityLinks(community?.id)
  const [showCreateEvent, setShowCreateEvent] = useState(false)
  const [showCreatePost, setShowCreatePost] = useState(false)
  const [showAddPrayer, setShowAddPrayer] = useState(false)
  const [showPastEvents, setShowPastEvents] = useState(false)
  const [selectedMember, setSelectedMember] = useState(null)
  const [showMembers, setShowMembers] = useState(false)
  const [joining, setJoining] = useState(false)
  const [showRequestSheet, setShowRequestSheet] = useState(false)
  const [showShareQr, setShowShareQr] = useState(false)
  const [requestSent, setRequestSent] = useState(false)
  
  const evNext = e => e.recurrence_freq ? (nextOccurrenceRange(e)?.start || null) : new Date(e.starts_at)
  const upcomingEvents = events.filter(e => { const d = evNext(e); return !!d && (!!e.recurrence_freq || d >= new Date()) })
    .sort((a, b) => evNext(a) - evNext(b))
  const pastEvents = events.filter(e => !upcomingEvents.includes(e))

  async function handleRoleChange(userId, role) {
    try {
      await changeRole(userId, role)
      showToast(role === 'admin' ? t('Admin-Rechte vergeben ✓') : t('Admin-Rechte entzogen'))
    } catch {
      showToast(t('Rolle konnte nicht geändert werden'), 'error')
    }
  }

  async function handleRemove(userId) {
    if (!window.confirm(t('Mitglied wirklich entfernen?'))) return
    await removeMember(userId)
    showToast(t('Mitglied entfernt'))
  }

  async function handleLeave() {
    try {
      // Letzter Admin: dienstältestes anderes Mitglied wird automatisch Admin,
      // damit die Community nicht ohne Verwaltung zurückbleibt.
      if (isAdmin && adminCount <= 1) {
        const successor = members
          .filter(m => m.user_id !== user?.id)
          .sort((a, b) => new Date(a.joined_at) - new Date(b.joined_at))[0]
        if (!successor) {
          showToast(t('Du bist das einzige Mitglied – lösche die Community stattdessen.'), 'error')
          return
        }
        await changeRole(successor.user_id, 'admin')
      }
      await leaveCommunity(id)
      showToast(t('Community verlassen'))
      navigate('/friends', { replace: true })
    } catch {
      showToast(t('Fehler beim Austreten'), 'error')
    }
  }

  // Nur der Ersteller sieht diese Aktion (SettingsSheet blendet sie sonst aus).
  async function handleDeleteCommunity() {
    try {
      // Storage-Objekte vorab entfernen (best effort – die Community-Zeile
      // fällt gleich per DELETE weg, verwaiste Dateien blieben sonst liegen).
      await Promise.allSettled([
        supabase.storage.from('community-banners').remove([`${id}/banner.jpg`]),
        supabase.storage.from('community-avatars').remove([`${id}/avatar.jpg`]),
      ])
      await deleteCommunity(id)
      showToast(t('Community gelöscht'))
      navigate('/friends', { replace: true })
    } catch {
      showToast(t('Fehler beim Löschen'), 'error')
    }
  }

  // Nicht-Mitglied: offene Community direkt betreten, sonst Anfrage senden.
  async function handleJoinFromGate() {
    if (community?.join_mode === 'request') { setShowRequestSheet(true); return }
    setJoining(true)
    const { error } = await supabase
      .from('community_members')
      .insert({ community_id: id, user_id: user.id, role: 'member' })
    setJoining(false)
    if (error) { showToast(t('Fehler beim Beitreten'), 'error'); return }
    showToast(t('Willkommen in {name}!', { name: community.name }))
    await reload()
  }

  async function handleRespondJoinRequest(requestId, approve, note = null, history = 'all') {
    try {
      await respondToJoinRequest(requestId, approve, note, history)
      showToast(approve ? t('Anfrage angenommen ✓') : t('Anfrage abgelehnt'))
      return true
    } catch {
      showToast(t('Fehler beim Bearbeiten'), 'error')
      return false
    }
  }

  async function handleDeletePost(postId) {
    await deletePost(postId)
    showToast(t('Beitrag gelöscht'))
  }

  async function handleDeleteEvent(eventId) {
    if (!window.confirm(t('Termin wirklich löschen?'))) return
    await deleteEvent(eventId)
    showToast(t('Termin gelöscht'))
  }

  async function handleAddPrayer(title, description) {
    try {
      await createPrayer(title, description)
      showToast(t('Gebetsanliegen geteilt 🙏'))
    } catch (err) {
      console.error('[CommunityDetail] Gebet anlegen fehlgeschlagen:', err)
      showToast(t('Fehler beim Teilen'), 'error')
    }
  }

  const isGemeinde = community?.community_type === 'gemeinde'
  const openQuestions = questions.filter(q => q.status === 'open').length

  const tabs = [
    { key: 'chat', label: t('Chat'), icon: MessageCircle },
    { key: 'board', label: t('Pinnwand'), icon: Pin },
    { key: 'events', label: t('Events'), icon: CalendarDays },
    { key: 'prayers', label: t('Gebete'), icon: HandHeart },
    { key: 'rooms', label: t('Räume'), icon: Video },
    ...((links.children.length > 0 || links.parent?.status === 'approved' || (isAdmin && (links.pending.length > 0 || links.parent?.direction === 'invite'))) ? [{ key: 'groups', label: t('Untergruppen'), icon: Network, badge: isAdmin ? links.pending.length + (links.parent?.direction === 'invite' && links.parent?.status === 'pending' ? 1 : 0) : 0 }] : []),
    ...(isGemeinde ? [{ key: 'questions', label: t('Fragen'), icon: HelpCircle, badge: isAdmin ? openQuestions : 0 }] : []),
    ...(isAdmin ? [{ key: 'reports', label: t('Meldungen'), icon: Shield }] : []),
  ]

  async function handleAnswerQuestion(questionId, answer) {
    await answerQuestion(questionId, answer)
    showToast(t('Antwort gesendet ✓'))
  }

  // ── Loading ──────────────────────────────────────────────────
  if (loading) {
    return (
      <div style={{ backgroundColor: 'var(--color-bg)', height: '100%', display: 'flex', flexDirection: 'column' }}>
        <div style={{ backgroundColor: 'var(--color-white)', borderBottom: '1px solid var(--color-warm-3)', padding: '12px 16px', display: 'flex', alignItems: 'center', gap: 10 }}>
          <button onClick={() => navigate(-1)} style={{ border: 'none', background: 'none', cursor: 'pointer', padding: 4, color: 'var(--color-text)' }}><ArrowLeft size={20} /></button>
          <div style={{ height: 18, width: 160, borderRadius: 8, backgroundColor: 'var(--color-warm-3)', animation: 'pulse 1.5s ease-in-out infinite' }} />
        </div>
        <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ width: 32, height: 32, borderRadius: '50%', border: '3px solid var(--color-warm-3)', borderTopColor: 'var(--color-warm-1)', animation: 'spin 0.8s linear infinite' }} />
        </div>
        <style>{'@keyframes spin { to { transform: rotate(360deg); } } @keyframes pulse { 0%,100%{opacity:1} 50%{opacity:.5} }'}</style>
      </div>
    )
  }

  if (!community) {
    return (
      <div style={{ backgroundColor: 'var(--color-bg)', height: '100%' }}>
        <div style={{ backgroundColor: 'var(--color-white)', borderBottom: '1px solid var(--color-warm-3)', padding: '12px 16px', display: 'flex', alignItems: 'center', gap: 10 }}>
          <button onClick={() => navigate(-1)} style={{ border: 'none', background: 'none', cursor: 'pointer', padding: 4 }}><ArrowLeft size={20} /></button>
          <span style={{ fontFamily: 'Lora, serif', fontSize: 16, fontWeight: 600, color: 'var(--color-text)' }}>{t('Nicht gefunden')}</span>
        </div>
      </div>
    )
  }

  const initials = getCommunityInitials(community.name)
  const cover = communityCover(community.id || community.name)
  const memberPreview = members.map(m => ({ avatar_url: m.profile?.avatar_url || null, full_name: m.profile?.full_name || m.profile?.username })).slice(0, 6)
  const isAdminRole = myMembership?.role === 'admin'
  const hasBanner = !!community.banner_url
  const isMember = !!myMembership
  const shownTab = isMember ? activeTab : null
  const requestPending = requestSent || joinRequests.some(r => r.user_id === user?.id)
  const needsRequest = community.join_mode === 'request'

  return (
    <div className="flex flex-col bg-bg relative md:max-w-2xl md:mx-auto md:w-full" style={{ height: '100%', paddingBottom: 'var(--bottom-nav-h, 64px)' }}>

      {/* ── Header ───────────────────────────────────────────── */}
      {/* Ohne eigenes Bannerbild bleibt der Kopf ruhig und theme-abhängig –
          kein bunter Verlaufsbalken. Admins können in den Einstellungen ein
          Banner hochladen; dann trägt es den Kopf. */}
      <div style={{ flexShrink: 0, backgroundColor: 'var(--color-bg)' }}>
        <div style={{
          position: 'relative',
          height: hasBanner ? 132 : 56,
          backgroundColor: hasBanner ? 'transparent' : 'var(--color-header-wash)',
          backgroundImage: hasBanner ? `url(${community.banner_url})` : 'none',
          backgroundSize: 'cover',
          backgroundPosition: 'center',
          borderBottom: hasBanner ? 'none' : '1px solid var(--color-border)',
        }}>
          {hasBanner && (
            <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(to bottom, rgba(0,0,0,0.30), transparent 55%, rgba(0,0,0,0.22))', pointerEvents: 'none' }} />
          )}
          <div style={{ position: 'relative', zIndex: 1, display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: hasBanner ? '12px 12px' : '9px 10px' }}>
            <button onClick={() => navigate(-1)} aria-label={t('Zurück')} style={hasBanner ? glassBtn : plainHeaderBtn}>
              <ArrowLeft size={20} color={hasBanner ? '#fff' : 'var(--color-text)'} />
            </button>
            {isMember ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                {community.is_public && (
                  <button onClick={() => setShowShareQr(true)} aria-label={t('QR-Code teilen')} style={hasBanner ? glassBtn : plainHeaderBtn}>
                    <QrCode size={19} color={hasBanner ? '#fff' : 'var(--color-text)'} />
                  </button>
                )}
              <button onClick={() => setShowSettings(true)} aria-label={t('Einstellungen')} style={{ ...(hasBanner ? glassBtn : plainHeaderBtn), position: 'relative' }}>
                <Settings size={19} color={hasBanner ? '#fff' : 'var(--color-text)'} />
                {isAdmin && joinRequests.length > 0 && (
                  <span style={{
                    position: 'absolute', top: 2, right: 2, minWidth: 15, height: 15, padding: '0 3px',
                    borderRadius: 999, backgroundColor: 'var(--color-accent)', color: '#fff',
                    fontSize: 9.5, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center',
                    border: '1.5px solid var(--color-bg)',
                  }}>
                    {joinRequests.length}
                  </span>
                )}
              </button>
              </div>
            ) : <span />}
          </div>
        </div>

        {/* Info */}
        <div style={{ padding: '0 16px 4px' }}>
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 12, marginTop: hasBanner ? -32 : 12 }}>
            <div style={{
              width: 72, height: 72, borderRadius: 20, flexShrink: 0,
              background: community.avatar_url ? `url(${community.avatar_url})` : cover.gradient,
              backgroundSize: 'cover', backgroundPosition: 'center',
              border: '4px solid var(--color-bg)',
              boxShadow: '0 8px 20px rgba(0,0,0,0.22)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              color: '#fff', fontFamily: 'Lora, serif', fontSize: 27, fontWeight: 800,
            }}>
              {!community.avatar_url && initials}
            </div>
          </div>

          <h2 style={{ fontFamily: 'Lora, serif', fontSize: 22, fontWeight: 800, color: 'var(--color-text)', margin: '12px 0 2px', letterSpacing: '-0.01em', lineHeight: 1.15 }}>
            {community.name}
          </h2>
          {(links.parent?.status === 'approved' || links.children.length > 0) && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, margin: '0 0 8px' }}>
              {links.parent?.status === 'approved' && (
                <button onClick={() => navigate(`/community/${links.parent.id}`)} style={{
                  display: 'flex', alignItems: 'center', gap: 6, padding: '4px 11px 4px 5px', borderRadius: 999, cursor: 'pointer',
                  border: '1px solid var(--color-border)', backgroundColor: 'var(--color-bg-secondary)',
                  fontFamily: 'Lora, serif', fontSize: 12.5, fontWeight: 600, color: 'var(--color-text)',
                }}>
                  <span style={{
                    width: 20, height: 20, borderRadius: 7, flexShrink: 0,
                    background: links.parent.avatar_url ? `url(${links.parent.avatar_url}) center/cover` : communityCover(links.parent.id).gradient,
                    display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontSize: 9, fontWeight: 800,
                  }}>{!links.parent.avatar_url && getCommunityInitials(links.parent.name)}</span>
                  <span style={{ color: 'var(--color-text-muted)', fontWeight: 500 }}>{t('Teil von')}</span> {links.parent.name} <ChevronRight size={13} color="var(--color-text-muted)" />
                </button>
              )}
              {links.children.length > 0 && (
                <button onClick={() => setActiveTab('groups')} style={{
                  display: 'flex', alignItems: 'center', gap: 6, padding: '5px 12px', borderRadius: 999, cursor: 'pointer',
                  border: '1px solid var(--color-accent)', backgroundColor: 'var(--color-accent-light)',
                  fontFamily: 'Lora, serif', fontSize: 12.5, fontWeight: 700, color: 'var(--color-accent-dark)',
                }}>
                  <Network size={13} /> {links.children.length} {links.children.length === 1 ? t('Untergruppe') : t('Untergruppen')}
                </button>
              )}
            </div>
          )}
          {community.description && (
            <p style={{ fontFamily: 'Lora, serif', fontSize: 13.5, color: 'var(--color-text-muted)', margin: '0 0 10px', lineHeight: 1.5 }}>
              {community.description}
            </p>
          )}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: community.description ? 0 : 10 }}>
            {/* Mitglieder-Pille: Label + Avatare + Anzahl, öffnet das Sheet */}
            <button
              onClick={() => setShowMembers(true)}
              aria-label={t('Mitglieder anzeigen')}
              style={{ ...metaChip, gap: 7, cursor: 'pointer', borderColor: showMembers ? 'var(--color-accent)' : 'var(--color-border)' }}
            >{t('Mitglieder')}<MemberAvatarStack members={memberPreview} count={members.length} size={20} max={3} />
              <span style={{ fontWeight: 700, color: 'var(--color-text)' }}>{members.length}</span>
            </button>
            <span style={metaChip}>
              {!community.is_public ? <><Lock size={12} />{' '}{t('Privat')}</> : needsRequest ? <><Globe size={12} />{' '}{t('Mit Anfrage')}</> : <><Globe size={12} />{' '}{t('Öffentlich')}</>}
            </span>
            {isAdminRole && (
              <span style={{ ...metaChip, color: 'var(--color-gold-text)', backgroundColor: 'var(--color-gold-light)', borderColor: 'var(--color-accent)' }}>
                <Shield size={12} />{' '}{t('Admin')}</span>
            )}
          </div>
        </div>

        {/* Tab-Navigation (Premium-Segmented) */}
        <div style={{ padding: '14px 16px 12px' }}>
          {isMember && <CommunityTabs tabs={tabs} active={activeTab} onSelect={setActiveTab} />}
        </div>
      </div>

      {/* ── Main Content ─────────────────────────────────────── */}
      <div style={{ flex: 1, display: 'flex', overflow: 'hidden' }}>

        {/* Nicht-Mitglied: Chat & Co. gesperrt, stattdessen Beitreten */}
        {!isMember && (
          <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', padding: '28px 24px' }}>
            <div style={{ width: 56, height: 56, borderRadius: '50%', backgroundColor: 'var(--color-bg-secondary)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 14 }}>
              <Lock size={24} color="var(--color-text-muted)" />
            </div>
            <p style={{ fontFamily: 'Lora, serif', fontSize: 16, fontWeight: 700, color: 'var(--color-text)', margin: '0 0 6px' }}>{t('Chat und Inhalte sind nur für Mitglieder')}</p>
            <p style={{ fontFamily: 'Lora, serif', fontSize: 13, color: 'var(--color-text-muted)', margin: '0 0 18px', lineHeight: 1.5 }}>
              {needsRequest ? t('Sende eine Beitrittsanfrage – die Admins entscheiden darüber.') : t('Tritt bei, um den Chat, die Pinnwand und alle Inhalte zu sehen.')}
            </p>
            <button
              onClick={handleJoinFromGate}
              disabled={joining || requestPending}
              style={{
                padding: '12px 28px', borderRadius: 999, border: 'none', fontFamily: 'Lora, serif', fontSize: 14.5, fontWeight: 700,
                backgroundColor: requestPending ? 'var(--color-bg-secondary)' : 'var(--color-accent)',
                color: requestPending ? 'var(--color-text-secondary)' : '#fff',
                cursor: (joining || requestPending) ? 'default' : 'pointer', opacity: joining ? 0.6 : 1,
              }}
            >
              {joining ? '…' : requestPending ? t('Angefragt') : needsRequest ? t('Anfrage senden') : t('Beitreten')}
            </button>
          </div>
        )}

        {/* Tab content */}
        <div style={{ flex: 1, overflow: 'hidden', display: isMember ? 'flex' : 'none', flexDirection: 'column' }}>

          {/* CHAT tab – gleicher Chat wie in Direktnachrichten */}
          {shownTab === 'chat' && (
            conversationId ? (
              <Suspense fallback={null}>
                <ChatPanel
                  embedded
                  conversationId={conversationId}
                  renderCustomMessage={msg => msg.type === 'join_request'
                    ? <JoinRequestCard msg={msg} isAdmin={isAdmin} onDecide={handleRespondJoinRequest} />
                    : null}
                />
              </Suspense>
            ) : (
              <div style={{ flex: 1, padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
                {[false, true, false, true].map((right, i) => (
                  <div key={i} style={{ display: 'flex', justifyContent: right ? 'flex-end' : 'flex-start' }}>
                    <div style={{ height: 36, width: '45%', borderRadius: 16, backgroundColor: 'var(--color-warm-4)', animation: 'pulse 1.5s ease-in-out infinite' }} />
                  </div>
                ))}
              </div>
            )
          )}

          {/* PINNWAND tab */}
          {shownTab === 'board' && (
            <div style={{ flex: 1, overflowY: 'auto', padding: '14px 12px' }}>
              {isMember && (
                <button
                  onClick={() => setShowCreatePost(true)}
                  style={{ width: '100%', padding: '12px 0', borderRadius: 14, border: 'none', backgroundColor: 'var(--color-warm-1)', color: 'var(--color-bg)', fontFamily: 'Lora, serif', fontSize: 14, fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7, marginBottom: 16, boxShadow: '0 2px 8px rgba(175,138,100,0.3)' }}
                >
                  <Plus size={15} />{' '}{t('Ankündigung schreiben')}</button>
              )}

              {/* Pinned posts */}
              {posts.filter(p => p.is_pinned).map(p => (
                <PostCard key={p.id} post={p} currentUserId={user.id} isAdmin={isAdmin} onDelete={handleDeletePost} onTogglePin={togglePinPost} canHighlight={!!community?.is_public} />
              ))}

              {/* Normal posts */}
              {posts.filter(p => !p.is_pinned).length === 0 && posts.filter(p => p.is_pinned).length === 0 && (
                <div style={{ textAlign: 'center', padding: '30px 16px' }}>
                  <p style={{ fontSize: 32, margin: '0 0 8px' }}>📌</p>
                  <p style={{ fontFamily: 'Lora, serif', fontSize: 13, color: 'var(--color-text-muted)', fontStyle: 'italic', margin: 0 }}>{t('Noch keine Beiträge.')}</p>
                </div>
              )}
              {posts.filter(p => !p.is_pinned).map(p => (
                <PostCard key={p.id} post={p} currentUserId={user.id} isAdmin={isAdmin} onDelete={handleDeletePost} onTogglePin={togglePinPost} canHighlight={!!community?.is_public} />
              ))}
            </div>
          )}

          {/* EVENTS tab */}
          {shownTab === 'events' && (
            <div style={{ flex: 1, overflowY: 'auto', padding: '14px 12px' }}>
              {isMember && (
                <button
                  onClick={() => setShowCreateEvent(true)}
                  style={{ width: '100%', padding: '11px 0', borderRadius: 12, border: '1.5px dashed var(--color-warm-3)', background: 'none', fontFamily: 'Lora, serif', fontSize: 13, color: 'var(--color-warm-1)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, marginBottom: 16 }}
                >
                  <Plus size={14} />{' '}{t('Termin erstellen')}</button>
              )}

              {upcomingEvents.length === 0 && (
                <div style={{ textAlign: 'center', padding: '30px 16px' }}>
                  <p style={{ fontSize: 32, margin: '0 0 8px' }}>📅</p>
                  <p style={{ fontFamily: 'Lora, serif', fontSize: 13, color: 'var(--color-text-muted)', fontStyle: 'italic', margin: 0 }}>{t('Keine anstehenden Termine.')}</p>
                </div>
              )}
              {upcomingEvents.map(ev => (
                <EventCard key={ev.id} event={ev} myStatus={myRsvps[ev.id]} onRsvp={rsvpEvent} currentUserId={user.id} isAdmin={isAdmin} onDelete={handleDeleteEvent} />
              ))}

              {pastEvents.length > 0 && (
                <div style={{ marginTop: 16 }}>
                  <button
                    onClick={() => setShowPastEvents(v => !v)}
                    style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'Lora, serif', fontSize: 12, color: 'var(--color-text-muted)', padding: '4px 0', marginBottom: 8 }}
                  >
                    {showPastEvents ? '▲' : '▼'}{' '}{t('Vergangene Termine ({length})', { length: pastEvents.length })}</button>
                  {showPastEvents && pastEvents.map(ev => (
                    <EventCard key={ev.id} event={ev} myStatus={myRsvps[ev.id]} onRsvp={rsvpEvent} currentUserId={user.id} isAdmin={isAdmin} onDelete={handleDeleteEvent} />
                  ))}
                </div>
              )}
            </div>
          )}

          {/* MELDUNGEN tab (community admins) */}
          {shownTab === 'reports' && isAdmin && (
            <CommunityReportsTab communityId={community.id} />
          )}

          {/* GEBETE tab */}
          {shownTab === 'prayers' && (
            <div style={{ flex: 1, overflowY: 'auto', padding: '14px 12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
                <h4 style={{ fontFamily: 'Lora, serif', fontSize: 15, fontWeight: 600, color: 'var(--color-text)', margin: 0 }}>{t('Gebetsanliegen')}</h4>
                <button
                  onClick={() => setShowAddPrayer(true)}
                  style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '6px 12px', borderRadius: 8, border: 'none', backgroundColor: 'var(--color-accent)', color: '#fff', fontFamily: 'Lora, serif', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}
                >
                  <Plus size={12} />{' '}{t('Gebet hinzufügen')}</button>
              </div>

              {prayersLoading ? (
                <div style={{ height: 120, borderRadius: 16, backgroundColor: 'var(--color-bg-secondary)', animation: 'pulse 1.5s ease-in-out infinite' }} />
              ) : prayers.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '40px 16px' }}>
                  <p style={{ fontSize: 36, margin: '0 0 10px' }}>🙏</p>
                  <p style={{ fontFamily: 'Lora, serif', fontSize: 14, fontWeight: 700, color: 'var(--color-text)', margin: '0 0 6px' }}>{t('Noch keine Gebetsanliegen')}</p>
                  <p style={{ fontFamily: 'Lora, serif', fontSize: 12, color: 'var(--color-text-secondary)', fontStyle: 'italic', margin: 0 }}>{t('Teile ein Anliegen mit der Community.')}</p>
                </div>
              ) : (
                <PrayerCardList prayers={prayers} onChanged={reloadPrayers} showContext={false} />
              )}
            </div>
          )}

          {/* FRAGEN tab */}
          {shownTab === 'rooms' && (
            <Suspense fallback={null}><CallRoomsPanel communityId={community.id} isAdmin={isAdmin} /></Suspense>
          )}

          {shownTab === 'groups' && <CommunityLinksPanel links={links} isAdmin={isAdmin} community={community} />}

          {shownTab === 'questions' && isGemeinde && (
            <div style={{ flex: 1, overflowY: 'auto', padding: '14px 12px' }}>
              {questions.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '40px 16px' }}>
                  <p style={{ fontSize: 36, margin: '0 0 10px' }}>❓</p>
                  <p style={{ fontFamily: 'Lora, serif', fontSize: 14, fontWeight: 700, color: 'var(--color-text)', margin: '0 0 6px' }}>{t('Noch keine Fragen')}</p>
                  <p style={{ fontFamily: 'Lora, serif', fontSize: 12, color: 'var(--color-text-secondary)', fontStyle: 'italic', margin: 0 }}>{t('Fragen von Besuchern der Karte erscheinen hier.')}</p>
                </div>
              ) : (
                questions.map(q => (
                  <QuestionCard key={q.id} q={q} currentUserId={user.id} onAnswer={handleAnswerQuestion} />
                ))
              )}
            </div>
          )}
        </div>

      </div>

      {showMembers && (
        <MembersSheet
          members={members}
          currentUserId={user?.id}
          onClose={() => setShowMembers(false)}
          onSelectMember={(m) => setSelectedMember(m)}
        />
      )}

      {showSettings && (
        <SettingsSheet
          community={community} isAdmin={isAdmin} isOwner={isOwner} currentUserId={user?.id}
          links={links}
          onClose={() => setShowSettings(false)} onLeave={handleLeave} onUpdate={updateCommunity}
          onDelete={handleDeleteCommunity}
          joinRequests={joinRequests} onRespondJoinRequest={handleRespondJoinRequest}
        />
      )}
      {selectedMember && (
        <MemberProfileSheet
          member={selectedMember}
          isSelf={selectedMember.user_id === user?.id}
          isAdmin={isAdmin}
          adminCount={adminCount}
          onClose={() => setSelectedMember(null)}
          onRoleChange={handleRoleChange}
          onRemove={removeMember}
        />
      )}
      {showShareQr && (
        <QrShareSheet title={community.name} subtitle={t('Öffentliche Community')} url={communityLink(community)} onClose={() => setShowShareQr(false)} />
      )}
      {showRequestSheet && (
        <Suspense fallback={null}>
          <RequestJoinSheet
            community={community}
            onClose={() => setShowRequestSheet(false)}
            onSent={() => setRequestSent(true)}
          />
        </Suspense>
      )}
      {showCreateEvent && (
        <CreateEventForm onClose={() => setShowCreateEvent(false)} onSubmit={createEvent} />
      )}
      {showCreatePost && (
        <CreateAnnouncementSheet onClose={() => setShowCreatePost(false)} onSubmit={createPost} canPin={isAdmin} />
      )}
      {showAddPrayer && (
        <AddPrayerSheet onClose={() => setShowAddPrayer(false)} onSubmit={handleAddPrayer} />
      )}

      <style>{'\n        @keyframes spin { to { transform: rotate(360deg); } }\n        @keyframes pulse { 0%,100%{opacity:1} 50%{opacity:.5} }\n        @keyframes sheetSlideUp { from{transform:translateX(-50%) translateY(100%)} to{transform:translateX(-50%) translateY(0)} }\n      '}</style>
    </div>
  )
}
