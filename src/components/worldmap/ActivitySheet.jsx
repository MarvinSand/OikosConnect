import { useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { Shield, X, Calendar, Clock, MapPin, Users, Trash2, Pencil, MessageCircle, ChevronRight, Check, Repeat, Megaphone, Share2 } from 'lucide-react'
import { useIsAppAdmin } from '../../hooks/useIsAppAdmin'
import { openHighlightComposer } from '../../lib/highlightComposer'
import ShareEntitySheet from './ShareEntitySheet'
import { eventDesign } from '../../lib/shareDesigns'
import { eventUrl } from '../../lib/shareLinks'
import { useToast } from '../../context/ToastContext'
import { useT, getLang, getLocale } from '../../i18n'

const locale = () => getLocale()
import CustomDatesEditor, { datesToIso, hasInvalidSlot } from './CustomDatesEditor'
import EventImagesEditor from './EventImagesEditor'
import EventImageGallery from './EventImageGallery'
import EventAvatarPicker from './EventAvatarPicker'
import DescriptionField from './DescriptionField'
import LinkifiedText from '../common/LinkifiedText'
import Translatable from '../common/Translatable'
import { customSlots, nextOccurrenceRange, formatRecurrenceLabel, isRecurring, RECURRENCE_FREQ_OPTIONS, WEEKDAY_OPTIONS, intervalUnitLabel } from '../../lib/recurrence'
import SheetHandle from '../common/SheetHandle'

const C = {
  accent: 'var(--color-accent)',
  accentDark: 'var(--color-accent-dark)',
  accentLight: 'var(--color-accent-light)',
  text: 'var(--color-text)',
  textSec: 'var(--color-text-secondary)',
  textTer: 'var(--color-text-tertiary)',
  border: 'var(--color-border)',
  bg: 'var(--color-bg)',
  bgSec: 'var(--color-bg-secondary)',
  error: 'var(--color-error)',
}

const VIS_LABEL = {
  public: '🌐 Öffentlich',
  siblings: '👥 Meine Geschwister',
  communities: '⛪ Gemeinde',
}

function formatDateTime(dateStr) {
  if (!dateStr) return null
  return new Date(dateStr).toLocaleDateString(locale(), {
    weekday: 'short', day: 'numeric', month: 'short',
    hour: '2-digit', minute: '2-digit',
  })
}

function formatTime(dateStr) {
  if (!dateStr) return null
  return new Date(dateStr).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' })
}

// Zeitraum "von – bis" hübsch darstellen
function formatRange(start, end) {
  if (!start) return null
  const startStr = formatDateTime(start)
  if (!end) return startStr
  const sameDay = new Date(start).toDateString() === new Date(end).toDateString()
  return sameDay ? `${startStr} – ${formatTime(end)}` : `${startStr} – ${formatDateTime(end)}`
}

function ParticipantAvatar({ profile, size = 32 }) {
  const name = profile?.full_name || profile?.username || '?'
  const initials = name.trim().split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase()
  if (profile?.avatar_url) {
    return (
      <img
        src={profile.avatar_url}
        alt={name}
        style={{ width: size, height: size, borderRadius: '50%', objectFit: 'cover', border: '2px solid #fff', flexShrink: 0 }}
      />
    )
  }
  return (
    <div style={{
      width: size, height: size, borderRadius: '50%', flexShrink: 0,
      background: C.accent, border: '2px solid #fff',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      fontSize: Math.floor(size * 0.35), fontWeight: 700, color: 'var(--color-on-accent)',
    }}>
      {initials}
    </div>
  )
}

function ParticipantsListSheet({ participants, onClose, onOpenProfile, canManage, onSetAdmin, authorId }) {
  const { t } = useT()
  return createPortal(
    <div style={{ position: 'fixed', inset: 0, zIndex: 10001 }}>
      <div onClick={onClose} style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.4)' }} />
      <div style={{
        position: 'absolute', bottom: 0, left: 0, right: 0, maxWidth: 560, margin: '0 auto',
        background: C.bg, borderRadius: '20px 20px 0 0',
        padding: '20px 20px 60px', maxHeight: '70%', overflowY: 'auto',
        animation: 'worldSheetUp 0.25s ease-out',
      }}>
        <SheetHandle onClose={onClose} margin="0 auto 16px" />
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
          <h3 style={{ fontSize: 16, fontWeight: 700, color: C.text, margin: 0 }}>
            {t('Beigetreten ({n})', { n: participants.length })}
          </h3>
          <button onClick={onClose} style={{ border: 'none', background: 'none', cursor: 'pointer', color: C.textTer, padding: 4, display: 'flex' }}>
            <X size={20} />
          </button>
        </div>
        {participants.length === 0 && (
          <p style={{ fontSize: 13, color: C.textTer, textAlign: 'center', padding: '20px 0' }}>
            {t('Noch keine Geschwister beigetreten')}
          </p>
        )}
        {participants.map((p, i) => {
          const profile = p.profile || {}
          const name = profile.full_name || profile.username || t('Unbekannt')
          return (
            <div key={p.user_id || i} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 0', borderBottom: i < participants.length - 1 ? `1px solid ${C.bgSec}` : 'none' }}>
              <button
                onClick={() => onOpenProfile(p.user_id)}
                style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 12, padding: 0, border: 'none', background: 'none', cursor: 'pointer', textAlign: 'left' }}
              >
                <ParticipantAvatar profile={profile} size={40} />
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'block', fontSize: 14, fontWeight: 600, color: C.text }}>{name}</span>
                  {profile.username && (
                    <span style={{ display: 'block', fontSize: 12, color: C.textTer, marginTop: 2 }}>@{profile.username}</span>
                  )}
                </span>
              </button>
              {p.is_admin && !canManage && (
                <span style={{ fontSize: 11, fontWeight: 700, color: C.accentDark, background: C.accentLight, borderRadius: 8, padding: '3px 8px' }}>{t('Admin')}</span>
              )}
              {canManage && p.user_id !== authorId && (
                <button
                  onClick={() => onSetAdmin(p.user_id, !p.is_admin)}
                  style={{
                    border: 'none', cursor: 'pointer', borderRadius: 10, padding: '6px 10px', fontSize: 12, fontWeight: 700,
                    display: 'flex', alignItems: 'center', gap: 5,
                    background: p.is_admin ? C.accent : C.accentLight, color: p.is_admin ? 'var(--color-on-accent)' : C.accentDark,
                  }}
                >
                  <Shield size={13} />{p.is_admin ? t('Admin') : t('Zum Admin machen')}
                </button>
              )}
            </div>
          )
        })}
      </div>
    </div>,
    document.body
  )
}

export default function ActivitySheet({ activity, currentUserId, onClose, onJoin, onJoinChat, onLeave, onDelete, onEdit, onSetAdmin, onFocusLocation }) {
  const { t } = useT()
  // Standort antippbar: nur mit Koordinaten und wenn eine Karte dahinter liegt
  const canFocus = !!onFocusLocation && activity.latitude != null && activity.longitude != null
  const navigate = useNavigate()
  const { showToast } = useToast()
  const [joining, setJoining] = useState(false)
  const [chatLoading, setChatLoading] = useState(false)
  const [showParticipants, setShowParticipants] = useState(false)
  const [convId, setConvId] = useState(activity.conversation_id || null)
  const [editing, setEditing] = useState(false)
  const [sharing, setSharing] = useState(false)

  const participants = activity.participants || []
  const isJoined = participants.some(p => p.user_id === currentUserId)
  const isOwner = activity.author_id === currentUserId
  const isAdmin = participants.some(p => p.user_id === currentUserId && p.is_admin)
  const canEdit = isOwner || isAdmin
  const isFull = activity.max_participants > 0 && participants.length >= activity.max_participants

  const previewParticipants = participants.slice(0, 3)

  // Bei wiederkehrenden Events den nächsten Termin statt des (evtl. längst
  // vergangenen) Anker-Starttermins anzeigen, mit gleicher Dauer wie ursprünglich.
  const { isAppAdmin } = useIsAppAdmin()
  const recurring = isRecurring(activity)
  const nextRange = recurring ? nextOccurrenceRange(activity) : null
  const seriesEnded = recurring && !nextRange
  const displayStart = recurring ? (nextRange ? nextRange.start.toISOString() : null) : activity.starts_at
  const displayEnd = recurring ? (nextRange?.end ? nextRange.end.toISOString() : null) : activity.ends_at
  const timeRange = formatRange(displayStart, displayEnd)
  const recurrenceLabel = formatRecurrenceLabel(activity)
  const upcomingDates = activity.recurrence_freq === 'custom'
    ? customSlots(activity).filter(s => s.start >= new Date()).slice(0, 6)
    : []

  async function handleToggleJoin() {
    setJoining(true)
    if (isJoined) {
      await onLeave(activity.id)
    } else {
      const result = await onJoin(activity.id)
      if (result?.convId) setConvId(result.convId)
    }
    setJoining(false)
  }

  function openProfile(userId) {
    // Verlaufseintrag merken, damit „Zurück“ aus dem Profil wieder dieses Event öffnet
    // (ohne den Router zu benachrichtigen, sonst öffnet der Deep-Link sofort).
    const url = new URL(window.location.href)
    url.searchParams.set('activity', activity.id)
    window.history.replaceState(window.history.state, '', url)
    navigate(`/user/${userId}`)
  }

  async function handleOpenChat() {
    setChatLoading(true)
    try {
      const existingId = convId || activity.conversation_id
      if (existingId) {
        onClose()
        navigate(`/chat/${existingId}`)
        return
      }
      const result = await onJoinChat(activity.id)
      if (result?.error) {
        console.error('joinActivityChat error:', result.error)
        showToast(t('Chat konnte nicht geöffnet werden'), 'error')
        return
      }
      if (result?.convId) {
        setConvId(result.convId)
        onClose()
        navigate(`/chat/${result.convId}`)
      } else {
        showToast(t('Chat konnte nicht erstellt werden'), 'error')
      }
    } finally {
      setChatLoading(false)
    }
  }

  function handleDelete() {
    if (window.confirm(t('Event wirklich löschen?'))) {
      onDelete(activity.id)
    }
  }

  return createPortal(
    <>
      <div style={{ position: 'fixed', inset: 0, zIndex: 9999 }}>
        <div onClick={onClose} style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.4)' }} />
        <div style={{
          position: 'absolute', bottom: 0, left: 0, right: 0, maxWidth: 560, margin: '0 auto',
          background: C.bg,
          borderRadius: '20px 20px 0 0',
          padding: '20px 20px 52px',
          maxHeight: '82%',
          overflowY: 'auto',
          animation: 'worldSheetUp 0.25s ease-out',
        }}>
          <SheetHandle onClose={onClose} margin="0 auto 16px" />

          {/* Aktionen in eigener Zeile – neben dem Titel quetschten bis zu fünf Symbole ihn zusammen */}
          <div style={{ display: 'flex', gap: 4, alignItems: 'center', justifyContent: 'flex-end', margin: '-6px -8px 6px 0' }}>
            {isAppAdmin && activity.is_public !== false && (
              <button
                onClick={() => openHighlightComposer({ kind: 'event', refId: activity.id, label: activity.title })}
                aria-label={t('In Aktuelles anzeigen (Moderation)')}
                title={t('In Aktuelles anzeigen (Moderation)')}
                style={{ border: 'none', background: 'none', cursor: 'pointer', color: C.accentDark, padding: 6, display: 'flex', borderRadius: 8 }}
              >
                <Megaphone size={18} />
              </button>
            )}
            {activity.is_public !== false && (activity.visibility_mode || 'public') === 'public' && (
              <button onClick={() => setSharing(true)} aria-label={t('Teilen')} title={t('Teilen')} style={{ border: 'none', background: 'none', cursor: 'pointer', color: C.accentDark, padding: 6, display: 'flex', borderRadius: 8 }}>
                <Share2 size={18} />
              </button>
            )}
            {canEdit && onEdit && (
              <button onClick={() => setEditing(true)} aria-label={t('Event bearbeiten')} style={{ border: 'none', background: 'none', cursor: 'pointer', color: C.accentDark, padding: 6, display: 'flex', borderRadius: 8 }}>
                <Pencil size={18} />
              </button>
            )}
            {isOwner && (
              <button onClick={handleDelete} aria-label={t('Löschen')} style={{ border: 'none', background: 'none', cursor: 'pointer', color: C.error, padding: 6, display: 'flex', borderRadius: 8 }}>
                <Trash2 size={18} />
              </button>
            )}
            <button onClick={onClose} aria-label={t('Schließen')} style={{ border: 'none', background: 'none', cursor: 'pointer', color: C.textTer, padding: 6, display: 'flex' }}>
              <X size={20} />
            </button>
          </div>
          {/* Header */}
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, marginBottom: 18 }}>
            <div style={{
              width: 52, height: 52, borderRadius: '50%', flexShrink: 0,
              background: C.accentLight, border: `2px solid ${C.accent}`,
              display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 26, overflow: 'hidden',
            }}>
              {activity.avatar_url
                ? <img src={activity.avatar_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                : (activity.activity_emoji || '📍')}
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <p style={{ fontSize: 17, fontWeight: 700, color: C.text, margin: 0 }}>
                {activity.title}
              </p>
              <p style={{ fontSize: 12, color: C.accentDark, margin: '3px 0 0', fontWeight: 600 }}>
                {t(VIS_LABEL[activity.visibility_mode] || '🌐 Öffentlich')}
              </p>
            </div>
          </div>

          {/* Beschreibung – direkt unter Name + Sichtbarkeit */}
          {activity.description && (
            <div style={{ margin: '0 0 14px' }}>
              <Translatable text={activity.description}>
                {shown => (
                  <p style={{ fontSize: 13.5, color: C.text, lineHeight: 1.6, margin: 0 }}>
                    <LinkifiedText text={shown} linkColor={C.accentDark} />
                  </p>
                )}
              </Translatable>
            </div>
          )}
          {Array.isArray(activity.image_urls) && activity.image_urls.length > 0 && (
            <EventImageGallery urls={activity.image_urls} C={C} />
          )}

          {/* Meta */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 14 }}>
            {timeRange && (
              <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                <Calendar size={15} color={C.accentDark} style={{ flexShrink: 0 }} />
                <p style={{ fontSize: 13, color: C.text, margin: 0, fontWeight: 600 }}>
                  {timeRange}
                </p>
              </div>
            )}
            {!timeRange && !recurring && activity.starts_at && (
              <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                <Clock size={15} color={C.accentDark} style={{ flexShrink: 0 }} />
                <p style={{ fontSize: 13, color: C.text, margin: 0 }}>{formatDateTime(activity.starts_at)}</p>
              </div>
            )}
            {recurring && (
              <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                <Repeat size={15} color={C.accentDark} style={{ flexShrink: 0 }} />
                <p style={{ fontSize: 13, color: C.text, margin: 0 }}>
                  {seriesEnded ? t('Serie beendet') : recurrenceLabel}
                  {!seriesEnded && activity.recurrence_end_date && (
                    <span style={{ color: C.textTer }}> · {t('bis {date}', { date: new Date(activity.recurrence_end_date).toLocaleDateString(locale()) })}</span>
                  )}
                </p>
              </div>
            )}
            {activity.recurrence_freq === 'custom' && upcomingDates.length > 1 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4, paddingLeft: 25 }}>
                {upcomingDates.map(s => (
                  <p key={s.start.getTime()} style={{ fontSize: 12.5, color: C.textSec, margin: 0 }}>
                    {formatRange(s.start.toISOString(), s.end ? s.end.toISOString() : null)}
                  </p>
                ))}
              </div>
            )}
            {activity.location_name && (
              <div
                onClick={canFocus ? () => onFocusLocation(activity) : undefined}
                role={canFocus ? 'button' : undefined}
                style={{ display: 'flex', gap: 10, alignItems: 'center', cursor: canFocus ? 'pointer' : 'default' }}>
                <MapPin size={15} color={canFocus ? C.accentDark : C.textSec} style={{ flexShrink: 0 }} />
                <p style={{ fontSize: 13, color: canFocus ? C.accentDark : C.textSec, fontWeight: canFocus ? 600 : 400, margin: 0 }}>
                  {activity.location_name}
                </p>
              </div>
            )}
            {activity.author && (
              <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                <span style={{ fontSize: 14, flexShrink: 0 }}>👤</span>
                <p style={{ fontSize: 13, color: C.textSec, margin: 0 }}>
                  {t('Erstellt von {name}', { name: activity.author.full_name || activity.author.username })}
                </p>
              </div>
            )}
          </div>

          {/* Participants clickable row – "wie viele Geschwister beigetreten sind" */}
          <button
            onClick={() => setShowParticipants(true)}
            style={{
              display: 'flex', alignItems: 'center', gap: 10,
              width: '100%', padding: '12px', borderRadius: 12,
              border: `1px solid ${C.border}`, background: C.bgSec,
              cursor: 'pointer', marginBottom: 14, textAlign: 'left',
            }}
          >
            <Users size={15} color={C.accentDark} style={{ flexShrink: 0 }} />
            {previewParticipants.length > 0 && (
              <div style={{ display: 'flex', alignItems: 'center' }}>
                {previewParticipants.map((p, i) => (
                  <div key={p.user_id || i} style={{ marginLeft: i === 0 ? 2 : -8, zIndex: previewParticipants.length - i }}>
                    <ParticipantAvatar profile={p.profile} size={26} />
                  </div>
                ))}
              </div>
            )}
            <p style={{ fontSize: 13, color: C.text, margin: 0, flex: 1, fontWeight: 600 }}>
              {participants.length}{activity.max_participants ? ` / ${activity.max_participants}` : ''} {t('beigetreten')}
              {isFull && !isJoined && <span style={{ color: C.error, fontWeight: 600 }}> · {t('Voll')}</span>}
            </p>
            <ChevronRight size={15} color={C.textTer} />
          </button>

          {/* Join / Leave – Auswahlfeld zum Beitreten (nur für Nicht-Ersteller) */}
          {!isOwner && (
            <button
              onClick={handleToggleJoin}
              disabled={joining || (isFull && !isJoined)}
              style={{
                width: '100%', padding: '14px 0', borderRadius: 14, marginBottom: 10,
                background: isJoined ? C.accentLight : (isFull ? C.bgSec : C.accent),
                color: isJoined ? C.accentDark : (isFull ? C.textTer : 'var(--color-on-accent)'),
                border: 'none',
                fontSize: 15, fontWeight: 700,
                cursor: (joining || (isFull && !isJoined)) ? 'not-allowed' : 'pointer',
                opacity: joining ? 0.7 : 1, transition: 'all 0.15s',
                display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
              }}
            >
              {!joining && isJoined && <Check size={17} />}
              {joining ? '…' : isFull && !isJoined ? t('Event ist voll') : isJoined ? t('Beigetreten – Austreten') : t('Beitreten')}
            </button>
          )}

          {/* Chat button */}
          <button
            onClick={handleOpenChat}
            disabled={chatLoading}
            style={{
              width: '100%', padding: '12px 0',
              border: `1.5px solid ${C.border}`,
              borderRadius: 12,
              background: C.bg,
              color: C.text,
              fontSize: 14, fontWeight: 600,
              cursor: chatLoading ? 'not-allowed' : 'pointer',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              gap: 8, opacity: chatLoading ? 0.7 : 1, transition: 'opacity 0.15s',
            }}
          >
            <MessageCircle size={16} />
            {chatLoading ? t('Öffne Chat…') : t('Chat öffnen')}
          </button>
        </div>
      </div>

      {showParticipants && (
        <ParticipantsListSheet
          participants={participants}
          onOpenProfile={openProfile}
          authorId={activity.author_id}
          canManage={isOwner && !!onSetAdmin}
          onSetAdmin={(uid, on) => onSetAdmin(activity.id, uid, on)}
          onClose={() => setShowParticipants(false)}
        />
      )}

      {sharing && (
        <ShareEntitySheet
          heading={t('Event teilen')}
          title={activity.title}
          emoji={activity.activity_emoji || '📅'}
          subtitle={timeRange || undefined}
          text={`${activity.activity_emoji || '📅'} ${activity.title}${timeRange ? ` – ${timeRange}` : ''}`}
          url={eventUrl(activity.id)}
          design={eventDesign(activity, timeRange, eventUrl(activity.id))}
          onClose={() => setSharing(false)}
        />
      )}

      {editing && (
        <EditActivityPanel
          activity={activity}
          onSave={(updates) => onEdit(activity.id, updates)}
          onCancel={() => setEditing(false)}
        />
      )}
    </>,
    document.body
  )
}

// ─── Edit-Panel für eigene Events ─────────────────────────────
function toLocalInput(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000)
  return local.toISOString().slice(0, 16)
}

function lastGrapheme(str) {
  const t = (str || '').trim()
  if (!t) return ''
  const arr = Array.from(t)
  return arr.length ? arr[arr.length - 1] : t
}

function EditActivityPanel({ activity, onSave, onCancel }) {
  const { t } = useT()
  const { showToast } = useToast()
  const [title, setTitle] = useState(activity.title || '')
  const [emoji, setEmoji] = useState(activity.activity_emoji || '📍')
  const [description, setDescription] = useState(activity.description || '')
  const [imageUrls, setImageUrls] = useState(activity.image_urls || [])
  const [avatarUrl, setAvatarUrl] = useState(activity.avatar_url || null)
  const [startsAt, setStartsAt] = useState(toLocalInput(activity.starts_at))
  const [endsAt, setEndsAt] = useState(toLocalInput(activity.ends_at))
  const [recurrenceFreq, setRecurrenceFreq] = useState(activity.recurrence_freq || null)
  const [recurrenceInterval, setRecurrenceInterval] = useState(activity.recurrence_interval || 1)
  const [recurrenceWeekdays, setRecurrenceWeekdays] = useState(activity.recurrence_weekdays || [])
  const [recurrenceEndDate, setRecurrenceEndDate] = useState(activity.recurrence_end_date || '')
  const [recurrenceDates, setRecurrenceDates] = useState(() => (activity.recurrence_dates || []).map(d => (
    typeof d === 'object' && d
      ? { start: toLocalInput(d.start), end: toLocalInput(d.end) }
      : { start: toLocalInput(d), end: '' }
  )))
  const [saving, setSaving] = useState(false)

  function selectRecurrenceFreq(key) {
    if (!key) {
      setRecurrenceFreq(null); setRecurrenceInterval(1); setRecurrenceWeekdays([]); setRecurrenceEndDate(''); setRecurrenceDates([])
      return
    }
    setRecurrenceFreq(key)
    if (key === 'weekly' && recurrenceWeekdays.length === 0 && startsAt) {
      setRecurrenceWeekdays([new Date(startsAt).getDay()])
    }
  }

  function toggleRecurrenceWeekday(value) {
    setRecurrenceWeekdays(prev => prev.includes(value) ? prev.filter(d => d !== value) : [...prev, value])
  }

  async function handleSave() {
    if (!title.trim()) { showToast(t('Bitte eine Überschrift angeben'), 'error'); return }
    if (endsAt && startsAt && new Date(endsAt) <= new Date(startsAt)) {
      showToast(t('Ende muss nach dem Start liegen'), 'error'); return
    }
    if (recurrenceFreq === 'custom' && hasInvalidSlot(recurrenceDates)) {
      showToast(t('Ende muss nach dem Start liegen'), 'error'); return
    }
    setSaving(true)
    const ok = await onSave({
      title: title.trim(),
      activity_emoji: emoji || '📍',
      description: description.trim() || null,
      image_urls: imageUrls,
      avatar_url: avatarUrl || null,
      starts_at: startsAt ? new Date(startsAt).toISOString() : null,
      ends_at: endsAt ? new Date(endsAt).toISOString() : null,
      recurrence_freq: recurrenceFreq || null,
      recurrence_interval: recurrenceFreq && recurrenceFreq !== 'custom' ? (Number(recurrenceInterval) || 1) : null,
      recurrence_weekdays: recurrenceFreq === 'weekly' ? recurrenceWeekdays : null,
      recurrence_end_date: recurrenceFreq && recurrenceFreq !== 'custom' ? (recurrenceEndDate || null) : null,
      recurrence_dates: recurrenceFreq === 'custom' ? datesToIso(recurrenceDates) : null,
    })
    setSaving(false)
    if (ok !== false) onCancel()
  }

  const lblS = { display: 'block', fontSize: 12, fontWeight: 600, color: C.text, margin: '0 0 6px' }
  const inpS = {
    width: '100%', padding: '10px 12px', borderRadius: 10, boxSizing: 'border-box',
    border: `1.5px solid ${C.border}`, background: C.bg, color: C.text, fontSize: 14, outline: 'none',
  }
  const stepBtnS = {
    width: 26, height: 26, borderRadius: 8, cursor: 'pointer',
    border: `1.5px solid ${C.border}`, background: C.bg, color: C.text,
    fontSize: 16, fontWeight: 700, lineHeight: 1,
    display: 'flex', alignItems: 'center', justifyContent: 'center',
  }
  const smallToggleS = (active) => ({
    flex: 1, padding: '8px 0', borderRadius: 10, cursor: 'pointer',
    border: `1.5px solid ${active ? C.accent : C.border}`,
    background: active ? C.accent : C.bg,
    color: active ? 'var(--color-on-accent)' : C.textSec,
    fontSize: 12, fontWeight: active ? 700 : 500,
  })

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 10001 }}>
      <div onClick={onCancel} style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.45)' }} />
      <div style={{
        position: 'absolute', bottom: 0, left: 0, right: 0, maxWidth: 560, margin: '0 auto',
        background: C.bg, borderRadius: '20px 20px 0 0',
        padding: '20px 20px calc(28px + env(safe-area-inset-bottom, 0px))',
        maxHeight: '88%', overflowY: 'auto', animation: 'worldSheetUp 0.25s ease-out',
      }}>
        <SheetHandle onClose={onCancel} margin="0 auto 16px" />
        <p style={{ fontSize: 16, fontWeight: 700, color: C.text, margin: '0 0 16px' }}>{t('Event bearbeiten')}</p>

        <div style={{ marginBottom: 14 }}>
          <EventAvatarPicker url={avatarUrl} emoji={emoji} onChange={setAvatarUrl} C={C} />
        </div>

        <div style={{ display: 'flex', gap: 10, marginBottom: 14 }}>
          <div style={{ flexShrink: 0 }}>
            <label style={lblS}>{t('Symbol')}</label>
            <input
              value={emoji}
              onChange={e => setEmoji(lastGrapheme(e.target.value))}
              aria-label={t('Emoji')}
              style={{ ...inpS, width: 60, textAlign: 'center', fontSize: 24, padding: '8px 0' }}
            />
          </div>
          <div style={{ flex: 1 }}>
            <label style={lblS}>{t('Überschrift')}</label>
            <input value={title} onChange={e => setTitle(e.target.value)} maxLength={60} style={inpS} />
          </div>
        </div>

        <label style={lblS}>{t('Infos')}</label>
        <DescriptionField value={description} onChange={setDescription} rows={3} C={C} inputStyle={inpS} />
        <div style={{ marginBottom: 14 }}><EventImagesEditor urls={imageUrls} onChange={setImageUrls} C={C} /></div>

        <div style={{ display: 'flex', gap: 10, marginBottom: 14 }}>
          <div style={{ flex: 1 }}>
            <label style={lblS}>{t('Beginn')}</label>
            <input type="datetime-local" value={startsAt} onChange={e => setStartsAt(e.target.value)} style={inpS} />
          </div>
          <div style={{ flex: 1 }}>
            <label style={lblS}>{t('Ende')}</label>
            <input type="datetime-local" value={endsAt} onChange={e => setEndsAt(e.target.value)} style={inpS} />
          </div>
        </div>

        <label style={lblS}>{t('Wiederholung')}</label>
        <div className="hide-scrollbar" style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 4, marginBottom: recurrenceFreq && recurrenceFreq !== 'custom' ? 10 : 20 }}>
          {RECURRENCE_FREQ_OPTIONS.map(opt => {
            const active = recurrenceFreq === opt.key
            return (
              <button
                key={opt.key ?? 'none'}
                onClick={() => selectRecurrenceFreq(opt.key)}
                style={{
                  padding: '8px 14px', borderRadius: 999, whiteSpace: 'nowrap', flexShrink: 0, cursor: 'pointer',
                  border: `1.5px solid ${active ? C.accent : C.border}`,
                  background: active ? C.accent : C.bg,
                  color: active ? 'var(--color-on-accent)' : C.text,
                  fontSize: 13, fontWeight: active ? 700 : 500,
                }}
              >
                {t(opt.label)}
              </button>
            )
          })}
        </div>

        {recurrenceFreq === 'custom' && (
          <div style={{ marginBottom: 20, marginTop: -10 }}>
            <CustomDatesEditor
              dates={recurrenceDates}
              onChange={setRecurrenceDates}
              startsAt={startsAt}
              endsAt={endsAt}
              C={C}
              inputStyle={inpS}
            />
          </div>
        )}

        {recurrenceFreq && recurrenceFreq !== 'custom' && (
          <div style={{ marginBottom: 20, padding: 12, borderRadius: 12, background: C.bgSec, border: `1px solid ${C.border}` }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span style={{ fontSize: 13, color: C.text }}>{t('Alle ')}</span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <button onClick={() => setRecurrenceInterval(v => Math.max(1, (Number(v) || 1) - 1))} style={stepBtnS}>−</button>
                <span style={{ fontSize: 14, fontWeight: 700, color: C.text, minWidth: 18, textAlign: 'center' }}>
                  {recurrenceInterval || 1}
                </span>
                <button onClick={() => setRecurrenceInterval(v => Math.min(30, (Number(v) || 1) + 1))} style={stepBtnS}>+</button>
              </div>
              <span style={{ fontSize: 13, color: C.text }}>{t(intervalUnitLabel(recurrenceFreq, recurrenceInterval))}</span>
            </div>

            {recurrenceFreq === 'weekly' && (
              <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginTop: 12 }}>
                {WEEKDAY_OPTIONS.map(w => {
                  const sel = recurrenceWeekdays.includes(w.value)
                  return (
                    <button
                      key={w.value}
                      onClick={() => toggleRecurrenceWeekday(w.value)}
                      style={{
                        width: 34, height: 34, borderRadius: 9, fontSize: 12, fontWeight: 700, cursor: 'pointer',
                        border: `1.5px solid ${sel ? C.accent : C.border}`,
                        background: sel ? C.accent : C.bg,
                        color: sel ? 'var(--color-on-accent)' : C.textSec,
                      }}
                    >
                      {t(w.label)}
                    </button>
                  )
                })}
              </div>
            )}

            <div style={{ marginTop: 12 }}>
              <span style={{ fontSize: 12, color: C.textSec, display: 'block', marginBottom: 6 }}>{t('Endet')}</span>
              <div style={{ display: 'flex', gap: 6 }}>
                <button onClick={() => setRecurrenceEndDate('')} style={smallToggleS(!recurrenceEndDate)}>{t('Nie')}</button>
                <button
                  onClick={() => setRecurrenceEndDate(recurrenceEndDate || (startsAt ? startsAt.slice(0, 10) : ''))}
                  style={smallToggleS(!!recurrenceEndDate)}
                >
                  {t('An einem Datum')}
                </button>
              </div>
              {recurrenceEndDate && (
                <input
                  type="date"
                  value={recurrenceEndDate}
                  min={startsAt ? startsAt.slice(0, 10) : undefined}
                  onChange={e => setRecurrenceEndDate(e.target.value)}
                  style={{ ...inpS, marginTop: 8 }}
                />
              )}
            </div>
          </div>
        )}

        <div style={{ display: 'flex', gap: 10 }}>
          <button onClick={onCancel} disabled={saving} style={{ flex: 1, padding: '12px 0', borderRadius: 12, border: `1.5px solid ${C.border}`, background: 'none', color: C.textSec, fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>
            {t('Abbrechen')}
          </button>
          <button onClick={handleSave} disabled={saving} style={{ flex: 2, padding: '12px 0', borderRadius: 12, border: 'none', background: C.accent, color: 'var(--color-on-accent)', fontSize: 14, fontWeight: 700, cursor: 'pointer' }}>
            {saving ? t('Speichern…') : t('Speichern')}
          </button>
        </div>
      </div>
    </div>
  )
}
