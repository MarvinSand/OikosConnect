import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useLocation, useNavigate } from 'react-router-dom'
import { MessageCircle, X } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { subscribeShared } from '../../lib/realtime'
import { useAuth } from '../../hooks/useAuth'
import { markNotificationRead } from '../../hooks/useNotifications'
import { PUSH_PREFS_CHANGED_EVENT } from '../../hooks/usePushNotificationPrefs'
import { useCallSession, getMainRoom } from '../../lib/callSession'
import { getCallChat, setCallChatOpen, addCallChatUnread, resetCallChat } from '../../lib/callChat'
import {
  useInAppNotices, showNotice, dismissNotice, dismissNotices, pushNotificationNotice, setNotificationNoticeFilter,
} from '../../lib/inAppNotices'
import { NOTIFICATION_TYPE_META } from '../../lib/notificationTypeMeta'
import { resolveDestination } from '../../lib/notificationTarget'
import { safePath } from '../../lib/safePath'
import { useT } from '../../i18n'

const VISIBLE_MS = 6000
const SWIPE_PX = 60

// Profile (Name + Bild) der Absender, einmal pro Person geladen
const profiles = new Map()
function loadProfile(id) {
  if (!profiles.has(id)) {
    profiles.set(id, supabase.from('profiles').select('full_name, username, avatar_url').eq('id', id).maybeSingle()
      .then(({ data }) => { if (!data) profiles.delete(id); return data }, () => { profiles.delete(id); return null }))
  }
  return profiles.get(id)
}

// Pop-ups bei geöffneter App: alles, was sonst als Push käme (Tabelle
// `notifications`), und neue Nachrichten im Chat des laufenden Anrufs.
export default function InAppNotices() {
  const { user } = useAuth()
  const userId = user?.id ?? null
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const { t } = useT()
  const call = useCallSession()
  const notices = useInAppNotices()
  const pathRef = useRef(pathname)
  pathRef.current = pathname
  const disabledRef = useRef([])

  // Dieselbe Auswahl wie bei Push: abgeschaltete Typen erscheinen auch hier nicht.
  useEffect(() => {
    if (!userId) return
    let changed = false
    const onChange = e => { changed = true; disabledRef.current = e.detail || [] }
    window.addEventListener(PUSH_PREFS_CHANGED_EVENT, onChange)
    supabase.from('profiles').select('push_disabled_types').eq('id', userId).maybeSingle()
      .then(({ data }) => { if (!changed) disabledRef.current = data?.push_disabled_types || [] }, () => {})
    return () => window.removeEventListener(PUSH_PREFS_CHANGED_EVENT, onChange)
  }, [userId])

  useEffect(() => {
    if (!userId) return
    setNotificationNoticeFilter(n => {
      if (disabledRef.current.includes(n.type)) return false
      const path = pathRef.current
      if (path === '/notifications') return false // steht dort schon live in der Liste
      return !(n.type === 'message' && path.startsWith('/chat/') && path === (resolveDestination(n, userId) || n.data?.url))
    })
    const off = subscribeShared(
      `notifications-${userId}`, // geteilter Kanal, siehe useNotifications
      [{ event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}` }],
      ({ new: n }) => { if (!n.is_read) pushNotificationNotice(n) },
    )
    return () => { off(); dismissNotices(() => true) }
  }, [userId])

  // Chat des laufenden Anrufs – auch wenn man gerade woanders in der App ist
  const callRoomId = call.status === 'connected' ? call.roomId : null
  useEffect(() => {
    if (!callRoomId || !userId) return
    const off = subscribeShared(
      `call-chat-notices-${callRoomId}`,
      [{ event: 'INSERT', schema: 'public', table: 'call_room_messages', filter: `room_id=eq.${callRoomId}` }],
      async ({ new: m }) => {
        if (m.sender_id === userId) return
        const reading = () => {
          const c = getCallChat()
          return c.open && c.roomId === callRoomId && pathRef.current === `/call/${callRoomId}`
        }
        if (reading()) return
        addCallChatUnread(callRoomId)
        const name = getMainRoom()?.remoteParticipants?.get(m.sender_id)?.name
          || await loadProfile(m.sender_id).then(p => p?.full_name || p?.username)
        if (reading()) return
        showNotice({ key: `call:${callRoomId}`, kind: 'call-chat', roomId: callRoomId, senderId: m.sender_id, title: name || t('Neue Nachricht'), body: m.text })
      },
    )
    return () => { off(); resetCallChat(); dismissNotices(n => n.kind === 'call-chat') }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [callRoomId, userId])

  // Chat selbst geöffnet → passendes Pop-up ist erledigt
  useEffect(() => {
    if (pathname.startsWith('/chat/')) dismissNotice(`chat:${pathname.slice(6)}`)
    if (pathname === '/notifications') dismissNotices(n => n.kind === 'notification')
  }, [pathname])

  function open(n) {
    dismissNotice(n.key)
    if (n.kind === 'call-chat') {
      setCallChatOpen(n.roomId, true)
      if (pathname !== `/call/${n.roomId}`) navigate(`/call/${n.roomId}`)
      return
    }
    markNotificationRead(userId, n.id)
    navigate(resolveDestination(n, userId) || safePath(n.data.url, '/notifications'))
  }

  if (!notices.length) return null
  const inCall = pathname.startsWith('/call/')
  return createPortal(
    <div className={`ian-stack${inCall ? ' ian-call' : ''}`} role="status" aria-live="polite">
      {notices.map(n => <Notice key={n.key} n={n} inCall={inCall} onOpen={() => open(n)} onClose={() => dismissNotice(n.key)} />)}
    </div>,
    document.body,
  )
}

function Notice({ n, inCall, onOpen, onClose }) {
  const { t } = useT()
  const [profile, setProfile] = useState(null)
  const [drag, setDrag] = useState(null) // { x, y } solange der Finger zieht
  const [hover, setHover] = useState(false)
  const start = useRef(null)
  const moved = useRef(false)
  const closeRef = useRef(onClose)
  closeRef.current = onClose

  const senderId = n.senderId || n.data?.sender_id || n.data?.requester_id
  useEffect(() => {
    if (!senderId) return
    let off = false
    loadProfile(senderId).then(p => { if (!off) setProfile(p) })
    return () => { off = true }
  }, [senderId])

  // Nach ein paar Sekunden ausblenden. Pausiert unter dem Mauszeiger und solange
  // der Browser-Tab im Hintergrund ist – so geht am PC nichts verloren.
  const paused = hover || !!drag
  useEffect(() => {
    if (paused) return
    let timer
    const arm = () => {
      clearTimeout(timer)
      if (!document.hidden) timer = setTimeout(() => closeRef.current(), VISIBLE_MS)
    }
    arm()
    document.addEventListener('visibilitychange', arm)
    return () => { clearTimeout(timer); document.removeEventListener('visibilitychange', arm) }
  }, [paused, n.rev])

  // Wegwischen: nach oben oder zur Seite
  const down = e => {
    if (e.button || e.target.closest('[data-close]')) return
    start.current = { x: e.clientX, y: e.clientY }
    moved.current = false
  }
  const move = e => {
    if (!start.current) return
    const x = e.clientX - start.current.x, y = Math.min(0, e.clientY - start.current.y)
    if (!moved.current && Math.hypot(x, y) < 8) return
    if (!moved.current) { moved.current = true; e.currentTarget.setPointerCapture(e.pointerId) }
    setDrag(Math.abs(x) > Math.abs(y) ? { x, y: 0 } : { x: 0, y })
  }
  const up = () => {
    start.current = null
    if (drag && (Math.abs(drag.x) > SWIPE_PX || drag.y < -SWIPE_PX / 2)) onClose()
    setDrag(null)
  }

  const isCallChat = n.kind === 'call-chat'
  const dist = drag ? Math.abs(drag.x) + Math.abs(drag.y) * 2 : 0
  return (
    <div
      className="ian-card"
      style={{ transform: drag ? `translate(${drag.x}px, ${drag.y}px)` : undefined, opacity: drag ? Math.max(0.3, 1 - dist / 220) : 1, transition: drag ? 'none' : undefined }}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { start.current = null; setDrag(null) }}
      onPointerEnter={e => { if (e.pointerType === 'mouse') setHover(true) }} onPointerLeave={() => setHover(false)}
    >
      <button type="button" className="ian-open" onClick={() => { if (!moved.current) onOpen(); moved.current = false }}>
        <span className="ian-icon" aria-hidden="true">
          {profile?.avatar_url
            ? <img src={profile.avatar_url} alt="" draggable={false} />
            : isCallChat ? <MessageCircle size={18} /> : (NOTIFICATION_TYPE_META[n.type]?.icon || '🔔')}
        </span>
        <span className="ian-text">
          <span className="ian-title">
            <span>{n.title}</span>
            {/* Im Anruf treffen beide Chats aufeinander → dazuschreiben, welcher es ist */}
            {isCallChat && <span className="ian-from">{t('im Raum-Chat')}</span>}
            {inCall && n.type === 'message' && <span className="ian-from">{t('privat')}</span>}
            {n.count > 1 && <span className="ian-count" aria-label={t('{n} neue Nachrichten', { n: n.count })}>{n.count}</span>}
          </span>
          {n.body && <span className="ian-body">{n.body}</span>}
        </span>
      </button>
      <button type="button" data-close className="ian-close" aria-label={t('Schließen')} onClick={onClose}><X size={16} /></button>
    </div>
  )
}
