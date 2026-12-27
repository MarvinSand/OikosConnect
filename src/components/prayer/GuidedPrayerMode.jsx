import { useState, useEffect, useRef } from 'react'
import BodyPortal from '../common/BodyPortal'
import { X } from 'lucide-react'
import { useHoldCelebration } from '../../hooks/useStreak'
import { usePrayerSession } from '../../hooks/usePrayerSession'
import { useAuth } from '../../hooks/useAuth'
import { fetchPrayerModeItems } from '../../hooks/usePrayerModeSource'
import { supabase } from '../../lib/supabase'
import { noteColumn, KIND_OIKOS, KIND_PERSONAL } from '../../lib/prayerModel'
import { useT, tr } from '../../i18n'

const TIMER_OPTIONS = [
  { get label() { return tr('30 Sek') }, seconds: 30 },
  { get label() { return tr('1 Min') }, seconds: 60 },
  { get label() { return tr('2 Min') }, seconds: 120 },
  { get label() { return tr('3 Min') }, seconds: 180 },
  { get label() { return tr('Kein Timer') }, seconds: 0 },
]

const SESSION_GOAL_OPTIONS = [
  { get label() { return tr('Kein Ziel') }, minutes: 0 },
  { get label() { return tr('5 Min') }, minutes: 5 },
  { get label() { return tr('10 Min') }, minutes: 10 },
  { get label() { return tr('15 Min') }, minutes: 15 },
]

const CIRCUMFERENCE = 2 * Math.PI * 54

function getInitials(name) {
  return (name || '?').trim().split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase()
}

// ─── SVG Timer Circle ─────────────────────────────────────────
function TimerCircle({ timeLeft, timerDuration, expired }) {
  if (!timerDuration) return null
  const progress = timerDuration > 0 ? timeLeft / timerDuration : 0
  const dashoffset = CIRCUMFERENCE * (1 - progress)
  const mins = Math.floor(timeLeft / 60)
  const secs = timeLeft % 60
  const label = `${mins}:${String(secs).padStart(2, '0')}`
  const ringColor = expired ? '#E67E22' : '#D4A853'

  return (
    <div style={{ position: 'relative', width: 88, height: 88, flexShrink: 0 }}>
      <svg width="88" height="88" viewBox="0 0 120 120">
        <circle cx="60" cy="60" r="54" fill="none" stroke="rgba(255,255,255,0.1)" strokeWidth="6" />
        <circle
          cx="60" cy="60" r="54" fill="none"
          stroke={ringColor} strokeWidth="6"
          strokeDasharray={CIRCUMFERENCE}
          strokeDashoffset={dashoffset}
          strokeLinecap="round"
          style={{ transform: 'rotate(-90deg)', transformOrigin: '60px 60px', transition: 'stroke-dashoffset 1s linear' }}
        />
      </svg>
      <div style={{
        position: 'absolute', inset: 0,
        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 1,
      }}>
        <span style={{ fontFamily: 'var(--font-ui)', fontSize: 15, fontWeight: 700, color: ringColor, lineHeight: 1 }}>
          {label}
        </span>
        <span style={{ fontSize: 11, opacity: 0.6 }}>⏱</span>
      </div>
    </div>
  )
}

// ─── Ampel Dot ────────────────────────────────────────────────
function AmpelDot({ ampel }) {
  if (!ampel || ampel.status === 'green' || ampel.status === 'never') return null
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
      <span style={{ width: 6, height: 6, borderRadius: '50%', backgroundColor: ampel.color, display: 'inline-block', flexShrink: 0 }} />
      <span style={{ fontFamily: 'var(--font-ui)', fontSize: 10, color: ampel.color }}>
        {ampel.label}
      </span>
    </span>
  )
}

// ─── Prayer Card ──────────────────────────────────────────────
function PrayerCard({ item, swipeDelta }) {
  const { t } = useT()
  if (!item) return null
  const { type, request, ampel } = item
  const ownerName = request?.profiles?.full_name || request?.profiles?.username || tr('Unbekannt')

  return (
    <div style={{
      background: 'rgba(255,255,255,0.06)',
      border: '1px solid rgba(255,255,255,0.12)',
      borderRadius: 20, padding: '24px 20px',
      position: 'relative',
      transform: `translateX(${swipeDelta * 0.3}px) rotate(${swipeDelta * 0.02}deg)`,
      opacity: Math.max(0.4, 1 - Math.abs(swipeDelta) / 280),
      transition: swipeDelta !== 0 ? 'none' : 'transform 0.25s ease, opacity 0.25s ease',
    }}>
      {/* Ampel */}
      {ampel && ampel.status !== 'green' && (
        <div style={{ position: 'absolute', top: 14, right: 14 }}>
          <AmpelDot ampel={ampel} />
        </div>
      )}

      {/* Avatar / Icon */}
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', marginBottom: 16 }}>
        {type === 'personal' || type === 'topic' ? (
          <div style={{ fontSize: 54, lineHeight: 1, marginBottom: 8 }}>{request?.icon || '🙏'}</div>
        ) : (
          <div style={{
            width: 64, height: 64, borderRadius: '50%', backgroundColor: '#D4A853',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            color: '#1A1208', fontFamily: 'var(--font-ui)', fontSize: 22, fontWeight: 700,
            marginBottom: 8, boxShadow: '0 4px 16px rgba(0,0,0,0.3)',
          }}>
            {getInitials(ownerName)}
          </div>
        )}
        {type === 'oikos' && (
          <p style={{
            fontFamily: 'var(--font-ui)', fontSize: 14, fontWeight: 700,
            color: 'rgba(240,237,230,0.7)', margin: 0, textAlign: 'center',
          }}>
            {ownerName}
          </p>
        )}
      </div>

      {/* Title */}
      <h2 style={{
        fontFamily: 'var(--font-ui)', fontSize: 18, fontWeight: 700,
        color: '#F0EDE6', textAlign: 'center', margin: '0 0 12px', lineHeight: 1.4,
      }}>
        {request?.title || t('Anliegen')}
      </h2>

      {/* Description */}
      {request?.description && (
        <p style={{
          fontFamily: 'var(--font-ui)', fontSize: 14,
          color: 'rgba(240,237,230,0.65)', textAlign: 'center',
          lineHeight: 1.65, fontStyle: 'italic', margin: 0,
        }}>
          „{request.description}"
        </p>
      )}

      {/* Swipe hint overlay */}
      {Math.abs(swipeDelta) > 40 && (
        <div style={{
          position: 'absolute', inset: 0, borderRadius: 20,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          backgroundColor: swipeDelta > 0 ? 'rgba(39,174,96,0.2)' : 'rgba(231,76,60,0.15)',
          border: `2px solid ${swipeDelta > 0 ? 'rgba(39,174,96,0.4)' : 'rgba(231,76,60,0.3)'}`,
          pointerEvents: 'none',
        }}>
          <span style={{ fontSize: 40 }}>{swipeDelta > 0 ? '🙏' : '→'}</span>
        </div>
      )}
    </div>
  )
}

// ─── Follow-up-Anliegen + Kommentar (unter der aktuellen Karte) ──
// Immer nur EIN Panel gleichzeitig offen (activePanel: null | 'followup' | 'comment').
function FollowupAndNotes({ item }) {
  const { t } = useT()
  const { user } = useAuth()
  const request = item?.request
  const type = item?.type
  const kind = type === 'oikos' ? KIND_OIKOS : type === 'personal' ? KIND_PERSONAL : null
  const personName = request?.profiles?.full_name || request?.profiles?.username || tr('diese Person')

  const [activePanel, setActivePanel] = useState(null)

  // Neues Anliegen – gleiche Felder wie beim Anlegen über die Oikos-Map
  // (PrayerRequestsSection/AddRequestForm): Überschrift + Anliegen + Sichtbarkeit.
  const [followupTitle, setFollowupTitle] = useState('')
  const [followupDesc, setFollowupDesc] = useState('')
  const [followupPublic, setFollowupPublic] = useState(true)
  const [followupSaving, setFollowupSaving] = useState(false)
  const [followupDone, setFollowupDone] = useState(false)

  const [comments, setComments] = useState([])
  const [commentsLoading, setCommentsLoading] = useState(false)
  const [commentText, setCommentText] = useState('')
  const [commentPublic, setCommentPublic] = useState(true)
  const [commentSaving, setCommentSaving] = useState(false)

  // Bei Kartenwechsel alles zurücksetzen – die Panels gehören zur jeweiligen Karte.
  useEffect(() => {
    setActivePanel(null)
    setFollowupTitle('')
    setFollowupDesc('')
    setFollowupPublic(true)
    setFollowupSaving(false)
    setFollowupDone(false)
    setComments([])
    setCommentText('')
    setCommentPublic(true)
    setCommentSaving(false)
  }, [request?.id])

  useEffect(() => {
    if (activePanel !== 'comment' || !kind || !request?.id) return
    let cancelled = false
    setCommentsLoading(true)
    supabase
      .from('prayer_notes')
      .select('id, text, is_public, author_id, created_at, profiles!author_id(id, username, full_name)')
      .eq(noteColumn(kind), request.id)
      .order('created_at', { ascending: true })
      .then(({ data }) => {
        if (cancelled) return
        setComments(data || [])
        setCommentsLoading(false)
      })
    return () => { cancelled = true }
  }, [activePanel, kind, request?.id])

  function togglePanel(panel) {
    setActivePanel(p => (p === panel ? null : panel))
  }

  async function handleAddFollowup() {
    if (!followupTitle.trim() || !user || !request?.person_id || followupSaving) return
    setFollowupSaving(true)
    try {
      const { error } = await supabase.from('prayer_requests').insert({
        person_id: request.person_id,
        owner_id: user.id,
        title: followupTitle.trim(),
        description: followupDesc.trim() || null,
        is_public: followupPublic,
      })
      if (!error) {
        setFollowupDone(true)
        setFollowupTitle('')
        setFollowupDesc('')
      }
    } finally {
      setFollowupSaving(false)
    }
  }

  async function handleAddComment() {
    if (!commentText.trim() || !user || !kind || commentSaving) return
    setCommentSaving(true)
    try {
      const { data, error } = await supabase
        .from('prayer_notes')
        .insert({ [noteColumn(kind)]: request.id, author_id: user.id, text: commentText.trim(), is_public: commentPublic })
        .select('id, text, is_public, author_id, created_at, profiles!author_id(id, username, full_name)')
        .single()
      if (!error && data) {
        setComments(c => [...c, data])
        setCommentText('')
      }
    } finally {
      setCommentSaving(false)
    }
  }

  if (!kind || !request?.id) return null

  return (
    <div style={{ marginTop: 18, display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
        {type === 'oikos' && request?.person_id && (
          <button onClick={() => togglePanel('followup')} style={pillBtn(activePanel === 'followup')}>{t('➕ Neues Anliegen für {personName}', { personName })}
          </button>
        )}
        <button onClick={() => togglePanel('comment')} style={pillBtn(activePanel === 'comment')}>{t('💬 Kommentar')}{comments.length > 0 ? ` · ${comments.length}` : ''}
        </button>
      </div>

      {activePanel === 'followup' && (
        <div style={panelStyle}>
          {followupDone ? (
            <p style={{ ...noticeText, color: '#8FBF6E' }}>{t('✓ Neues Anliegen für {personName} hinzugefügt', { personName })}</p>
          ) : (
            <>
              <input
                autoFocus
                type="text"
                value={followupTitle}
                onChange={e => setFollowupTitle(e.target.value)}
                placeholder={t('Überschrift des Anliegens *')}
                style={{ ...textareaStyle, marginBottom: 8 }}
              />
              <textarea
                value={followupDesc}
                onChange={e => setFollowupDesc(e.target.value)}
                placeholder={t('Dein Anliegen (optional)')}
                rows={2}
                style={textareaStyle}
              />
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 10 }}>
                <div style={{ display: 'flex', gap: 6 }}>
                  {[{ val: true, label: t('Öffentlich') }, { val: false, label: t('Privat') }].map(o => (
                    <button
                      key={String(o.val)}
                      onClick={() => setFollowupPublic(o.val)}
                      style={visToggleBtn(followupPublic === o.val)}
                    >
                      {o.label}
                    </button>
                  ))}
                </div>
                <button onClick={handleAddFollowup} disabled={!followupTitle.trim() || followupSaving} style={saveBtn(!followupTitle.trim())}>
                  {followupSaving ? t('Speichern…') : t('Speichern')}
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {activePanel === 'comment' && (
        <div style={panelStyle}>
          {commentsLoading ? (
            <p style={noticeText}>{t('Lade…')}</p>
          ) : comments.length > 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 10 }}>
              {comments.map(n => (
                <div key={n.id} style={{ textAlign: 'left' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <p style={{ fontFamily: 'var(--font-ui)', fontSize: 11, color: 'rgba(240,237,230,0.4)', margin: '0 0 2px' }}>
                      {n.author_id === user?.id ? t('Du') : (n.profiles?.full_name || n.profiles?.username || t('Unbekannt'))}
                    </p>
                    {n.is_public === false && (
                      <span style={{ fontSize: 9, color: 'rgba(240,237,230,0.4)', border: '1px solid rgba(255,255,255,0.15)', borderRadius: 4, padding: '1px 5px' }}>{t('nur Ersteller')}</span>
                    )}
                  </div>
                  <p style={{ fontFamily: 'var(--font-ui)', fontSize: 13, color: 'rgba(240,237,230,0.75)', margin: 0, lineHeight: 1.5 }}>
                    {n.text}
                  </p>
                </div>
              ))}
            </div>
          ) : (
            <p style={noticeText}>{t('Noch keine Kommentare zu diesem Anliegen.')}</p>
          )}
          <textarea
            autoFocus
            value={commentText}
            onChange={e => setCommentText(e.target.value)}
            placeholder={t('Kommentar schreiben…')}
            rows={2}
            style={textareaStyle}
          />
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 }}>
            <div style={{ display: 'flex', gap: 6 }}>
              {[{ val: true, label: t('Für alle') }, { val: false, label: t('Nur Ersteller') }].map(o => (
                <button
                  key={String(o.val)}
                  onClick={() => setCommentPublic(o.val)}
                  style={visToggleBtn(commentPublic === o.val)}
                >
                  {o.label}
                </button>
              ))}
            </div>
            <button onClick={handleAddComment} disabled={!commentText.trim() || commentSaving} style={saveBtn(!commentText.trim())}>
              {commentSaving ? t('Speichern…') : t('Kommentieren')}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

const pillBtn = active => ({
  padding: '8px 14px', borderRadius: 20, cursor: 'pointer',
  border: `1.5px solid ${active ? '#D4A853' : 'rgba(255,255,255,0.15)'}`,
  backgroundColor: active ? 'rgba(212,168,83,0.15)' : 'transparent',
  fontFamily: 'var(--font-ui)', fontSize: 12.5, fontWeight: 600,
  color: active ? '#D4A853' : 'rgba(240,237,230,0.65)',
})
const visToggleBtn = active => ({
  padding: '5px 11px', borderRadius: 999, cursor: 'pointer',
  border: `1px solid ${active ? '#D4A853' : 'rgba(255,255,255,0.15)'}`,
  backgroundColor: active ? 'rgba(212,168,83,0.18)' : 'transparent',
  fontFamily: 'var(--font-ui)', fontSize: 11, fontWeight: 600,
  color: active ? '#D4A853' : 'rgba(240,237,230,0.5)',
})
const panelStyle = {
  background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)',
  borderRadius: 16, padding: '14px 16px',
}
const textareaStyle = {
  width: '100%', resize: 'none', border: '1px solid rgba(255,255,255,0.15)',
  borderRadius: 10, padding: '9px 11px', fontFamily: 'var(--font-ui)', fontSize: 13,
  backgroundColor: 'rgba(0,0,0,0.2)', color: '#F0EDE6', outline: 'none',
  lineHeight: 1.5, boxSizing: 'border-box',
}
const saveBtn = disabled => ({
  marginTop: 8, padding: '9px 18px', borderRadius: 20, border: 'none',
  backgroundColor: disabled ? 'rgba(212,168,83,0.3)' : '#D4A853',
  color: '#1A1208', fontFamily: 'var(--font-ui)', fontSize: 12.5, fontWeight: 700,
  cursor: disabled ? 'default' : 'pointer',
})
const noticeText = {
  fontFamily: 'var(--font-ui)', fontSize: 12.5, color: 'rgba(240,237,230,0.5)',
  margin: '0 0 6px', textAlign: 'center',
}

// ─── Background Orbs ─────────────────────────────────────────
function BgOrbs() {
  return (
    <>
      <div style={{
        position: 'absolute', top: '5%', right: '-15%', width: '60vw', height: '60vw',
        maxWidth: 320, maxHeight: 320, borderRadius: '50%',
        background: 'radial-gradient(circle, rgba(212,168,83,0.06) 0%, transparent 70%)',
        pointerEvents: 'none',
      }} />
      <div style={{
        position: 'absolute', bottom: '10%', left: '-20%', width: '50vw', height: '50vw',
        maxWidth: 280, maxHeight: 280, borderRadius: '50%',
        background: 'radial-gradient(circle, rgba(90,200,250,0.09) 0%, transparent 70%)',
        pointerEvents: 'none',
      }} />
    </>
  )
}

const darkBg = 'linear-gradient(160deg, #1A1208 0%, #251608 50%, #1A1208 100%)'

// ─── Setup Screen ─────────────────────────────────────────────
function SetupScreen({ items, onStart, onClose }) {
  const { t } = useT()
  const [selectedSeconds, setSelectedSeconds] = useState(60)
  const [goalMinutes, setGoalMinutes] = useState(0)
  const estimatedMinutes = selectedSeconds > 0 ? Math.max(1, Math.ceil((items.length * selectedSeconds) / 60)) : null

  return (
    <div style={{
      position: 'fixed', inset: 0, zIndex: 100, background: darkBg,
      display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
      padding: '0 24px',
    }}>
      <BgOrbs />

      <button
        onClick={onClose}
        style={{
          position: 'absolute', top: 'calc(20px + env(safe-area-inset-top, 0px))', right: 20,
          width: 36, height: 36, borderRadius: '50%', border: 'none',
          backgroundColor: 'rgba(255,255,255,0.1)', color: '#F0EDE6',
          display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer',
          zIndex: 1,
        }}
      >
        <X size={18} />
      </button>

      <div style={{ textAlign: 'center', marginBottom: 32, zIndex: 1 }}>
        <div style={{ fontSize: 56, marginBottom: 14, lineHeight: 1 }}>🕊</div>
        <h1 style={{
          fontFamily: 'var(--font-ui)', fontSize: 26, fontWeight: 700,
          color: '#F0EDE6', margin: '0 0 8px',
        }}>{t('Gebetszeit starten')}</h1>
        <p style={{ fontFamily: 'var(--font-ui)', fontSize: 14, color: 'rgba(240,237,230,0.55)', margin: 0 }}>
          {items.length} {items.length === 1 ? t('Anliegen') : t('Anliegen')}
          {estimatedMinutes ? (estimatedMinutes === 1 ? t(' · ca. 1 Minute') : t(' · ca. {estimatedMinutes} Minuten', { estimatedMinutes })) : ''}
        </p>
      </div>

      <div style={{ width: '100%', maxWidth: 340, marginBottom: 36, zIndex: 1 }}>
        <p style={{
          fontFamily: 'var(--font-ui)', fontSize: 11, color: 'rgba(240,237,230,0.4)',
          textTransform: 'uppercase', letterSpacing: '0.7px', textAlign: 'center', marginBottom: 14,
        }}>{t('⏱ Zeit pro Anliegen')}</p>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
          {TIMER_OPTIONS.map(opt => (
            <button
              key={opt.seconds}
              onClick={() => setSelectedSeconds(opt.seconds)}
              style={{
                padding: '9px 16px', borderRadius: 20, cursor: 'pointer',
                border: `1.5px solid ${selectedSeconds === opt.seconds ? '#D4A853' : 'rgba(255,255,255,0.12)'}`,
                backgroundColor: selectedSeconds === opt.seconds ? 'rgba(212,168,83,0.18)' : 'transparent',
                fontFamily: 'var(--font-ui)', fontSize: 13,
                color: selectedSeconds === opt.seconds ? '#D4A853' : 'rgba(240,237,230,0.55)',
                fontWeight: selectedSeconds === opt.seconds ? 700 : 400,
                transition: 'all 0.15s',
              }}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {/* Session-Ziel: Gesamtzeit */}
        <p style={{
          fontFamily: 'var(--font-ui)', fontSize: 11, color: 'rgba(240,237,230,0.4)',
          textTransform: 'uppercase', letterSpacing: '0.7px', textAlign: 'center', margin: '24px 0 14px',
        }}>{t('🎯 Mein Gebetsziel')}</p>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
          {SESSION_GOAL_OPTIONS.map(opt => (
            <button
              key={opt.minutes}
              onClick={() => setGoalMinutes(opt.minutes)}
              style={{
                padding: '9px 16px', borderRadius: 20, cursor: 'pointer',
                border: `1.5px solid ${goalMinutes === opt.minutes ? '#D4A853' : 'rgba(255,255,255,0.12)'}`,
                backgroundColor: goalMinutes === opt.minutes ? 'rgba(212,168,83,0.18)' : 'transparent',
                fontFamily: 'var(--font-ui)', fontSize: 13,
                color: goalMinutes === opt.minutes ? '#D4A853' : 'rgba(240,237,230,0.55)',
                fontWeight: goalMinutes === opt.minutes ? 700 : 400,
                transition: 'all 0.15s',
              }}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <button
        onClick={() => onStart(selectedSeconds, goalMinutes)}
        style={{
          padding: '16px 52px', borderRadius: 50, border: 'none',
          backgroundColor: '#D4A853', color: '#1A1208',
          fontFamily: 'var(--font-ui)', fontSize: 16, fontWeight: 700,
          cursor: 'pointer', zIndex: 1,
          boxShadow: '0 6px 24px rgba(212,168,83,0.35)',
          transition: 'transform 0.15s, box-shadow 0.15s',
        }}
        onMouseDown={e => { e.currentTarget.style.transform = 'scale(0.97)' }}
        onMouseUp={e => { e.currentTarget.style.transform = 'scale(1)' }}
        onMouseLeave={e => { e.currentTarget.style.transform = 'scale(1)' }}
      >{t('Gebetszeit beginnen')}</button>
    </div>
  )
}

// ─── Session Screen ───────────────────────────────────────────
function SessionScreen({ session, sessionGoalMinutes = 0, onClose }) {
  const { t } = useT()
  const { currentCard, cardIndex, totalCards, timerDuration, timeLeft, timerExpired, markPrayed, skipCard, goBack } = session
  const swipeStartX = useRef(null)
  const [swipeDelta, setSwipeDelta] = useState(0)
  const [cardKey, setCardKey] = useState(0)
  const [elapsedSec, setElapsedSec] = useState(0)

  useEffect(() => {
    setCardKey(k => k + 1)
    setSwipeDelta(0)
  }, [cardIndex])

  // Verstrichene Gesamtzeit für das Session-Ziel
  useEffect(() => {
    if (sessionGoalMinutes <= 0) return
    const t = setInterval(() => setElapsedSec(s => s + 1), 1000)
    return () => clearInterval(t)
  }, [sessionGoalMinutes])

  const goalPct = sessionGoalMinutes > 0 ? Math.min(100, Math.round((elapsedSec / (sessionGoalMinutes * 60)) * 100)) : 0
  const elapsedMin = Math.floor(elapsedSec / 60)
  const elapsedRest = elapsedSec % 60

  function handleTouchStart(e) { swipeStartX.current = e.touches[0].clientX }

  function handleTouchMove(e) {
    if (swipeStartX.current === null) return
    setSwipeDelta(e.touches[0].clientX - swipeStartX.current)
  }

  async function handleTouchEnd(e) {
    if (swipeStartX.current === null) return
    const diff = e.changedTouches[0].clientX - swipeStartX.current
    setSwipeDelta(0)
    swipeStartX.current = null
    if (Math.abs(diff) > 50) {
      if (diff > 0) await markPrayed()
      else skipCard()
    }
  }

  const progress = totalCards > 0 ? cardIndex / totalCards : 0

  return (
    <div style={{
      position: 'fixed', inset: 0, zIndex: 100, background: darkBg,
      display: 'flex', flexDirection: 'column', overflow: 'hidden',
    }}>
      <BgOrbs />

      {/* Header */}
      <div style={{ padding: 'calc(16px + env(safe-area-inset-top, 0px)) 20px 0', zIndex: 1, flexShrink: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
          <button
            onClick={onClose}
            style={{
              width: 36, height: 36, borderRadius: '50%', border: 'none',
              backgroundColor: 'rgba(255,255,255,0.1)', color: '#F0EDE6',
              display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer',
            }}
          >
            <X size={18} />
          </button>
          <span style={{ fontFamily: 'var(--font-ui)', fontSize: 13, color: 'rgba(240,237,230,0.45)' }}>
            {cardIndex + 1} / {totalCards}
          </span>
          <div style={{ width: 36 }} />
        </div>
        {/* Progress */}
        <div style={{ height: 3, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.08)', overflow: 'hidden' }}>
          <div style={{
            height: '100%', borderRadius: 2, backgroundColor: '#D4A853',
            width: `${progress * 100}%`, transition: 'width 0.35s ease',
          }} />
        </div>

        {/* Session-Ziel (dezent) */}
        {sessionGoalMinutes > 0 && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 8 }}>
            <span style={{ fontFamily: 'var(--font-ui)', fontSize: 11, color: 'rgba(240,237,230,0.4)' }}>
              🎯 {elapsedMin}:{String(elapsedRest).padStart(2, '0')}{' '}{t('/ {sessionGoalMinutes} Min', { sessionGoalMinutes })}</span>
            {goalPct >= 100 && (
              <span style={{ fontFamily: 'var(--font-ui)', fontSize: 11, color: '#D4A853' }}>{t('· erreicht ✓')}</span>
            )}
          </div>
        )}
      </div>

      {/* Card + Timer */}
      <div
        style={{ flex: 1, padding: '20px 20px 12px', display: 'flex', flexDirection: 'column', justifyContent: 'center', zIndex: 1, overflowY: 'auto' }}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
      >
        <PrayerCard key={cardKey} item={currentCard} swipeDelta={swipeDelta} />

        {timerDuration > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', marginTop: 24, gap: 6 }}>
            <TimerCircle timeLeft={timeLeft} timerDuration={timerDuration} expired={timerExpired} />
            {timerExpired && (
              <p style={{ fontFamily: 'var(--font-ui)', fontSize: 11, color: 'rgba(230,126,34,0.8)', textAlign: 'center', margin: 0 }}>{t('Zeit abgelaufen – bete noch so lange du möchtest')}</p>
            )}
          </div>
        )}

        <FollowupAndNotes key={'fn-' + cardKey} item={currentCard} />
      </div>

      {/* Navigation */}
      <div style={{
        padding: '12px 20px calc(28px + env(safe-area-inset-bottom, 0px))',
        display: 'flex', gap: 10, flexShrink: 0, zIndex: 1,
      }}>
        <button
          onClick={goBack}
          disabled={cardIndex === 0}
          style={{
            flex: 1, padding: '14px 0', borderRadius: 50,
            border: '1.5px solid rgba(255,255,255,0.12)',
            backgroundColor: 'transparent',
            fontFamily: 'var(--font-ui)', fontSize: 13, fontWeight: 600,
            color: cardIndex === 0 ? 'rgba(240,237,230,0.25)' : 'rgba(240,237,230,0.6)',
            cursor: cardIndex === 0 ? 'default' : 'pointer',
          }}
        >{t('← Zurück')}</button>

        <button
          onClick={markPrayed}
          style={{
            flex: 2, padding: '14px 0', borderRadius: 50, border: 'none',
            backgroundColor: '#D4A853', color: '#1A1208',
            fontFamily: 'var(--font-ui)', fontSize: 14, fontWeight: 700,
            cursor: 'pointer', boxShadow: '0 4px 18px rgba(212,168,83,0.3)',
          }}
        >{t('🙏 Gebetet')}</button>

        <button
          onClick={skipCard}
          style={{
            flex: 1, padding: '14px 0', borderRadius: 50,
            border: '1.5px solid rgba(255,255,255,0.12)',
            backgroundColor: 'transparent',
            fontFamily: 'var(--font-ui)', fontSize: 13, fontWeight: 600,
            color: 'rgba(240,237,230,0.6)', cursor: 'pointer',
          }}
        >{t('Weiter →')}</button>
      </div>
    </div>
  )
}

// ─── Summary Screen ───────────────────────────────────────────
function SummaryScreen({ summary, onClose, onRestart }) {
  const { t } = useT()
  const durationMinutes = summary ? Math.max(1, Math.round(summary.duration / 60)) : 0

  if (!summary) {
    return (
      <div style={{ position: 'fixed', inset: 0, zIndex: 100, background: darkBg, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ width: 36, height: 36, borderRadius: '50%', border: '3px solid rgba(212,168,83,0.3)', borderTopColor: '#D4A853', animation: 'spin 1s linear infinite' }} />
      </div>
    )
  }

  return (
    <div style={{
      position: 'fixed', inset: 0, zIndex: 100, background: darkBg,
      display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
      padding: 'calc(24px + env(safe-area-inset-top, 0px)) 24px calc(24px + env(safe-area-inset-bottom, 0px))', textAlign: 'center', overflowY: 'auto',
    }}>
      <BgOrbs />
      <div style={{ zIndex: 1, width: '100%', maxWidth: 360 }}>
        <div style={{ fontSize: 64, marginBottom: 16, lineHeight: 1 }}>🙏</div>

        <h1 style={{
          fontFamily: 'var(--font-ui)', fontSize: 26, fontWeight: 700,
          color: '#F0EDE6', margin: '0 0 8px',
        }}>{t('Gut gemacht!')}</h1>
        <p style={{
          fontFamily: 'var(--font-ui)', fontSize: 16, color: 'rgba(240,237,230,0.65)',
          margin: '0 0 32px', lineHeight: 1.5,
        }}>{t('Du hast für')}{' '}
          <span style={{ color: '#D4A853', fontWeight: 700 }}>
            {summary.prayedCount === 1 ? t('1 Anliegen') : t('{n} Anliegen', { n: summary.prayedCount })}
          </span>{t(' gebetet.')}</p>

        {/* Stats row */}
        <div style={{
          display: 'flex', gap: 10, marginBottom: 32, justifyContent: 'center',
        }}>
          {[
            { emoji: '⏱', value: tr('{n} Min', { n: durationMinutes }), label: t('Gebetszeit') },
            { emoji: '🙏', value: summary.prayedCount, label: t('Gebetet') },
            ...(summary.streak > 0 ? [{ emoji: '🔥', value: summary.streak, label: t('Streak') }] : []),
          ].map(stat => (
            <div key={stat.label} style={{
              flex: 1, background: 'rgba(255,255,255,0.06)',
              borderRadius: 16, padding: '14px 8px',
              border: '1px solid rgba(255,255,255,0.08)',
            }}>
              <div style={{ fontSize: 22, marginBottom: 4 }}>{stat.emoji}</div>
              <p style={{ fontFamily: 'var(--font-ui)', fontSize: 18, fontWeight: 700, color: '#D4A853', margin: '0 0 2px' }}>
                {stat.value}
              </p>
              <p style={{ fontFamily: 'var(--font-ui)', fontSize: 10, color: 'rgba(240,237,230,0.35)', margin: 0 }}>
                {stat.label}
              </p>
            </div>
          ))}
        </div>

        {summary.goalContribution > 0 && (
          <div style={{
            marginBottom: 24, padding: '12px 16px', borderRadius: 14,
            background: 'rgba(212,168,83,0.12)', border: '1px solid rgba(212,168,83,0.25)',
          }}>
            <p style={{ fontFamily: 'var(--font-ui)', fontSize: 13, color: '#D4A853', margin: 0 }}>{t('✨ Du hast')}{' '}<strong>{t('{goalContribution} Min', { goalContribution: summary.goalContribution })}</strong>{t(' zu einem gemeinsamen Gebetsziel beigetragen.')}</p>
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <button
            onClick={onClose}
            style={{
              padding: '16px 0', borderRadius: 50, border: 'none',
              backgroundColor: '#D4A853', color: '#1A1208',
              fontFamily: 'var(--font-ui)', fontSize: 15, fontWeight: 700,
              cursor: 'pointer', boxShadow: '0 6px 22px rgba(212,168,83,0.3)',
            }}
          >{t('Fertig')}</button>
          <button
            onClick={onRestart}
            style={{
              padding: '14px 0', borderRadius: 50,
              border: '1.5px solid rgba(255,255,255,0.15)', backgroundColor: 'transparent',
              fontFamily: 'var(--font-ui)', fontSize: 14, fontWeight: 600,
              color: 'rgba(240,237,230,0.6)', cursor: 'pointer',
            }}
          >{t('Nochmal beten')}</button>
        </div>
      </div>
    </div>
  )
}

// ─── Continue Screen (Weiterbeten – Quelle wählen) ────────────
const CONTINUE_SOURCES = [
  { key: 'oikos',    emoji: '🏠', get label() { return tr('Meine Oikos Map') },         get desc() { return tr('Offene Anliegen meiner Oikos-Personen') } },
  { key: 'siblings', emoji: '👥', get label() { return tr('Anliegen meiner Geschwister') }, get desc() { return tr('Gebete verbundener Geschwister') } },
  { key: 'all',      emoji: '🌍', get label() { return tr('Öffentliche Anliegen') },    get desc() { return tr('Anliegen aus der ganzen Gemeinschaft') } },
]

function ContinueScreen({ excludeIds, onContinue, onSkip }) {
  const { t } = useT()
  const { user } = useAuth()
  const [loadingSource, setLoadingSource] = useState(null)
  const [notice, setNotice] = useState(null)

  async function pick(source) {
    if (loadingSource || !user) return
    setLoadingSource(source)
    setNotice(null)
    try {
      const items = await fetchPrayerModeItems({ source, userId: user.id, sort: 'random' })
      const filtered = items.filter(i => !excludeIds.includes(i.request?.id))
      if (filtered.length === 0) {
        const label = CONTINUE_SOURCES.find(s => s.key === source)?.label || tr('dieser Quelle')
        setNotice(t('Keine weiteren offenen Anliegen bei „{label}".', { label }))
        setLoadingSource(null)
        return
      }
      onContinue(filtered.slice(0, 10))
    } catch {
      setNotice(t('Anliegen konnten nicht geladen werden.'))
      setLoadingSource(null)
    }
  }

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 100, background: darkBg, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '24px', overflowY: 'auto' }}>
      <BgOrbs />
      <div style={{ zIndex: 1, width: '100%', maxWidth: 380 }}>
        <div style={{ textAlign: 'center', marginBottom: 24 }}>
          <div style={{ fontSize: 48, marginBottom: 12 }}>🙏</div>
          <h1 style={{ fontFamily: 'var(--font-ui)', fontSize: 23, fontWeight: 700, color: '#F0EDE6', margin: '0 0 6px' }}>{t('Möchtest du weiterbeten?')}</h1>
          <p style={{ fontFamily: 'var(--font-ui)', fontSize: 14, color: 'rgba(240,237,230,0.55)', margin: 0 }}>{t('Wähle, wofür du als Nächstes beten möchtest.')}</p>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 16 }}>
          {CONTINUE_SOURCES.map(s => (
            <button
              key={s.key}
              onClick={() => pick(s.key)}
              disabled={!!loadingSource}
              style={{
                display: 'flex', alignItems: 'center', gap: 14, width: '100%', textAlign: 'left',
                background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.12)',
                borderRadius: 16, padding: '14px 16px', cursor: loadingSource ? 'default' : 'pointer',
                opacity: loadingSource && loadingSource !== s.key ? 0.5 : 1,
              }}
            >
              <span style={{ fontSize: 26, lineHeight: 1, flexShrink: 0 }}>{s.emoji}</span>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: 'block', fontFamily: 'var(--font-ui)', fontSize: 15, fontWeight: 700, color: '#F0EDE6' }}>
                  {s.label}
                </span>
                <span style={{ display: 'block', fontFamily: 'var(--font-ui)', fontSize: 12, color: 'rgba(240,237,230,0.5)' }}>
                  {s.desc}
                </span>
              </span>
              {loadingSource === s.key && (
                <span style={{ width: 18, height: 18, borderRadius: '50%', border: '2px solid rgba(212,168,83,0.3)', borderTopColor: '#D4A853', animation: 'spin 1s linear infinite', flexShrink: 0 }} />
              )}
            </button>
          ))}
        </div>

        {notice && (
          <p style={{ fontFamily: 'var(--font-ui)', fontSize: 13, color: 'rgba(230,126,34,0.85)', textAlign: 'center', margin: '0 0 16px' }}>
            {notice}
          </p>
        )}

        <button onClick={onSkip} disabled={!!loadingSource} style={{ width: '100%', padding: '14px 0', borderRadius: 50, border: '1.5px solid rgba(255,255,255,0.15)', backgroundColor: 'transparent', fontFamily: 'var(--font-ui)', fontSize: 14, fontWeight: 600, color: 'rgba(240,237,230,0.6)', cursor: loadingSource ? 'default' : 'pointer' }}>{t('Fertig')}</button>
      </div>
    </div>
  )
}

// ─── Main: GuidedPrayerMode ───────────────────────────────────
export default function GuidedPrayerMode({ items, listId, listName, goalId, dailyPrayerId, onClose }) {
  const [phase, setPhase] = useState('setup')
  const [goalMinutes, setGoalMinutes] = useState(0)
  const [excludeIds, setExcludeIds] = useState(() => (items || []).map(c => c?.request?.id).filter(Boolean))
  const lastTimerRef = useRef(60)
  const session = usePrayerSession()
  useHoldCelebration()

  useEffect(() => {
    if (session.isFinished && phase === 'session') {
      setPhase('continue')
    }
  }, [session.isFinished]) // eslint-disable-line react-hooks/exhaustive-deps

  function handleStart(timerSeconds, sessionGoalMinutes) {
    lastTimerRef.current = timerSeconds
    setGoalMinutes(sessionGoalMinutes || 0)
    session.startSession(items, listId, timerSeconds, { goalId, dailyPrayerId })
    setPhase('session')
  }

  function handleClose() {
    session.resetSession()
    onClose()
  }

  function handleRestart() {
    session.resetSession()
    setPhase('setup')
  }

  function handleSessionClose() {
    if (session.prayedCount > 0) {
      session.endSession()
      // isFinished → useEffect → setPhase('continue')
    } else {
      handleClose()
    }
  }

  // "Ja, weiterbeten" → neue Session mit zufälligen Anliegen anderer (ohne Ziel-Bindung)
  function handleContinue(extraCards) {
    setExcludeIds(prev => [...prev, ...extraCards.map(c => c?.request?.id).filter(Boolean)])
    setGoalMinutes(0)
    session.resetSession()
    session.startSession(extraCards, null, lastTimerRef.current, {})
    setPhase('session')
  }

  function handleSkipContinue() {
    setPhase('finished')
  }

  // Per Portal an body: der Gebetsmodus wird auch aus SwipePager-Seiten
  // (Home, Gebete) geöffnet – dort verschiebt der transformierte Track jedes
  // `position: fixed`-Vollbild um eine halbe Track-Breite aus dem Bild.
  let screen
  if (phase === 'setup') {
    screen = <SetupScreen items={items} onStart={handleStart} onClose={handleClose} />
  } else if (phase === 'session') {
    screen = <SessionScreen session={session} sessionGoalMinutes={goalMinutes} onClose={handleSessionClose} />
  } else if (phase === 'continue') {
    screen = <ContinueScreen excludeIds={excludeIds} onContinue={handleContinue} onSkip={handleSkipContinue} />
  } else {
    screen = <SummaryScreen summary={session.sessionSummary} onClose={handleClose} onRestart={handleRestart} />
  }
  return <BodyPortal>{screen}</BodyPortal>
}
