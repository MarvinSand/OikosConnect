import Translatable from '../components/common/Translatable'
import { useState, useEffect, useRef, useCallback, lazy, Suspense } from 'react'
import { scrollContainerToBottom, scrollContainerToElement } from '../lib/scroll'
import { useParams, useNavigate, useLocation } from 'react-router-dom'
import { ArrowLeft, Plus, SendHorizontal, X, Smile, CornerUpLeft, Forward, Copy, Pin, Trash2, PinOff, ChevronUp, Camera, Eye, Flag, Mic, BookOpen, HandHeart, Paperclip, Trash2 as TrashIcon, Pause, Lock, ChevronLeft, FileText, Download } from 'lucide-react'
import ModerationSheet from '../components/common/ModerationSheet'
import BodyPortal from '../components/common/BodyPortal'
import { useSheetDismiss } from '../hooks/useSheetDismiss'
const ActivityChatInfoSheet = lazy(() => import('../components/worldmap/ActivityChatInfoSheet'))
import { supabase } from '../lib/supabase'
import { useAuth } from '../hooks/useAuth'
import { useChat } from '../hooks/useChat'
import MediaPlayer from '../components/common/MediaPlayer'
import { useVoiceRecorder } from '../hooks/useVoiceRecorder'
import { mediaUrl, fmtDuration, probeDuration, compressVideoFile, MAX_VIDEO_SEC } from '../lib/media'
import { useConversations } from '../hooks/useConversations'
import { useToast } from '../context/ToastContext'
import { useT, tr, getLang, getLocale } from '../i18n'
import { buildBibleLink } from '../lib/bibleLink'
import { parseReferenceQuery } from '../lib/bibleBooks'

// ─── Helpers ─────────────────────────────────────────────────
function formatDaySeparator(isoString) {
  const date = new Date(isoString)
  const now = new Date()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const yesterday = new Date(today.getTime() - 86400000)
  const msgDate = new Date(date.getFullYear(), date.getMonth(), date.getDate())

  if (msgDate.getTime() === today.getTime()) return tr('Heute')
  if (msgDate.getTime() === yesterday.getTime()) return tr('Gestern')
  return date.toLocaleDateString(getLocale(), { day: 'numeric', month: 'long', year: 'numeric' })
}

function formatTime(isoString) {
  if (!isoString) return ''
  return new Date(isoString).toLocaleTimeString(getLocale(), { hour: '2-digit', minute: '2-digit' })
}

function sameDay(a, b) {
  const da = new Date(a)
  const db = new Date(b)
  return (
    da.getFullYear() === db.getFullYear() &&
    da.getMonth() === db.getMonth() &&
    da.getDate() === db.getDate()
  )
}

function previewText(msg) {
  if (!msg) return ''
  if (msg.is_deleted) return tr('(Nachricht gelöscht)')
  if (msg.type === 'prayer_request') return `🙏 ${msg.text || tr('Gebetsanliegen')}`
  if (msg.type === 'bible_verse') return `📖 ${msg.bible_verse_reference || tr('Bibelvers')}`
  if (msg.type === 'audio') return tr('🎤 Sprachnachricht')
  if (msg.type === 'video') return tr('🎥 Videonachricht')
  if (msg.type === 'file') return `📎 ${msg.file_name || tr('Dokument')}`
  if (msg.type === 'photo') return msg.is_view_once ? tr('📷 Foto (einmal ansehen)') : tr('📷 Foto')
  return msg.text || ''
}

// ─── Dokument-Nachricht ────────────────────────────────────────
function FileMessage({ msg, isOwn }) {
  const url = msg.file_path ? supabase.storage.from('chat-files').getPublicUrl(msg.file_path).data?.publicUrl : null
  const color = isOwn ? 'var(--color-bubble-own-text)' : 'var(--color-bubble-other-text)'
  const kb = msg.file_size ? (msg.file_size > 1048576 ? (msg.file_size / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(msg.file_size / 1024)) + ' KB') : ''
  return (
    <a href={url || undefined} target="_blank" rel="noopener noreferrer" download={msg.file_name || undefined}
      style={{ display: 'flex', alignItems: 'center', gap: 10, textDecoration: 'none', color, minWidth: 160, maxWidth: 260 }}>
      <span style={{ width: 40, height: 40, borderRadius: 10, background: 'rgba(127,127,127,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><FileText size={20} color={color} /></span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: 13.5, fontWeight: 600, wordBreak: 'break-word', lineHeight: 1.3 }}>{msg.file_name || 'Dokument'}</span>
        {kb && <span style={{ display: 'block', fontSize: 11.5, opacity: 0.7 }}>{kb}</span>}
      </span>
      <Download size={16} color={color} style={{ flexShrink: 0, opacity: 0.8 }} />
    </a>
  )
}

// ─── Foto-Nachricht (inkl. „einmal ansehen") ──────────────────
function PhotoMessage({ msg, isOwn, photoUrl, onView }) {
  const { t } = useT()
  const viewed = !!msg.viewed_at || (msg.is_view_once && !msg.image_path)
  const labelColor = isOwn ? 'var(--color-bubble-own-text)' : 'var(--color-bubble-other-text)'

  // View-once: bereits angesehen (oder Foto entfernt)
  if (msg.is_view_once && viewed) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '4px 2px' }}>
        <Eye size={16} color={labelColor} style={{ opacity: 0.7 }} />
        <span style={{ fontFamily: 'Lora, serif', fontSize: 13.5, fontStyle: 'italic', color: labelColor, opacity: 0.8 }}>{t('Foto angesehen')}</span>
      </div>
    )
  }

  // View-once: eigener Versand (nicht erneut ansehbar)
  if (msg.is_view_once && isOwn) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '4px 2px' }}>
        <Camera size={16} color={labelColor} />
        <span style={{ fontFamily: 'Lora, serif', fontSize: 13.5, color: labelColor }}>{t('Foto · einmal ansehen')}</span>
      </div>
    )
  }

  // View-once: Empfänger, noch nicht angesehen → antippen zum Ansehen
  if (msg.is_view_once && !isOwn) {
    return (
      <button
        onClick={() => onView(msg, photoUrl(msg.image_path))}
        style={{
          display: 'flex', alignItems: 'center', gap: 8, padding: '8px 10px',
          border: 'none', borderRadius: 12, cursor: 'pointer',
          backgroundColor: 'rgba(127,127,127,0.14)', color: labelColor,
          fontFamily: 'Lora, serif', fontSize: 13.5, fontWeight: 600,
        }}
      >
        <Camera size={16} />{' '}{t('Foto · Tippen zum Ansehen')}</button>
    )
  }

  // Normales Foto: inline anzeigen
  const url = photoUrl(msg.image_path)
  if (!url) {
    return <span style={{ fontFamily: 'Lora, serif', fontSize: 13.5, color: labelColor, fontStyle: 'italic' }}>{t('📷 Foto nicht verfügbar')}</span>
  }
  return (
    <img
      src={url}
      alt={t('Foto')}
      onClick={() => onView(msg, url)}
      style={{ maxWidth: 220, width: '100%', borderRadius: 12, display: 'block', cursor: 'pointer' }}
    />
  )
}

const QUICK_REACTIONS = ['🙏', '❤️', '🙌', '👍', '🔥', '😂', '🥺', '😮']

// ─── Avatar ───────────────────────────────────────────────────
function Avatar({ name, size = 36, isChristian, avatarUrl }) {
  const initials = (name || '?').trim().split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase()
  if (avatarUrl) {
    return (
      <img
        src={avatarUrl}
        alt={name || ''}
        style={{ width: size, height: size, borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }}
        onError={e => { e.target.style.display = 'none' }}
      />
    )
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

// ─── Prayer Request Card ──────────────────────────────────────
function PrayerCard({ msg, isOwn, user, showToast }) {
  const { t } = useT()
  const navigate = useNavigate()
  const [logging, setLogging] = useState(false)
  const linkedId = msg.personal_prayer_request_id || msg.prayer_request_id

  async function handlePray() {
    setLogging(true)
    try {
      if (msg.personal_prayer_request_id) {
        await supabase.from('personal_prayer_logs').insert({
          request_id: msg.personal_prayer_request_id,
          user_id: user.id,
        })
      } else if (msg.prayer_request_id) {
        await supabase.from('prayer_logs').insert({
          prayer_request_id: msg.prayer_request_id,
          user_id: user.id,
        })
      }
      showToast(t('Gebet protokolliert 🙏'))
    } catch (e) {
      showToast(t('Fehler beim Protokollieren'), 'error')
    } finally {
      setLogging(false)
    }
  }

  return (
    <div style={{ minWidth: 0 }}>
      <p style={{
        fontFamily: 'Lora, serif',
        fontSize: 10,
        fontWeight: 600,
        textTransform: 'uppercase',
        letterSpacing: '0.5px',
        color: isOwn ? 'var(--color-bubble-own-text-muted)' : 'var(--color-text-light)',
        margin: '0 0 4px 0',
      }}>{t('🙏 Gebetsanliegen')}</p>
      <p style={{
        fontFamily: 'Lora, serif',
        fontSize: 14,
        fontWeight: 700,
        color: isOwn ? 'var(--color-bubble-own-text)' : 'var(--color-text)',
        margin: '0 0 4px 0',
      }}>
        {msg.text}
      </p>
      {msg.bible_verse_text && (
        <p style={{
          fontFamily: 'Lora, serif',
          fontSize: 12,
          fontStyle: 'italic',
          color: isOwn ? 'var(--color-bubble-own-text-muted)' : 'var(--color-text-muted)',
          margin: '0 0 8px 0',
        }}>
          {msg.bible_verse_text}
        </p>
      )}
      <button
        onClick={handlePray}
        disabled={logging}
        style={{
          padding: '5px 12px',
          borderRadius: 8,
          border: isOwn ? '1.5px solid var(--color-bubble-own-text-muted)' : '1.5px solid var(--color-warm-1)',
          backgroundColor: 'transparent',
          color: isOwn ? 'var(--color-bubble-own-text)' : 'var(--color-warm-1)',
          fontFamily: 'Lora, serif',
          fontSize: 12,
          fontWeight: 500,
          cursor: 'pointer',
        }}
      >
        {logging ? '…' : t('Beten 🙏')}
      </button>
      {/* Zur vollen Gebets-Karte – dort gibt es Kommentare, Gebetsliste und
          Weiterleiten, genau wie überall sonst. */}
      {linkedId && (
        <button
          onClick={() => navigate(`/prayer/${linkedId}`)}
          style={{
            marginLeft: 8, padding: '5px 12px', borderRadius: 8,
            border: `1.5px solid ${isOwn ? 'var(--color-bubble-own-text-muted)' : 'var(--color-border)'}`,
            backgroundColor: 'transparent',
            color: isOwn ? 'var(--color-bubble-own-text)' : 'var(--color-text-secondary)',
            fontFamily: 'Lora, serif', fontSize: 12, fontWeight: 500, cursor: 'pointer',
          }}
        >{t('Öffnen')}</button>
      )}
    </div>
  )
}

// ─── Bible Verse Card ─────────────────────────────────────────
// Stellenname ist ein blauer Link: Tippen öffnet die Bibel an der Stelle (mit
// Kontext). Neue Nachrichten tragen book/chapter/verse strukturiert; ältere nur
// die Stellenangabe als Text → dann wird sie geparst.
function bibleLinkOf(msg) {
  if (msg.bible_book && msg.bible_chapter != null) {
    return buildBibleLink({
      bibleId: msg.bible_id, book: msg.bible_book, chapter: msg.bible_chapter,
      verseStart: msg.bible_verse_start, verseEnd: msg.bible_verse_end,
    })
  }
  const parsed = parseReferenceQuery(msg.bible_verse_reference)
  return parsed ? buildBibleLink(parsed) : null
}

function BibleVerseCard({ msg, isOwn }) {
  const navigate = useNavigate()
  const to = bibleLinkOf(msg)
  const linkColor = isOwn ? 'var(--color-bubble-own-link)' : 'var(--color-accent-dark)'
  return (
    <div style={{ minWidth: 0 }}>
      {msg.text && (
        <p style={{
          fontFamily: 'Lora, serif', fontSize: 14.5, margin: '0 0 8px 0', lineHeight: 1.45,
          whiteSpace: 'pre-wrap', wordBreak: 'break-word',
          color: isOwn ? 'var(--color-bubble-own-text)' : 'var(--color-bubble-other-text)',
        }}>{msg.text}</p>
      )}
      <button
        type="button"
        disabled={!to}
        onClick={e => { e.stopPropagation(); if (to) navigate(to) }}
        style={{
          display: 'block', border: 'none', background: 'none', padding: 0, margin: '0 0 4px 0',
          textAlign: 'left', cursor: to ? 'pointer' : 'default',
          fontFamily: 'Lora, serif', fontSize: 13, fontWeight: 700,
          color: to ? linkColor : (isOwn ? 'var(--color-bubble-own-text)' : 'var(--color-text)'),
          textDecoration: to ? 'underline' : 'none', textUnderlineOffset: 3,
        }}
      >
        📖 {msg.bible_verse_reference}
      </button>
      <p style={{
        fontFamily: 'Lora, serif',
        fontSize: 13,
        fontStyle: 'italic',
        color: isOwn ? 'var(--color-bubble-own-text-muted)' : 'var(--color-text-muted)',
        margin: 0,
        lineHeight: 1.5,
      }}>
        {msg.bible_verse_text}
      </p>
    </div>
  )
}

// ─── Reply Preview (inline in bubble) ─────────────────────────
function ReplyQuote({ repliedMsg, isOwn, onJump }) {
  if (!repliedMsg) return null
  const senderName = repliedMsg.profiles?.full_name || repliedMsg.profiles?.username || tr('Geschwister')
  return (
    <button
      onClick={e => { e.stopPropagation(); onJump?.(repliedMsg.id) }}
      style={{
        display: 'block', width: '100%', textAlign: 'left',
        padding: '6px 8px',
        borderLeft: `3px solid ${isOwn ? 'var(--color-bubble-own-text-muted)' : 'var(--color-accent)'}`,
        backgroundColor: isOwn
          ? 'color-mix(in srgb, var(--color-bubble-own-text) 10%, transparent)'
          : 'var(--color-bg-secondary)',
        borderRadius: 6,
        marginBottom: 6,
        border: 'none',
        cursor: 'pointer',
      }}
    >
      <p style={{
        fontFamily: 'Lora, serif', fontSize: 11, fontWeight: 700, margin: 0,
        color: isOwn ? 'var(--color-bubble-own-text)' : 'var(--color-accent)',
      }}>
        {senderName}
      </p>
      <p style={{
        fontFamily: 'Lora, serif', fontSize: 12, margin: '2px 0 0',
        color: isOwn ? 'var(--color-bubble-own-text-muted)' : 'var(--color-text-muted)',
        overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
      }}>
        {previewText(repliedMsg)}
      </p>
    </button>
  )
}

// ─── Reactions strip below bubble ─────────────────────────────
function ReactionsBar({ reactions, currentUserId, onToggle }) {
  if (!reactions || reactions.length === 0) return null
  // Group by emoji
  const groups = {}
  for (const r of reactions) {
    if (!groups[r.emoji]) groups[r.emoji] = []
    groups[r.emoji].push(r)
  }
  const entries = Object.entries(groups)
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 4 }}>
      {entries.map(([emoji, rs]) => {
        const mine = rs.some(r => r.user_id === currentUserId)
        return (
          <button
            key={emoji}
            onClick={() => onToggle(emoji)}
            style={{
              display: 'inline-flex', alignItems: 'center', gap: 4,
              padding: '2px 8px', borderRadius: 999,
              fontSize: 12,
              border: `1px solid ${mine ? 'var(--color-accent)' : 'var(--color-warm-3)'}`,
              backgroundColor: mine ? 'rgba(74,103,65,0.12)' : 'var(--color-white)',
              color: 'var(--color-text)',
              cursor: 'pointer',
              fontFamily: 'Lora, serif',
            }}
          >
            <span>{emoji}</span>
            <span style={{ fontSize: 11, fontWeight: 600 }}>{rs.length}</span>
          </button>
        )
      })}
    </div>
  )
}

// ─── Long-press hook ──────────────────────────────────────────
function useLongPress(callback, ms = 500) {
  const timerRef = useRef(null)
  const triggered = useRef(false)

  const start = useCallback((e) => {
    triggered.current = false
    timerRef.current = setTimeout(() => {
      triggered.current = true
      callback(e)
    }, ms)
  }, [callback, ms])

  const cancel = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
  }, [])

  return {
    onTouchStart: start,
    onTouchEnd: cancel,
    onTouchMove: cancel,
    onTouchCancel: cancel,
    wasTriggered: () => triggered.current,
  }
}

// ─── Message Bubble ───────────────────────────────────────────
// ─── Absender-Profil (Tipp auf Name/Avatar im Community-Chat) ──
function SenderProfileSheet({ profile, userId, onClose }) {
  const { t } = useT()
  const navigate = useNavigate()
  const { showToast } = useToast()
  const sheetRef = useSheetDismiss(onClose, 'translateX(-50%)')
  const [busy, setBusy] = useState(false)
  const name = profile?.full_name || profile?.username || tr('Geschwister')
  const identityLabel = profile?.is_christian === false
    ? t('Noch nicht Christ/in')
    : profile?.gender === 'brother' ? t('Bruder in Christus')
    : profile?.gender === 'sister' ? t('Schwester in Christus')
    : t('Bruder/Schwester in Christus')

  async function startChat() {
    if (busy) return
    setBusy(true)
    const { data: convId, error } = await supabase.rpc('start_direct_chat', { other_user_id: userId })
    setBusy(false)
    if (error) { showToast(error.message?.includes('dm_restricted') ? t('Diese Person nimmt nur Nachrichten von Geschwistern an.') : t('Fehler beim Öffnen des Chats'), 'error'); return }
    onClose(); navigate(`/chat/${convId}`)
  }

  return (
    <BodyPortal>
      <div onClick={onClose} className="fixed inset-0 bg-black/30 z-[70]" />
      <div ref={sheetRef} className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-[480px] bg-surface rounded-t-[28px] z-[71] p-6 shadow-glass animate-[sheetSlideUp_0.25s_ease-out]" style={{ paddingBottom: 'calc(32px + env(safe-area-inset-bottom, 0px))' }}>
        <div className="w-10 h-1.5 bg-warm-3 rounded-full mx-auto mb-5" />
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 18 }}>
          <Avatar name={name} size={60} isChristian={profile?.is_christian} avatarUrl={profile?.avatar_url} />
          <div style={{ minWidth: 0 }}>
            <p style={{ fontFamily: 'Lora, serif', fontSize: 19, fontWeight: 700, color: 'var(--color-text)', margin: 0 }}>{name}</p>
            {profile?.username && <p style={{ fontFamily: 'Lora, serif', fontSize: 13, color: 'var(--color-text-muted)', margin: '1px 0 0' }}>@{profile.username}</p>}
            <p style={{ fontFamily: 'Lora, serif', fontSize: 12.5, fontWeight: 600, color: 'var(--color-accent-dark)', margin: '3px 0 0' }}>{identityLabel}</p>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <button onClick={startChat} disabled={busy} style={{ flex: 1, padding: '13px 0', borderRadius: 12, border: 'none', background: 'var(--color-warm-1)', color: 'var(--color-bg)', fontFamily: 'Lora, serif', fontSize: 14, fontWeight: 700, cursor: 'pointer' }}>
            {t('Nachricht senden')}
          </button>
          <button onClick={() => { onClose(); navigate(`/user/${userId}`) }} style={{ flex: 1, padding: '13px 0', borderRadius: 12, border: '1.5px solid var(--color-warm-3)', background: 'transparent', color: 'var(--color-text)', fontFamily: 'Lora, serif', fontSize: 14, fontWeight: 700, cursor: 'pointer' }}>
            {t('Profil anzeigen')}
          </button>
        </div>
      </div>
    </BodyPortal>
  )
}

function MessageBubble({ msg, isOwn, isCommunity, repliedMsg, onOpenMenu, onJumpTo, onToggleReaction, user, showToast, registerRef, photoUrl, onViewPhoto, onOpenSender }) {
  const { t } = useT()
  const bubbleRef = useRef(null)

  useEffect(() => {
    registerRef?.(msg.id, bubbleRef.current)
    return () => registerRef?.(msg.id, null)
  }, [msg.id])

  const longPress = useLongPress((e) => {
    onOpenMenu(msg, bubbleRef.current)
  }, 450)

  function handleContextMenu(e) {
    e.preventDefault()
    onOpenMenu(msg, bubbleRef.current)
  }

  function handleClick(e) {
    // If long-press fired, swallow click
    if (longPress.wasTriggered()) {
      e.preventDefault()
      e.stopPropagation()
    }
  }

  const senderName = msg.profiles?.full_name || msg.profiles?.username || '…'

  return (
    <div
      ref={bubbleRef}
      data-message-id={msg.id}
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: isOwn ? 'flex-end' : 'flex-start',
        marginBottom: 6,
        position: 'relative',
        scrollMarginTop: 120,
      }}
      onContextMenu={msg.is_deleted ? undefined : handleContextMenu}
      onTouchStart={msg.is_deleted ? undefined : longPress.onTouchStart}
      onTouchEnd={msg.is_deleted ? undefined : longPress.onTouchEnd}
      onTouchMove={msg.is_deleted ? undefined : longPress.onTouchMove}
      onTouchCancel={msg.is_deleted ? undefined : longPress.onTouchCancel}
      onClick={handleClick}
    >
      {/* Sender name + avatar for community/activity chats (non-own) */}
      {isCommunity && !isOwn && (
        <div
          role="button"
          onClick={(e) => { e.stopPropagation(); if (msg.sender_id) onOpenSender?.(msg) }}
          style={{ display: 'flex', alignItems: 'center', gap: 5, margin: '0 0 2px 4px', cursor: 'pointer' }}
        >
          <Avatar name={senderName} size={16} isChristian={msg.profiles?.is_christian} avatarUrl={msg.profiles?.avatar_url} />
          <p style={{
            fontFamily: 'Lora, serif',
            fontSize: 11,
            color: 'var(--color-text-muted)',
            margin: 0,
            fontStyle: 'italic',
          }}>
            {senderName}
          </p>
        </div>
      )}

      <div
        style={{
          maxWidth: '75%',
          padding: msg.is_deleted ? '8px 12px' : '10px 14px',
          borderRadius: isOwn ? '20px 20px 6px 20px' : '20px 20px 20px 6px',
          backgroundColor: msg.is_deleted
            ? 'transparent'
            : isOwn
              ? 'var(--color-bubble-own)'
              : 'var(--color-bubble-other)',
          border: msg.is_deleted
            ? 'none'
            : isOwn
              ? '1px solid var(--color-bubble-own-border)'
              : '1px solid var(--color-bubble-other-border)',
          boxShadow: msg.is_deleted ? 'none' : 'var(--shadow-bubble)',
          cursor: msg.is_deleted ? 'default' : 'context-menu',
          userSelect: msg.is_deleted ? 'auto' : 'none',
          WebkitUserSelect: msg.is_deleted ? 'auto' : 'none',
        }}
      >
        {/* Reply quote */}
        {!msg.is_deleted && msg.reply_to_id && (
          <ReplyQuote repliedMsg={repliedMsg} isOwn={isOwn} onJump={onJumpTo} />
        )}

        {/* Forwarded indicator */}
        {!msg.is_deleted && msg.forwarded_from_id && (
          <p style={{
            fontFamily: 'Lora, serif', fontSize: 11, fontStyle: 'italic',
            margin: '0 0 4px',
            color: isOwn ? 'var(--color-bubble-own-text-muted)' : 'var(--color-text-muted)',
            display: 'flex', alignItems: 'center', gap: 4,
          }}>
            <Forward size={11} />{' '}{t('Weitergeleitet')}</p>
        )}

        {msg.is_deleted ? (
          <p style={{
            fontFamily: 'Lora, serif',
            fontSize: 13,
            fontStyle: 'italic',
            color: 'var(--color-text-light)',
            margin: 0,
          }}>{t('Nachricht gelöscht')}</p>
        ) : msg.type === 'prayer_request' ? (
          <PrayerCard msg={msg} isOwn={isOwn} user={user} showToast={showToast} />
        ) : msg.type === 'bible_verse' ? (
          <BibleVerseCard msg={msg} isOwn={isOwn} />
        ) : (msg.type === 'audio' || msg.type === 'video') ? (
          <MediaPlayer src={mediaUrl(msg.media_path)} kind={msg.type} duration={msg.media_duration}
            color={isOwn ? 'var(--color-bubble-own-text)' : 'var(--color-bubble-other-text)'} />
        ) : msg.type === 'file' ? (
          <FileMessage msg={msg} isOwn={isOwn} />
        ) : msg.type === 'photo' ? (
          <PhotoMessage msg={msg} isOwn={isOwn} photoUrl={photoUrl} onView={onViewPhoto} />
        ) : (
          <Translatable text={isOwn ? '' : msg.text} color="var(--color-bubble-other-link, var(--color-accent-dark))">
            {shown => (
              <p style={{
                fontFamily: 'Lora, serif',
                fontSize: 14.5,
                color: isOwn ? 'var(--color-bubble-own-text)' : 'var(--color-bubble-other-text)',
                margin: 0,
                lineHeight: 1.5,
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-word',
              }}>
                {isOwn ? msg.text : shown}
              </p>
            )}
          </Translatable>
        )}
      </div>

      {/* Reactions */}
      {!msg.is_deleted && (
        <div style={{ alignSelf: isOwn ? 'flex-end' : 'flex-start', maxWidth: '75%' }}>
          <ReactionsBar
            reactions={msg.reactions}
            currentUserId={user?.id}
            onToggle={(emoji) => onToggleReaction(msg.id, emoji)}
          />
        </div>
      )}

      {/* Timestamp + pin badge */}
      {!msg.is_deleted && (
        <p style={{
          fontFamily: 'Lora, serif',
          fontSize: 10,
          color: 'var(--color-text-light)',
          margin: '2px 4px 0',
          display: 'flex', alignItems: 'center', gap: 4,
        }}>
          {msg.is_pinned && <Pin size={10} />}
          {formatTime(msg.created_at)}
          {msg._optimistic && ' ·'}
        </p>
      )}
    </div>
  )
}

// ─── Message Context Menu (long-press / right-click) ──────────
function MessageContextMenu({ msg, isOwn, anchorRect, onClose, onAction }) {
  const { t } = useT()
  const [showEmojiPicker, setShowEmojiPicker] = useState(false)
  const menuRef = useRef(null)
  const [pos, setPos] = useState({ top: 0, left: 0, place: 'below' })

  useEffect(() => {
    if (!anchorRect || !menuRef.current) return
    const menuH = menuRef.current.offsetHeight
    const menuW = menuRef.current.offsetWidth
    const vh = window.innerHeight
    const vw = window.innerWidth

    let top = anchorRect.bottom + 8
    let place = 'below'
    if (top + menuH > vh - 20) {
      top = anchorRect.top - menuH - 8
      place = 'above'
    }
    if (top < 12) top = 12

    let left = isOwn ? anchorRect.right - menuW : anchorRect.left
    if (left + menuW > vw - 12) left = vw - menuW - 12
    if (left < 12) left = 12
    setPos({ top, left, place })
  }, [anchorRect, showEmojiPicker, isOwn])

  const actions = [
    { key: 'reply',   icon: CornerUpLeft, label: t('Antworten'), show: true },
    { key: 'forward', icon: Forward,      label: t('Weiterleiten'), show: !msg.is_deleted },
    { key: 'copy',    icon: Copy,         label: t('Kopieren'), show: !!(msg.text || msg.bible_verse_text) },
    { key: msg.is_pinned ? 'unpin' : 'pin', icon: msg.is_pinned ? PinOff : Pin, label: msg.is_pinned ? t('Lösen') : t('Pinnen'), show: true },
    { key: 'delete',  icon: Trash2,       label: t('Löschen'), show: isOwn, danger: true },
    { key: 'report',  icon: Flag,         label: t('Melden / Blockieren'), show: !isOwn && !msg.is_deleted, danger: true },
  ].filter(a => a.show)

  return (
    <>
      <div
        onClick={onClose}
        onContextMenu={e => { e.preventDefault(); onClose() }}
        style={{ position: 'fixed', inset: 0, zIndex: 200, backgroundColor: 'rgba(0,0,0,0.04)' }}
      />
      <div
        ref={menuRef}
        style={{
          position: 'fixed',
          top: pos.top,
          left: pos.left,
          zIndex: 201,
          backgroundColor: 'var(--color-white)',
          borderRadius: 14,
          boxShadow: '0 8px 24px rgba(0,0,0,0.18)',
          border: '1px solid var(--color-warm-3)',
          minWidth: 220,
          overflow: 'hidden',
          animation: 'menuFadeIn 0.12s ease-out',
        }}
      >
        {/* Quick reactions row */}
        <div style={{
          display: 'flex', alignItems: 'center', gap: 4,
          padding: '8px 8px',
          borderBottom: '1px solid var(--color-warm-3)',
        }}>
          {QUICK_REACTIONS.slice(0, 6).map(em => (
            <button
              key={em}
              onClick={() => { onAction('react', em); onClose() }}
              style={{
                width: 34, height: 34, borderRadius: 999, border: 'none',
                background: 'transparent', cursor: 'pointer', fontSize: 18,
              }}
            >
              {em}
            </button>
          ))}
          <button
            onClick={() => setShowEmojiPicker(v => !v)}
            style={{
              width: 34, height: 34, borderRadius: 999, border: 'none',
              background: 'var(--color-bg-secondary)', cursor: 'pointer',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              color: 'var(--color-text-secondary)',
            }}
          >
            <Smile size={16} />
          </button>
        </div>

        {showEmojiPicker && (
          <div style={{
            padding: 8, display: 'grid',
            gridTemplateColumns: 'repeat(8, 1fr)', gap: 2,
            borderBottom: '1px solid var(--color-warm-3)',
            maxHeight: 180, overflowY: 'auto',
          }}>
            {['😀','😁','😂','🤣','😊','😍','😘','😎',
              '🤩','🥳','🤔','😐','😢','😭','😡','🤯',
              '🙏','❤️','🧡','💛','💚','💙','💜','🤍',
              '🙌','👍','👎','👏','💪','🔥','✨','💯',
              '✝️','🕊️','📖','⛪','🌿','☀️','🌙','⭐'].map(em => (
              <button key={em}
                onClick={() => { onAction('react', em); onClose() }}
                style={{ border: 'none', background: 'transparent', cursor: 'pointer', fontSize: 18, padding: 4, borderRadius: 6 }}
              >{em}</button>
            ))}
          </div>
        )}

        {actions.map(a => {
          const Icon = a.icon
          return (
            <button
              key={a.key}
              onClick={() => { onAction(a.key); onClose() }}
              style={{
                display: 'flex', alignItems: 'center', gap: 12,
                width: '100%', padding: '12px 16px',
                border: 'none', background: 'none', cursor: 'pointer',
                fontFamily: 'Lora, serif', fontSize: 14,
                color: a.danger ? '#C0392B' : 'var(--color-text)',
                textAlign: 'left',
              }}
            >
              <Icon size={16} />
              {a.label}
            </button>
          )
        })}
      </div>
    </>
  )
}

// ─── Pinned messages bar (top, like Telegram) ─────────────────
function PinnedBar({ pinned, onJump, onUnpin, canUnpin }) {
  const { t } = useT()
  const [idx, setIdx] = useState(0)

  useEffect(() => {
    if (idx >= pinned.length) setIdx(0)
  }, [pinned.length, idx])

  if (!pinned || pinned.length === 0) return null
  const current = pinned[Math.min(idx, pinned.length - 1)]
  const senderName = current.profiles?.full_name || current.profiles?.username || tr('Geschwister')

  function handleClick() {
    onJump(current.id)
    if (pinned.length > 1) {
      setIdx(i => (i + 1) % pinned.length)
    }
  }

  return (
    <div
      style={{
        display: 'flex', alignItems: 'center', gap: 10,
        padding: '8px 12px',
        backgroundColor: 'var(--color-white)',
        borderBottom: '1px solid var(--color-warm-3)',
        cursor: 'pointer',
        position: 'sticky', top: 0, zIndex: 15,
      }}
      onClick={handleClick}
    >
      {/* Indicator (Telegram-style left bar with multiple segments) */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 2, height: 32, justifyContent: 'center' }}>
        {pinned.slice(0, Math.min(pinned.length, 4)).map((_, i) => (
          <div
            key={i}
            style={{
              width: 2,
              flex: 1,
              borderRadius: 2,
              backgroundColor: i === Math.min(idx, pinned.length - 1) ? 'var(--color-accent)' : 'var(--color-warm-3)',
            }}
          />
        ))}
      </div>

      <Pin size={14} color="var(--color-accent)" />

      <div style={{ flex: 1, minWidth: 0 }}>
        <p style={{
          margin: 0, fontFamily: 'Lora, serif',
          fontSize: 11, fontWeight: 700, color: 'var(--color-accent)',
        }}>{t('Angeheftete Nachricht')}{pinned.length > 1 ? ` ${Math.min(idx, pinned.length - 1) + 1}/${pinned.length}` : ''}
        </p>
        <p style={{
          margin: '1px 0 0', fontFamily: 'Lora, serif',
          fontSize: 12.5, color: 'var(--color-text)',
          overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
        }}>
          <span style={{ fontWeight: 600 }}>{senderName}: </span>
          {previewText(current)}
        </p>
      </div>

      {canUnpin && (
        <button
          onClick={e => { e.stopPropagation(); onUnpin(current.id) }}
          title={t('Lösen')}
          style={{
            width: 30, height: 30, borderRadius: '50%',
            border: 'none', background: 'transparent', cursor: 'pointer',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            color: 'var(--color-text-muted)',
          }}
        >
          <PinOff size={14} />
        </button>
      )}
    </div>
  )
}

// ─── Day Separator ────────────────────────────────────────────
function DaySeparator({ label }) {
  return (
    <div style={{
      display: 'flex',
      alignItems: 'center',
      gap: 10,
      margin: '16px 0 10px',
    }}>
      <div style={{ flex: 1, height: 1, backgroundColor: 'var(--color-warm-3)' }} />
      <span style={{
        fontFamily: 'Lora, serif',
        fontSize: 11,
        color: 'var(--color-text-light)',
        fontStyle: 'italic',
        flexShrink: 0,
      }}>
        {label}
      </span>
      <div style={{ flex: 1, height: 1, backgroundColor: 'var(--color-warm-3)' }} />
    </div>
  )
}

// ─── Prayer Attachment Sheet ──────────────────────────────────
export function PrayerAttachSheet({ onClose, onSelect }) {
  const { t } = useT()
  const { user } = useAuth()
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    async function load() {
      const { data } = await supabase
        .from('personal_prayer_requests')
        .select('id, title, description')
        .eq('owner_id', user.id)
        .order('created_at', { ascending: false })
        .limit(50)
      setItems(data || [])
      setLoading(false)
    }
    load()
  }, [user?.id])

  return (
    <>
      <div
        onClick={onClose}
        style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(58,46,36,0.35)', zIndex: 80 }}
      />
      <div style={{
        position: 'fixed',
        bottom: 0,
        left: '50%',
        transform: 'translateX(-50%)',
        width: '100%',
        maxWidth: 480,
        backgroundColor: 'var(--color-white)',
        borderRadius: '20px 20px 0 0',
        zIndex: 90,
        padding: '16px 20px 48px',
        animation: 'sheetSlideUp 0.3s ease-out',
        maxHeight: '65vh',
        display: 'flex',
        flexDirection: 'column',
      }}>
        <div style={{ width: 36, height: 4, borderRadius: 2, backgroundColor: 'var(--color-warm-3)', margin: '0 auto 16px' }} />
        <h3 style={{ fontFamily: 'Lora, serif', fontSize: 18, fontWeight: 600, color: 'var(--color-text)', marginBottom: 12 }}>{t('Gebetsanliegen teilen')}</h3>
        <div style={{ overflowY: 'auto', flex: 1 }}>
          {loading && (
            <p style={{ fontFamily: 'Lora, serif', fontSize: 13, color: 'var(--color-text-light)', fontStyle: 'italic' }}>{t('Lädt…')}</p>
          )}
          {!loading && items.length === 0 && (
            <p style={{ fontFamily: 'Lora, serif', fontSize: 13, color: 'var(--color-text-light)', fontStyle: 'italic', textAlign: 'center', padding: '20px 0' }}>{t('Keine Gebetsanliegen vorhanden.')}</p>
          )}
          {items.map(item => (
            <button
              key={item.id}
              onClick={() => onSelect(item)}
              style={{
                display: 'block',
                width: '100%',
                textAlign: 'left',
                padding: '12px 0',
                border: 'none',
                background: 'none',
                cursor: 'pointer',
                borderBottom: '1px solid var(--color-warm-3)',
              }}
            >
              <p style={{ fontFamily: 'Lora, serif', fontSize: 14, fontWeight: 600, color: 'var(--color-text)', margin: '0 0 3px 0', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                🙏 {item.title}
              </p>
              {item.description && (
                <p style={{ fontFamily: 'Lora, serif', fontSize: 12, color: 'var(--color-text-muted)', margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontStyle: 'italic' }}>
                  {item.description}
                </p>
              )}
            </button>
          ))}
        </div>
      </div>
    </>
  )
}

// ─── Bible Verse Modal ────────────────────────────────────────
// Wie überall (Bekenntnis, Posts, Gebete): Stelle über den Bibel-Picker wählen
// (Buch → Kapitel → Verse antippen) statt Referenz und Text von Hand einzutippen.
const VersePickerSheet = lazy(() => import('../components/bible/VersePickerSheet'))

export function BibleVerseModal({ onClose, onSend }) {
  return (
    // Eigener Stacking-Kontext über Eingabeleiste/Nav (VersePickerSheet ist z-40).
    <div style={{ position: 'fixed', inset: 0, zIndex: 90 }}>
      <Suspense fallback={null}>
        <VersePickerSheet
          onClose={onClose}
          onSelect={(att) => { onSend(att); onClose() }}
        />
      </Suspense>
    </div>
  )
}

// ─── Forward Sheet (pick a conversation) ──────────────────────
function ForwardSheet({ onClose, onSubmit, currentConversationId }) {
  const { t } = useT()
  const { directChats, communityChats, activityChats } = useConversations()
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState([])

  const all = [
    ...directChats.map(c => ({ ...c, _kind: 'direct' })),
    ...communityChats.map(c => ({ ...c, _kind: 'community' })),
    ...activityChats.map(c => ({ ...c, _kind: 'activity' })),
  ].filter(c => c.id !== currentConversationId)

  const filtered = all.filter(conv => {
    const name = conv.type === 'direct'
      ? (conv.otherUser?.full_name || conv.otherUser?.username || '')
      : conv.type === 'community'
        ? (conv.community?.name || '')
        : (conv.activity?.title || '')
    return name.toLowerCase().includes(query.toLowerCase())
  })

  function toggle(id) {
    setSelected(s => s.includes(id) ? s.filter(x => x !== id) : [...s, id])
  }

  return (
    <>
      <div onClick={onClose} style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.4)', zIndex: 100 }} />
      <div style={{
        position: 'fixed', bottom: 0, left: '50%', transform: 'translateX(-50%)',
        width: '100%', maxWidth: 480,
        backgroundColor: 'var(--color-white)', borderRadius: '20px 20px 0 0',
        zIndex: 110, padding: '16px 16px 0',
        maxHeight: '80vh', display: 'flex', flexDirection: 'column',
      }}>
        <div style={{ width: 36, height: 4, borderRadius: 2, backgroundColor: 'var(--color-warm-3)', margin: '0 auto 14px' }} />
        <h3 style={{ fontFamily: 'Lora, serif', fontSize: 17, fontWeight: 700, color: 'var(--color-text)', margin: '0 0 12px' }}>{t('Weiterleiten an…')}</h3>
        <input
          value={query}
          onChange={e => setQuery(e.target.value)}
          placeholder={t('Suchen…')}
          style={{
            width: '100%', padding: '10px 12px', borderRadius: 10,
            border: '1.5px solid var(--color-warm-3)', backgroundColor: 'var(--color-bg)',
            fontFamily: 'Lora, serif', fontSize: 14, marginBottom: 10, boxSizing: 'border-box',
          }}
        />
        <div style={{ flex: 1, overflowY: 'auto' }}>
          {filtered.length === 0 && (
            <p style={{ textAlign: 'center', fontFamily: 'Lora, serif', fontSize: 13, color: 'var(--color-text-muted)', padding: '20px 0', fontStyle: 'italic' }}>{t('Keine Chats gefunden.')}</p>
          )}
          {filtered.map(conv => {
            const name = conv.type === 'direct'
              ? (conv.otherUser?.full_name || conv.otherUser?.username || tr('Unbekannt'))
              : conv.type === 'community'
                ? (conv.community?.name || tr('Community'))
                : (conv.activity?.title || tr('Aktivität'))
            const checked = selected.includes(conv.id)
            return (
              <button
                key={conv.id}
                onClick={() => toggle(conv.id)}
                style={{
                  display: 'flex', alignItems: 'center', gap: 12, width: '100%',
                  padding: '10px 4px', textAlign: 'left',
                  border: 'none', background: 'none', cursor: 'pointer',
                  borderBottom: '1px solid var(--color-warm-3)',
                }}
              >
                <Avatar name={name} size={36} isChristian={conv.type === 'direct' ? conv.otherUser?.is_christian : false} />
                <span style={{ flex: 1, fontFamily: 'Lora, serif', fontSize: 14, fontWeight: 600, color: 'var(--color-text)' }}>
                  {name}
                </span>
                <div style={{
                  width: 20, height: 20, borderRadius: '50%',
                  border: `2px solid ${checked ? 'var(--color-accent)' : 'var(--color-warm-3)'}`,
                  backgroundColor: checked ? 'var(--color-accent)' : 'transparent',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
                }}>
                  {checked && <span style={{ color: 'white', fontSize: 12, fontWeight: 800 }}>✓</span>}
                </div>
              </button>
            )
          })}
        </div>
        <div style={{
          display: 'flex', gap: 10, padding: '12px 0',
          borderTop: '1px solid var(--color-warm-3)',
          paddingBottom: 'calc(12px + env(safe-area-inset-bottom, 0px))',
        }}>
          <button
            onClick={onClose}
            style={{
              flex: 1, padding: '10px 0', borderRadius: 10,
              border: '1.5px solid var(--color-warm-3)', background: 'none',
              fontFamily: 'Lora, serif', fontSize: 14, color: 'var(--color-text-muted)', cursor: 'pointer',
            }}
          >{t('Abbrechen')}</button>
          <button
            onClick={() => { onSubmit(selected); onClose() }}
            disabled={selected.length === 0}
            style={{
              flex: 2, padding: '10px 0', borderRadius: 10, border: 'none',
              backgroundColor: selected.length > 0 ? 'var(--color-warm-1)' : 'var(--color-warm-3)',
              color: selected.length > 0 ? 'var(--color-bg)' : 'var(--color-text-secondary)', fontFamily: 'Lora, serif', fontSize: 14, fontWeight: 600,
              cursor: selected.length > 0 ? 'pointer' : 'not-allowed',
            }}
          >{t('Senden')}{selected.length > 0 ? ` (${selected.length})` : ''}
          </button>
        </div>
      </div>
    </>
  )
}

// ─── Reply preview above input ────────────────────────────────
function VerseComposerPreview({ att, onRemove }) {
  const { t } = useT()
  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: 10,
      padding: '8px 12px',
      borderBottom: '1px solid var(--color-warm-3)',
      backgroundColor: 'var(--color-bg-secondary)',
    }}>
      <div style={{ flex: 1, minWidth: 0, borderLeft: '2px solid var(--color-accent)', paddingLeft: 8 }}>
        <p style={{ margin: 0, fontFamily: 'Lora, serif', fontSize: 12, fontWeight: 700, color: 'var(--color-accent-dark)' }}>📖 {att.referenceLabel}</p>
        {att.verseText && (
          <p style={{
            margin: '1px 0 0', fontFamily: 'Lora, serif', fontSize: 12, fontStyle: 'italic', color: 'var(--color-text-muted)',
            display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden',
          }}>{att.verseText}</p>
        )}
      </div>
      <button onClick={onRemove} aria-label={t('Vers entfernen')} style={{
        width: 26, height: 26, borderRadius: '50%', border: 'none',
        background: 'var(--color-warm-3)', cursor: 'pointer',
        display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
      }}>
        <X size={13} />
      </button>
    </div>
  )
}

function ReplyComposerPreview({ msg, onCancel }) {
  const { t } = useT()
  if (!msg) return null
  const senderName = msg.profiles?.full_name || msg.profiles?.username || tr('Geschwister')
  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: 10,
      padding: '8px 12px',
      borderBottom: '1px solid var(--color-warm-3)',
      backgroundColor: 'var(--color-bg-secondary)',
    }}>
      <CornerUpLeft size={16} color="var(--color-accent)" />
      <div style={{ flex: 1, minWidth: 0, borderLeft: '2px solid var(--color-accent)', paddingLeft: 8 }}>
        <p style={{ margin: 0, fontFamily: 'Lora, serif', fontSize: 11, fontWeight: 700, color: 'var(--color-accent)' }}>{t('Antwort an {senderName}', { senderName })}
        </p>
        <p style={{ margin: '1px 0 0', fontFamily: 'Lora, serif', fontSize: 12, color: 'var(--color-text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {previewText(msg)}
        </p>
      </div>
      <button onClick={onCancel} style={{
        width: 26, height: 26, borderRadius: '50%', border: 'none',
        background: 'var(--color-warm-3)', cursor: 'pointer',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}>
        <X size={13} />
      </button>
    </div>
  )
}

// ─── Emoji Picker ─────────────────────────────────────────────
const EMOJI_CATEGORIES = [
  { get label() { return tr('Häufig') }, emojis: ['😊','😂','❤️','🙏','👍','😍','🥰','😘','😭','😅','🤣','😁','😎','🥹','😢','😔','😬','🤔','🙈','😇'] },
  { get label() { return tr('Gesichter') }, emojis: ['😀','😃','😄','😁','😆','😅','🤣','😂','🙂','🙃','😉','😊','😇','🥰','😍','🤩','😘','😗','😚','😙','🥲','😋','😛','😜','🤪','😝','🤑','🤗','🤭','🫡','🤫','🤔','🤐','🤨','😐','😑','😶','😏','😒','🙄','😬','🤥','😌','😔','😪','🤤','😴','😷','🤒','🤕','🤢','🤮','🥵','🥶','🥴','😵','😲','😳','🥺','😦','😧','😨','😰','😥','😢','😭','😱','😖','😣','😞','😓','😩','😫','🥱','😤','😡','😠','🤬','😈','💀','☠️'] },
  { get label() { return tr('Herzen') }, emojis: ['❤️','🧡','💛','💚','💙','💜','🖤','🤍','🤎','💕','💞','💓','💗','💖','💘','💝','💟','❣️','💔','❤️‍🔥','❤️‍🩹'] },
  { get label() { return tr('Hände') }, emojis: ['👋','🤚','🖐️','✋','🖖','🫱','🫲','🫳','🫴','👌','🤌','🤏','✌️','🤞','🫰','🤟','🤘','🤙','👈','👉','👆','🖕','👇','☝️','🫵','👍','👎','✊','👊','🤛','🤜','👏','🙌','🫶','👐','🤲','🙏','✍️','💅','🤳','💪','🦾','🦿'] },
  { get label() { return tr('Natur') }, emojis: ['🌸','🌺','🌻','🌹','🌷','🌼','🪷','💐','🍀','🌿','🌱','🌲','🌳','🍃','🍂','🍁','🌾','🌵','🎋','🎍','☘️','🌴','🪴','🌊','🔥','⭐','✨','🌙','☀️','❄️','🌈','⛅','🌤️','🌦️','🌧️','⛈️','🌩️'] },
  { get label() { return tr('Essen') }, emojis: ['🍕','🍔','🌮','🌯','🥗','🍜','🍣','🍱','🍦','🎂','🍰','🧁','🍩','🍪','🍫','🍬','🍭','🥂','🍷','☕','🧃','🥤','🧋','🍵','🍺','🍻','🥃'] },
  { get label() { return tr('Aktivitäten') }, emojis: ['⚽','🏀','🏈','⚾','🥎','🎾','🏐','🏉','🎱','🏓','🏸','🥊','⛷️','🏊','🚴','🎮','🎲','🎯','🎤','🎵','🎶','🎸','🥁','🎹','🎺','🎻'] },
  { get label() { return tr('Orte') }, emojis: ['🏠','🏡','🏢','🏣','🏤','🏥','🏦','🏧','🏨','⛪','🕌','🕍','🛕','⛩️','🗺️','🌍','🌎','🌏','🏔️','⛰️','🌋','🗻','🏕️','🏖️','🏜️','🏝️','🌅','🌄','🌠','🎇','🎆'] },
  { get label() { return tr('Symbole') }, emojis: ['✅','❌','❓','❗','💯','🔥','⚡','💥','✨','🎉','🎊','🎁','🎀','🏆','🥇','🥈','🥉','🎖️','🎗️','🎟️','🎫','🔔','🔕','🔇','🔈','🔉','🔊','📢','📣','💬','💭','💤','♟️','🔑','🗝️','🔒','🔓','❤️‍🔥','🙏','👑','🌟'] },
]

function EmojiPicker({ onSelect }) {
  const [activeTab, setActiveTab] = useState(0)

  return (
    <div style={{
      borderTop: '1px solid var(--color-border)',
      backgroundColor: 'var(--color-bg)',
    }}>
      {/* Category tabs */}
      <div style={{ display: 'flex', overflowX: 'auto', padding: '8px 12px 0', gap: 4, borderBottom: '1px solid var(--color-border)' }} className="hide-scrollbar">
        {EMOJI_CATEGORIES.map((cat, i) => (
          <button
            key={cat.label}
            onClick={() => setActiveTab(i)}
            style={{
              padding: '5px 10px', borderRadius: 8, border: 'none', cursor: 'pointer',
              background: activeTab === i ? 'var(--color-accent)' : 'transparent',
              color: activeTab === i ? 'white' : 'var(--color-text-secondary)',
              fontSize: 11, fontWeight: activeTab === i ? 700 : 500, whiteSpace: 'nowrap',
              flexShrink: 0,
            }}
          >
            {cat.label}
          </button>
        ))}
      </div>
      {/* Emoji grid */}
      <div style={{
        display: 'grid', gridTemplateColumns: 'repeat(8, 1fr)',
        gap: 2, padding: '10px 12px', maxHeight: 200, overflowY: 'auto',
      }}>
        {EMOJI_CATEGORIES[activeTab].emojis.map(emoji => (
          <button
            key={emoji}
            onClick={() => onSelect(emoji)}
            style={{
              fontSize: 22, padding: '6px 4px', border: 'none', background: 'transparent',
              cursor: 'pointer', borderRadius: 8, lineHeight: 1,
              transition: 'background 0.1s',
            }}
            onMouseEnter={e => e.target.style.background = 'var(--color-bg-secondary)'}
            onMouseLeave={e => e.target.style.background = 'transparent'}
          >
            {emoji}
          </button>
        ))}
      </div>
    </div>
  )
}

// ─── Input Bar ────────────────────────────────────────────────
export function InputBar({ onSend, onOpenPrayer, onOpenVerse, onOpenPhotoPicker, onSendVoice, replyTo, onCancelReply, initialText = '', verseDraft = null, onRemoveVerse, inFlow = false }) {
  const { t } = useT()
  const [text, setText] = useState(initialText)
  const [showAttach, setShowAttach] = useState(false)
  const [showEmoji, setShowEmoji] = useState(false)
  const textareaRef = useRef(null)
  const cursorPosRef = useRef(null)

  function autoResize() {
    const el = textareaRef.current
    if (!el) return
    el.style.height = 'auto'
    const maxH = 5 * 22 + 16
    el.style.height = Math.min(el.scrollHeight, maxH) + 'px'
  }

  function handleKeyDown(e) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSend()
    }
  }

  function handleSend() {
    if (!text.trim() && !verseDraft) return
    onSend(text)
    setText('')
    if (textareaRef.current) textareaRef.current.style.height = 'auto'
  }

  function insertEmoji(emoji) {
    const el = textareaRef.current
    const pos = cursorPosRef.current ?? text.length
    const newText = text.slice(0, pos) + emoji + text.slice(pos)
    setText(newText)
    cursorPosRef.current = pos + emoji.length
    // Restore cursor after React re-render
    setTimeout(() => {
      if (el) {
        el.focus()
        el.setSelectionRange(pos + emoji.length, pos + emoji.length)
      }
      autoResize()
    }, 0)
  }

  const hasContent = !!text.trim() || !!verseDraft

  // ── Sprachnachricht: gedrückt halten, nach oben wischen = sperren, nach links = abbrechen ──
  const voice = useVoiceRecorder()
  const [locked, setLocked] = useState(false)
  const [drag, setDrag] = useState({ dx: 0, dy: 0 })
  const [hint, setHint] = useState(false)
  const gestureRef = useRef({ active: false, started: false, x: 0, y: 0, timer: null, locked: false })

  function sendVoice(r) {
    if (r && r.duration >= 1) onSendVoice?.(r.blob, Math.max(1, Math.round(r.duration)))
  }
  function micDown(e) {
    if (hasContent) return
    e.preventDefault()
    e.currentTarget.setPointerCapture?.(e.pointerId)
    const g = gestureRef.current
    g.active = true; g.started = false; g.locked = false; g.x = e.clientX; g.y = e.clientY
    setDrag({ dx: 0, dy: 0 })
    g.timer = setTimeout(async () => {
      const ok = await voice.start()
      if (!ok) { g.active = false; return }
      g.started = true
      if (!g.active) { sendVoice(await voice.finish()) } // schon losgelassen
    }, 220)
  }
  function micMove(e) {
    const g = gestureRef.current
    if (!g.active || !g.started || g.locked) return
    const dx = g.x - e.clientX, dy = g.y - e.clientY
    setDrag({ dx: Math.max(0, dx), dy: Math.max(0, dy) })
    if (dy > 70) { g.locked = true; setLocked(true); setDrag({ dx: 0, dy: 0 }) }
    else if (dx > 110) { g.active = false; setDrag({ dx: 0, dy: 0 }); voice.cancel() }
  }
  async function micUp() {
    const g = gestureRef.current
    clearTimeout(g.timer)
    if (!g.active) return
    g.active = false
    setDrag({ dx: 0, dy: 0 })
    if (!g.started) { setHint(true); setTimeout(() => setHint(false), 1800); return } // kurzer Tipp
    if (g.locked) return // Aufnahme läuft weiter
    sendVoice(await voice.finish())
  }
  function cancelVoice() { voice.cancel(); setLocked(false) }
  async function sendLocked() {
    if (voice.state === 'review') { const r = voice.takeResult(); sendVoice(r && { blob: r.blob, duration: r.duration }) }
    else sendVoice(await voice.finish())
    setLocked(false)
  }
  const recording = voice.state !== 'idle'

  function handleTextareaClick(e) {
    cursorPosRef.current = e.target.selectionStart
  }

  function handleTextareaKeyUp(e) {
    cursorPosRef.current = e.target.selectionStart
  }

  return (
    <div
      className={inFlow ? undefined : 'chat-input-bar'}
      style={{ backgroundColor: 'var(--color-bg)', borderTop: '1px solid var(--color-warm-3)', ...(inFlow ? { flexShrink: 0, width: '100%' } : {}) }}
    >
      {/* Reply preview */}
      {replyTo && <ReplyComposerPreview msg={replyTo} onCancel={onCancelReply} />}

      {/* Angehängter Bibelvers: über dem Nachrichtenfeld; Text optional dazu */}
      {verseDraft && <VerseComposerPreview att={verseDraft} onRemove={onRemoveVerse} />}

      {/* Attachment menu */}
      {showAttach && (
        <div style={{ padding: '12px 14px 4px', display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
          {[
            [HandHeart, t('Gebet'), onOpenPrayer, '#8E6CEF'],
            [BookOpen, t('Bibelvers'), onOpenVerse, '#2E9E6B'],
            [Paperclip, t('Datei'), onOpenPhotoPicker, '#3E8EDE'],
          ].map(([Icon, label, fn, color]) => (
            <button key={label} onClick={() => { setShowAttach(false); fn?.() }}
              style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, padding: '4px 0', border: 'none', background: 'transparent', cursor: 'pointer' }}>
              <span style={{ width: 48, height: 48, borderRadius: 16, backgroundColor: color, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Icon size={22} color="#fff" />
              </span>
              <span style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--color-text)' }}>{label}</span>
            </button>
          ))}
        </div>
      )}

      {/* Emoji picker */}
      {showEmoji && <EmojiPicker onSelect={insertEmoji} />}

      <div style={{ position: 'relative', display: 'flex', alignItems: 'flex-end', gap: 6, padding: '10px 12px' }}>
        {/* Plus button */}
        <button
          onClick={() => { setShowAttach(v => !v); setShowEmoji(false) }}
          aria-label={t('Anhang')}
          style={{
            width: 40, height: 40, borderRadius: '50%', border: 'none', background: 'transparent',
            color: 'var(--color-text)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
            transform: showAttach ? 'rotate(45deg)' : 'none', transition: 'transform .2s ease',
          }}
        >
          <Plus size={26} strokeWidth={1.8} />
        </button>

        {/* Eingabefeld (Pille) mit Emoji-Knopf */}
        <div style={{
          flex: 1, display: 'flex', alignItems: 'flex-end', minHeight: 40,
          borderRadius: 22, backgroundColor: 'var(--color-warm-4)',
          border: '1px solid var(--color-warm-3)', paddingRight: 4,
        }}>
          <textarea
            ref={textareaRef}
            value={text}
            onChange={e => { setText(e.target.value); autoResize() }}
            onKeyDown={handleKeyDown}
            onClick={handleTextareaClick}
            onKeyUp={handleTextareaKeyUp}
            placeholder={verseDraft ? t('Text zum Vers (optional)…') : t('Nachricht schreiben...')}
            rows={1}
            style={{
              flex: 1, minWidth: 0, padding: '9px 6px 9px 16px', border: 'none', background: 'transparent',
              fontFamily: 'Lora, serif', fontSize: 15, color: 'var(--color-text)',
              resize: 'none', outline: 'none', lineHeight: '22px', overflowY: 'hidden',
            }}
          />
          <button
            onClick={() => { setShowEmoji(v => !v); setShowAttach(false) }}
            aria-label="Emoji"
            style={{
              width: 36, height: 36, margin: '2px 0', borderRadius: '50%', border: 'none', background: 'transparent',
              color: showEmoji ? 'var(--color-accent)' : 'var(--color-text-secondary)',
              cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
            }}
          >
            <Smile size={22} strokeWidth={1.8} />
          </button>
        </div>

        {/* Kamera (nur ohne Text) */}
        {!hasContent && (
          <button
            onClick={onOpenPhotoPicker}
            aria-label={t('Foto')}
            style={{ width: 40, height: 40, borderRadius: '50%', border: 'none', background: 'transparent', color: 'var(--color-text)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}
          >
            <Camera size={24} strokeWidth={1.8} />
          </button>
        )}

        {/* Senden / Mikrofon (gedrückt halten) */}
        <button
          onClick={hasContent ? handleSend : undefined}
          onPointerDown={hasContent ? undefined : micDown}
          onPointerMove={hasContent ? undefined : micMove}
          onPointerUp={hasContent ? undefined : micUp}
          onPointerCancel={hasContent ? undefined : micUp}
          onContextMenu={e => e.preventDefault()}
          aria-label={hasContent ? t('Senden') : t('Sprachnachricht (gedrückt halten)')}
          style={{
            width: 42, height: 42, borderRadius: '50%', border: 'none', flexShrink: 0, touchAction: 'none',
            backgroundColor: 'var(--color-accent)', color: '#fff', cursor: 'pointer', userSelect: 'none', WebkitUserSelect: 'none', WebkitTouchCallout: 'none',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            boxShadow: '0 2px 8px rgba(0,0,0,0.25)',
            transform: recording && !locked ? `translate(${-drag.dx * 0.5}px, ${-Math.min(drag.dy, 70)}px) scale(1.5)` : 'none',
            transition: recording && !locked ? 'none' : 'transform .15s ease',
            zIndex: 2, position: 'relative',
            ...((locked || voice.state === 'review') ? { opacity: 0, pointerEvents: 'none' } : {}),
          }}
        >
          {hasContent ? <SendHorizontal size={20} /> : <Mic size={21} />}
        </button>

        {hint && (
          <div style={{ position: 'absolute', right: 12, bottom: 'calc(100% + 6px)', padding: '6px 10px', borderRadius: 10, backgroundColor: 'var(--color-text)', color: 'var(--color-bg)', fontSize: 12 }}>
            {t('Gedrückt halten zum Aufnehmen')}
          </div>
        )}

        {/* Aufnahme-Leiste ersetzt Eingabefeld, solange aufgenommen wird */}
        {recording && (
          <div style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: 'var(--color-bg)', display: 'flex', alignItems: 'center', gap: 10, padding: '0 12px', zIndex: 1 }}>
            {(locked || voice.state === 'review') && (
              <button onClick={cancelVoice} aria-label={t('Verwerfen')} style={{ width: 40, height: 40, borderRadius: '50%', border: 'none', background: 'transparent', color: '#E5484D', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><TrashIcon size={22} /></button>
            )}
            {voice.state === 'review' && voice.result ? (
              <div style={{ flex: 1, minWidth: 0 }}>
                <MediaPlayer src={voice.result.url} kind="audio" duration={Math.round(voice.result.duration)} maxWidth={400} />
              </div>
            ) : (
              <div style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                <span style={{ width: 10, height: 10, borderRadius: '50%', backgroundColor: '#E5484D', animation: 'pulse 1s ease-in-out infinite', flexShrink: 0 }} />
                <span style={{ fontSize: 15, fontWeight: 600, fontVariantNumeric: 'tabular-nums', color: 'var(--color-text)' }}>{fmtDuration(voice.secs)}</span>
                {!locked && (
                  <span style={{ flex: 1, textAlign: 'center', fontSize: 12.5, color: 'var(--color-text-muted)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4, opacity: Math.max(0.3, 1 - drag.dx / 80) }}>
                    <ChevronLeft size={14} />{t('Zum Abbrechen wischen')}
                  </span>
                )}
              </div>
            )}
            {locked && voice.state === 'recording' && (
              <button onClick={() => voice.finishToReview()} aria-label={t('Pause')} style={{ width: 40, height: 40, borderRadius: '50%', border: '1.5px solid var(--color-warm-3)', background: 'transparent', color: '#E5484D', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Pause size={20} fill="#E5484D" /></button>
            )}
            {(locked || voice.state === 'review') && (
              <button onClick={sendLocked} aria-label={t('Senden')} style={{ width: 42, height: 42, borderRadius: '50%', border: 'none', backgroundColor: 'var(--color-accent)', color: '#fff', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><SendHorizontal size={20} /></button>
            )}
            {!locked && voice.state === 'recording' && (
              <div style={{ width: 42, flexShrink: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', color: 'var(--color-text-muted)', opacity: drag.dy > 0 ? 1 : 0.7 }}><Lock size={14} /></div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

// ─── Message Skeleton ─────────────────────────────────────────
function MessageSkeleton() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: '20px 0' }}>
      {[false, true, false, true, false].map((isRight, i) => (
        <div key={i} style={{ display: 'flex', justifyContent: isRight ? 'flex-end' : 'flex-start' }}>
          <div style={{
            height: 40,
            width: `${45 + Math.random() * 30}%`,
            borderRadius: 18,
            backgroundColor: 'var(--color-warm-4)',
            animation: 'pulse 1.5s ease-in-out infinite',
          }} />
        </div>
      ))}
    </div>
  )
}

// ─── ConversationView (Main) ──────────────────────────────────
// `embedded`: Chat als Tab innerhalb der Community-Seite (ohne eigenen Kopf,
// Eingabeleiste im Fluss statt fixiert). `renderCustomMessage(msg)` darf für
// Sondertypen (z. B. Beitrittsanfragen) eigene Karten liefern.
export default function ConversationView({ embedded = false, conversationId: propConversationId, renderCustomMessage } = {}) {
  const { t } = useT()
  const params = useParams()
  const conversationId = propConversationId || params.conversationId
  const navigate = useNavigate()
  const location = useLocation()
  const { user } = useAuth()
  // Private Antwort auf einen Gebets-Kommentar: Text kommt einmalig über
  // location.state herein, danach den History-State bereinigen, damit ein
  // späteres Zurücknavigieren das Feld nicht erneut befüllt.
  const quoteTextRef = useRef(location.state?.quoteText || '')
  useEffect(() => {
    if (location.state?.quoteText) {
      navigate(location.pathname, { replace: true, state: {} })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const { showToast } = useToast()
  const {
    messages, loading, hasMore, loadMore,
    sendMessage, sendPrayerRequest, sendBibleVerse, deleteMessage,
    sendPhoto, sendMedia, sendFile, photoUrl, markPhotoViewed,
    toggleReaction, pinMessage, unpinMessage, forwardMessage,
  } = useChat(conversationId)

  const [convInfo, setConvInfo] = useState(null) // { type, name, otherUserId }
  const [showActivityInfo, setShowActivityInfo] = useState(false)
  const [infoLoading, setInfoLoading] = useState(true)
  const [showPrayer, setShowPrayer] = useState(false)
  const [showVerse, setShowVerse] = useState(false)
  const [verseDraft, setVerseDraft] = useState(null)
  const [viewerPhoto, setViewerPhoto] = useState(null) // { msg, url }
  const [photoDraft, setPhotoDraft] = useState(null) // { file, url }
  const [photoViewOnce, setPhotoViewOnce] = useState(true) // standardmäßig: einmal ansehen
  const [photoSending, setPhotoSending] = useState(false)
  const photoInputRef = useRef(null)

  async function handleSendVoice(blob, duration) {
    const res = await sendMedia(blob, 'audio', duration)
    if (res?.error) showToast(t('Nachricht konnte nicht gesendet werden'), 'error')
  }

  // Video aus „Datei“: max. 1 Min., wird bei Bedarf auf 720p komprimiert
  async function sendVideoFile(file) {
    showToast(t('Video wird vorbereitet …'))
    const d = await probeDuration(file, 'video')
    if (d && d > MAX_VIDEO_SEC + 0.5) { showToast(t('Das Video ist länger als 1 Minute.'), 'error'); return }
    const out = await compressVideoFile(file, d || MAX_VIDEO_SEC)
    if (!out) { showToast(t('Das Video ist zu groß. Bitte ein kürzeres wählen.'), 'error'); return }
    const res = await sendMedia(out, 'video', Math.max(1, Math.round(Math.min(d || 1, MAX_VIDEO_SEC))))
    if (res?.error) showToast(t('Nachricht konnte nicht gesendet werden'), 'error')
  }

  async function sendDocument(file) {
    if (file.size > 20 * 1024 * 1024) { showToast(t('Die Datei ist größer als 20 MB.'), 'error'); return }
    showToast(t('Dokument wird gesendet …'))
    const res = await sendFile(file)
    if (res?.error) showToast(t('Nachricht konnte nicht gesendet werden'), 'error')
  }

  function handlePhotoPick(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (file.type?.startsWith('video/')) { sendVideoFile(file); return }
    if (!file.type?.startsWith('image/')) { sendDocument(file); return }
    setPhotoViewOnce(true)
    setPhotoDraft({ file, url: URL.createObjectURL(file) })
  }

  async function confirmSendPhoto() {
    if (!photoDraft || photoSending) return
    setPhotoSending(true)
    // In Gruppen/Community-Chats immer normales Foto (kein „einmal ansehen“)
    const res = await sendPhoto(photoDraft.file, { viewOnce: photoViewOnce && !isCommunity })
    if (res?.error) showToast(t('Foto konnte nicht gesendet werden'), 'error')
    URL.revokeObjectURL(photoDraft.url)
    setPhotoDraft(null)
    setPhotoSending(false)
  }

  // Long-press / right-click menu state
  const [menuMsg, setMenuMsg] = useState(null)
  const [reportMsg, setReportMsg] = useState(null)
  const [senderMsg, setSenderMsg] = useState(null)
  const [menuRect, setMenuRect] = useState(null)
  const [replyTo, setReplyTo] = useState(null)
  const [forwardMsg, setForwardMsg] = useState(null)
  const [highlightedId, setHighlightedId] = useState(null)

  const messagesEndRef = useRef(null)
  const messagesContainerRef = useRef(null)
  const messageRefs = useRef(new Map())
  const prevScrollHeightRef = useRef(0)
  const isAtBottomRef = useRef(true)

  const registerRef = useCallback((id, el) => {
    if (!id) return
    if (el) messageRefs.current.set(id, el)
    else messageRefs.current.delete(id)
  }, [])

  // Load conversation info
  useEffect(() => {
    if (!conversationId || !user) return
    if (embedded) {
      setConvInfo({ type: 'community', name: '' })
      setInfoLoading(false)
      return
    }
    async function loadInfo() {
      setInfoLoading(true)
      const { data: conv } = await supabase
        .from('conversations')
        .select('id, type, community_id, activity_id, activity:world_map_activities!activity_id(id, title, activity_emoji, activity_type)')
        .eq('id', conversationId)
        .maybeSingle()

      if (!conv) { setInfoLoading(false); return }

      if (conv.type === 'moderation') {
        setConvInfo({ type: 'moderation', name: tr('Moderation (Admins)') })
      } else if (conv.type === 'community') {
        const { data: community } = await supabase
          .from('communities')
          .select('id, name')
          .eq('id', conv.community_id)
          .maybeSingle()
        setConvInfo({ type: 'community', name: community?.name || tr('Community'), communityId: conv.community_id })
      } else if (conv.type === 'activity') {
        setConvInfo({
          type: 'activity',
          name: conv.activity?.title || tr('Aktivität'),
          activityEmoji: conv.activity?.activity_emoji || '📍',
          activityId: conv.activity_id,
          activityType: conv.activity?.activity_type || '',
        })
      } else {
        const { data: members } = await supabase
          .from('conversation_members')
          .select('user_id')
          .eq('conversation_id', conversationId)
          .neq('user_id', user.id)
        const otherUserId = members?.[0]?.user_id
        if (otherUserId) {
          const { data: profile } = await supabase
            .from('profiles')
            .select('id, username, full_name, is_christian, gender, avatar_url')
            .eq('id', otherUserId)
            .maybeSingle()
          setConvInfo({
            type: 'direct',
            name: profile?.full_name || profile?.username || tr('Unbekannt'),
            otherUserId,
            otherUser: profile,
          })
        }
      }
      setInfoLoading(false)
    }
    loadInfo()
  }, [conversationId, user?.id])

  // Fallback: Falls die Mitglieder-Abfrage den anderen User nicht liefert
  // (z. B. RLS), den Gesprächspartner aus den geladenen Nachrichten ableiten.
  useEffect(() => {
    if (infoLoading) return
    if (convInfo && (convInfo.type !== 'direct' || convInfo.otherUserId)) return
    const m = messages.find(x => x.sender_id && x.sender_id !== user?.id && x.profiles)
    if (!m) return
    const p = m.profiles
    setConvInfo({
      type: 'direct',
      name: p.full_name || p.username || tr('Unbekannt'),
      otherUserId: m.sender_id,
      otherUser: p,
    })
  }, [infoLoading, convInfo, messages, user?.id])

  // Auto-scroll to bottom on initial load and new messages
  useEffect(() => {
    if (loading) return
    if (isAtBottomRef.current) {
      scrollContainerToBottom(messagesContainerRef.current, 'smooth')
    }
  }, [messages.length, loading])

  // Scroll to bottom on mount
  useEffect(() => {
    if (!loading && messages.length > 0) {
      scrollContainerToBottom(messagesContainerRef.current, 'auto')
    }
  }, [loading])

  function handleScroll() {
    const container = messagesContainerRef.current
    if (!container) return
    const { scrollTop, scrollHeight, clientHeight } = container
    isAtBottomRef.current = scrollHeight - scrollTop - clientHeight < 60

    if (scrollTop < 80 && hasMore) {
      prevScrollHeightRef.current = scrollHeight
      loadMore().then(() => {
        const newScrollHeight = container.scrollHeight
        container.scrollTop = newScrollHeight - prevScrollHeightRef.current
      })
    }
  }

  async function handleSend(text) {
    isAtBottomRef.current = true
    const opts = replyTo ? { replyToId: replyTo.id } : {}
    setReplyTo(null)
    if (verseDraft) {
      // Vers (mit optionalem Text) als eine Nachricht senden
      const att = verseDraft
      setVerseDraft(null)
      try { await sendBibleVerse(att, text) } catch { showToast(t('Senden fehlgeschlagen'), 'error') }
    } else {
      await sendMessage(text, opts)
    }
    setTimeout(() => {
      scrollContainerToBottom(messagesContainerRef.current, 'smooth')
    }, 50)
  }

  async function handleSendPrayer(item) {
    setShowPrayer(false)
    isAtBottomRef.current = true
    await sendPrayerRequest(item.id, item.title, item.description, true)
    setTimeout(() => {
      scrollContainerToBottom(messagesContainerRef.current, 'smooth')
    }, 50)
  }

  function openMenu(msg, anchorEl) {
    if (!anchorEl) return
    const rect = anchorEl.getBoundingClientRect()
    setMenuMsg(msg)
    setMenuRect(rect)
  }

  function closeMenu() {
    setMenuMsg(null)
    setMenuRect(null)
  }

  function jumpToMessage(id) {
    const el = messageRefs.current.get(id)
    if (!el) {
      showToast(t('Nachricht nicht geladen'), 'info')
      return
    }
    scrollContainerToElement(messagesContainerRef.current, el)
    setHighlightedId(id)
    setTimeout(() => setHighlightedId(curr => curr === id ? null : curr), 1800)
  }

  async function handleMenuAction(action, payload) {
    if (!menuMsg) return
    const m = menuMsg
    if (action === 'react') {
      await toggleReaction(m.id, payload)
      return
    }
    if (action === 'reply') {
      setReplyTo(m)
      return
    }
    if (action === 'forward') {
      setForwardMsg(m)
      return
    }
    if (action === 'report') {
      setReportMsg(m)
      return
    }
    if (action === 'copy') {
      const txt = m.type === 'bible_verse'
        ? `${m.bible_verse_reference || ''}\n${m.bible_verse_text || ''}`.trim()
        : (m.text || m.bible_verse_text || '')
      try {
        await navigator.clipboard.writeText(txt)
        showToast(t('Kopiert ✓'))
      } catch {
        showToast(t('Konnte nicht kopieren'), 'error')
      }
      return
    }
    if (action === 'pin') {
      await pinMessage(m.id)
      showToast(t('Angeheftet 📌'))
      return
    }
    if (action === 'unpin') {
      await unpinMessage(m.id)
      showToast(t('Gelöst'), 'info')
      return
    }
    if (action === 'delete') {
      deleteMessage(m.id)
      return
    }
  }

  async function handleForwardSubmit(targetConvIds) {
    if (!forwardMsg || !targetConvIds?.length) return
    await forwardMessage(forwardMsg, targetConvIds)
    setForwardMsg(null)
    showToast(t('Weitergeleitet an {length}', { length: targetConvIds.length }))
  }

  const isCommunity = convInfo?.type === 'community' || convInfo?.type === 'activity'
  const pinnedMessages = messages.filter(m => m.is_pinned && !m.is_deleted)
  const messageById = new Map(messages.map(m => [m.id, m]))

  // Build messages with day separators
  const renderedMessages = []
  messages.forEach((msg, i) => {
    const prev = messages[i - 1]
    if (!prev || !sameDay(prev.created_at, msg.created_at)) {
      renderedMessages.push({ type: 'separator', date: msg.created_at, key: `sep-${msg.created_at}` })
    }
    renderedMessages.push({ type: 'message', msg, key: msg.id })
  })

  return (
    <div
      className={embedded ? 'flex flex-col' : 'flex flex-col bg-bg page-col'}
      style={embedded ? { flex: 1, minHeight: 0, width: '100%' } : { height: '100%' }}
    >
      <style>{'\n        @keyframes menuFadeIn { from { opacity: 0; transform: translateY(-4px) scale(0.97); } to { opacity: 1; transform: none; } }\n        @keyframes msgHighlight { 0% { background-color: rgba(196,151,74,0); } 25% { background-color: rgba(196,151,74,0.25); } 100% { background-color: rgba(196,151,74,0); } }\n        .msg-highlight { animation: msgHighlight 1.8s ease-out; border-radius: 14px; }\n      '}</style>

      {/* Header */}
      {!embedded && (
      <div className="bg-gradient-to-br from-[var(--color-header-wash)] to-[var(--color-bg)] px-3 pt-3 pb-3 shrink-0 relative overflow-hidden border-b border-warm-3">
        {/* Deko circles */}
        <div className="absolute -top-6 -right-4 w-24 h-24 rounded-full bg-warm-3 pointer-events-none blur-xl" />

        <div className="flex items-center gap-2 relative z-10">
          <button
            onClick={() => navigate('/chats')}
            className="p-1.5 text-dark hover:bg-black/5 rounded-full transition-colors flex shrink-0"
          >
            <ArrowLeft size={22} />
          </button>

          {infoLoading ? (
            <div className="flex items-center gap-3 flex-1">
              <div className="w-10 h-10 rounded-full bg-warm-3 animate-pulse" />
              <div className="w-24 h-4 rounded bg-warm-3 animate-pulse" />
            </div>
          ) : (
            <div
              className="flex items-center gap-3 flex-1 cursor-pointer transition-opacity hover:opacity-80 p-1 -ml-1 pr-4 rounded-xl"
              onClick={() => {
                if (convInfo?.type === 'direct' && convInfo?.otherUserId) {
                  navigate(`/user/${convInfo.otherUserId}`)
                } else if (convInfo?.type === 'community' && convInfo?.communityId) {
                  navigate(`/community/${convInfo.communityId}`)
                } else if (convInfo?.type === 'activity' && convInfo?.activityId) {
                  setShowActivityInfo(true)
                }
              }}
            >
              {convInfo?.type === 'activity' ? (
                <div style={{ width: 40, height: 40, borderRadius: '50%', backgroundColor: 'var(--color-warm-4)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 22, flexShrink: 0 }}>
                  {convInfo?.activityEmoji || '📍'}
                </div>
              ) : (
                <Avatar
                  name={convInfo?.name}
                  size={40}
                  isChristian={convInfo?.type === 'direct' ? convInfo?.otherUser?.is_christian : false}
                  avatarUrl={convInfo?.type === 'direct' ? convInfo?.otherUser?.avatar_url : undefined}
                />
              )}
              <div className="min-w-0">
                <h2 className="font-serif text-[17px] font-bold text-dark m-0 leading-tight truncate">
                  {convInfo?.name}
                </h2>
                <p className="font-serif text-[12px] text-dark-muted m-0 mt-0.5 opacity-90 truncate">
                  {convInfo?.type === 'community'
                    ? t('Community Chat')
                    : convInfo?.type === 'activity'
                      ? t('Aktivitäts-Chat{v1}', { v1: convInfo?.activityType ? ' · ' + convInfo.activityType : '' })
                      : t('Direktnachricht')}
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
      )}

      {/* Pinned messages bar */}
      <PinnedBar
        pinned={pinnedMessages}
        onJump={jumpToMessage}
        onUnpin={unpinMessage}
        canUnpin={true}
      />

      {/* Messages area */}
      <div
        ref={messagesContainerRef}
        onScroll={handleScroll}
        style={{
          flex: 1,
          minHeight: 0,
          overflowY: 'auto',
          paddingTop: 12,
          paddingLeft: embedded ? 12 : 16,
          paddingRight: embedded ? 12 : 16,
          // Platz für die fixierte Eingabeleiste + Bottom-Nav, damit die
          // letzte Nachricht nicht verdeckt wird (eingebettet: Leiste im Fluss).
          paddingBottom: embedded ? 8 : 'calc(132px + env(safe-area-inset-bottom, 0px))',
        }}
      >
        {hasMore && (
          <div style={{ textAlign: 'center', padding: '8px 0 4px' }}>
            <span style={{ fontFamily: 'Lora, serif', fontSize: 12, color: 'var(--color-text-light)', fontStyle: 'italic' }}>{t('Ältere Nachrichten laden…')}</span>
          </div>
        )}

        {loading && <MessageSkeleton />}

        {!loading && messages.length === 0 && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', minHeight: 200 }}>
            <p style={{
              fontFamily: 'Lora, serif',
              fontSize: 15,
              color: 'var(--color-text-muted)',
              fontStyle: 'italic',
              textAlign: 'center',
            }}>{t('Schreib die erste Nachricht 👋')}</p>
          </div>
        )}

        {!loading && renderedMessages.map(item => {
          if (item.type === 'separator') {
            return <DaySeparator key={item.key} label={formatDaySeparator(item.date)} />
          }
          const { msg } = item
          const isOwn = msg.sender_id === user?.id
          const replied = msg.reply_to_id ? messageById.get(msg.reply_to_id) : null
          const custom = renderCustomMessage?.(msg)
          if (custom) return <div key={item.key}>{custom}</div>
          return (
            <div key={item.key} className={highlightedId === msg.id ? 'msg-highlight' : ''}>
              <MessageBubble
                msg={msg}
                isOwn={isOwn}
                isCommunity={isCommunity}
                repliedMsg={replied}
                onOpenMenu={openMenu}
                onJumpTo={jumpToMessage}
                onToggleReaction={toggleReaction}
                user={user}
                showToast={showToast}
                registerRef={registerRef}
                photoUrl={photoUrl}
                onViewPhoto={(m, url) => setViewerPhoto({ msg: m, url })}
                onOpenSender={setSenderMsg}
              />
            </div>
          )
        })}

        <div ref={messagesEndRef} />
      </div>

      {/* Input bar */}
      <InputBar
        onSend={handleSend}
        onOpenPrayer={() => setShowPrayer(true)}
        onOpenVerse={() => setShowVerse(true)}
        verseDraft={verseDraft}
        onRemoveVerse={() => setVerseDraft(null)}
        onOpenPhotoPicker={() => photoInputRef.current?.click()}
        onSendVoice={handleSendVoice}
        replyTo={replyTo}
        onCancelReply={() => setReplyTo(null)}
        initialText={quoteTextRef.current}
        inFlow={embedded}
      />

      {/* Verstecktes Datei-Feld + Foto-Compose-Sheet (Top-Level, damit nicht im
          transformierten fixed Input-Bar gefangen) */}
      <input
        ref={photoInputRef}
        type="file"
        accept="image/*,video/*,audio/*,application/pdf,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.odt,.ods,.odp,.rtf,.txt,.csv,.zip"
        onChange={handlePhotoPick}
        style={{ display: 'none' }}
      />


      {photoDraft && (
        <div
          onClick={() => { if (!photoSending) { URL.revokeObjectURL(photoDraft.url); setPhotoDraft(null) } }}
          style={{ position: 'fixed', inset: 0, zIndex: 210, backgroundColor: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}
        >
          <div
            onClick={e => e.stopPropagation()}
            style={{
              width: '100%', maxWidth: 480, backgroundColor: 'var(--color-bg)',
              borderTopLeftRadius: 24, borderTopRightRadius: 24,
              padding: '16px 16px calc(16px + env(safe-area-inset-bottom, 0px))',
              boxShadow: '0 -8px 32px rgba(0,0,0,0.25)',
            }}
          >
            <div style={{ width: 36, height: 4, borderRadius: 2, backgroundColor: 'var(--color-warm-3)', margin: '0 auto 14px' }} />
            <img src={photoDraft.url} alt={t('Vorschau')} style={{ width: '100%', maxHeight: '46vh', objectFit: 'contain', borderRadius: 14, backgroundColor: 'var(--color-bg-secondary)' }} />

            {/* Einmal ansehen Toggle (nur im 1:1-Chat) */}
            {!isCommunity && <button
              onClick={() => setPhotoViewOnce(v => !v)}
              style={{
                width: '100%', marginTop: 14, padding: '12px 14px', borderRadius: 14,
                border: `1.5px solid ${photoViewOnce ? 'var(--color-accent)' : 'var(--color-border)'}`,
                backgroundColor: photoViewOnce ? 'var(--color-accent-light)' : 'var(--color-bg-secondary)',
                cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 10, textAlign: 'left',
              }}
            >
              <Eye size={20} color={photoViewOnce ? 'var(--color-accent-dark)' : 'var(--color-text-muted)'} />
              <span style={{ flex: 1 }}>
                <span style={{ display: 'block', fontFamily: 'Lora, serif', fontSize: 14, fontWeight: 700, color: 'var(--color-text)' }}>{t('Einmal ansehen')}</span>
                <span style={{ display: 'block', fontSize: 12, color: 'var(--color-text-secondary)' }}>{t('Foto wird nach dem Ansehen gelöscht')}</span>
              </span>
              <span style={{
                width: 44, height: 26, borderRadius: 13, flexShrink: 0, position: 'relative',
                backgroundColor: photoViewOnce ? 'var(--color-accent)' : 'var(--color-warm-3)', transition: 'background-color 0.15s',
              }}>
                <span style={{ position: 'absolute', top: 3, left: photoViewOnce ? 21 : 3, width: 20, height: 20, borderRadius: '50%', backgroundColor: '#fff', transition: 'left 0.15s' }} />
              </span>
            </button>}

            <div style={{ display: 'flex', gap: 10, marginTop: 14 }}>
              <button
                onClick={() => { URL.revokeObjectURL(photoDraft.url); setPhotoDraft(null) }}
                disabled={photoSending}
                style={{ flex: 1, padding: '12px 0', borderRadius: 12, border: '1.5px solid var(--color-border)', background: 'none', fontFamily: 'Lora, serif', fontSize: 14, color: 'var(--color-text-muted)', cursor: 'pointer' }}
              >{t('Abbrechen')}</button>
              <button
                onClick={confirmSendPhoto}
                disabled={photoSending}
                style={{ flex: 2, padding: '12px 0', borderRadius: 12, border: 'none', backgroundColor: 'var(--color-accent)', color: '#fff', fontFamily: 'Lora, serif', fontSize: 14, fontWeight: 700, cursor: 'pointer' }}
              >
                {photoSending ? t('Wird gesendet…') : t('Senden')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Foto-Viewer (Vollbild) */}
      {viewerPhoto && (
        <div
          onClick={() => {
            const { msg } = viewerPhoto
            setViewerPhoto(null)
            if (msg?.is_view_once && msg.sender_id !== user?.id) markPhotoViewed(msg)
          }}
          style={{
            position: 'fixed', inset: 0, zIndex: 200,
            backgroundColor: 'rgba(0,0,0,0.92)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            padding: 16,
          }}
        >
          <button
            onClick={(e) => {
              e.stopPropagation()
              const { msg } = viewerPhoto
              setViewerPhoto(null)
              if (msg?.is_view_once && msg.sender_id !== user?.id) markPhotoViewed(msg)
            }}
            aria-label={t('Schließen')}
            style={{ position: 'absolute', top: 'max(16px, env(safe-area-inset-top))', right: 16, width: 40, height: 40, borderRadius: '50%', border: 'none', background: 'rgba(255,255,255,0.15)', color: '#fff', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
          >
            <X size={22} />
          </button>
          {viewerPhoto.url
            ? <img src={viewerPhoto.url} alt={t('Foto')} style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain', borderRadius: 8 }} />
            : <span style={{ color: '#fff', fontFamily: 'Lora, serif' }}>{t('Foto nicht verfügbar')}</span>}
          {viewerPhoto.msg?.is_view_once && (
            <div style={{ position: 'absolute', bottom: 'max(24px, env(safe-area-inset-bottom))', left: 0, right: 0, textAlign: 'center', color: 'rgba(255,255,255,0.85)', fontFamily: 'Lora, serif', fontSize: 13, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
              <Eye size={14} />{' '}{t('Einmal ansehen – wird nach dem Schließen gelöscht')}</div>
          )}
        </div>
      )}

      {/* Prayer attachment sheet */}
      {showPrayer && (
        <PrayerAttachSheet
          onClose={() => setShowPrayer(false)}
          onSelect={handleSendPrayer}
        />
      )}

      {/* Bible verse modal */}
      {showVerse && (
        <BibleVerseModal
          onClose={() => setShowVerse(false)}
          onSend={att => setVerseDraft(att)}
        />
      )}

      {senderMsg && (
        <SenderProfileSheet profile={senderMsg.profiles} userId={senderMsg.sender_id} onClose={() => setSenderMsg(null)} />
      )}

      {/* Long-press / context menu */}
      {menuMsg && menuRect && (
        <MessageContextMenu
          msg={menuMsg}
          isOwn={menuMsg.sender_id === user?.id}
          anchorRect={menuRect}
          onClose={closeMenu}
          onAction={handleMenuAction}
        />
      )}

      {showActivityInfo && convInfo?.activityId && (
        <Suspense fallback={null}>
          <ActivityChatInfoSheet activityId={convInfo.activityId} onClose={() => setShowActivityInfo(false)} />
        </Suspense>
      )}

      {reportMsg && (
        <ModerationSheet
          contentType="message"
          contentId={reportMsg.id}
          authorId={reportMsg.sender_id}
          authorName={reportMsg.profiles?.full_name || reportMsg.profiles?.username}
          onClose={() => setReportMsg(null)}
        />
      )}

      {/* Forward sheet */}
      {forwardMsg && (
        <ForwardSheet
          currentConversationId={conversationId}
          onClose={() => setForwardMsg(null)}
          onSubmit={handleForwardSubmit}
        />
      )}
    </div>
  )
}
