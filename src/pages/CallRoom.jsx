import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useGoBack } from '../hooks/useGoBack'
import { Track } from 'livekit-client'
import { Mic, MicOff, Video, VideoOff, PhoneOff, SwitchCamera, Users, MessageCircle, BookOpen, Maximize2, Minimize2, X, Crown, LayoutGrid, User, Send, Volume2, VolumeX, MoreVertical, Pin, PinOff, UserX, MicVocal, ChevronLeft, ChevronRight, ChevronUp, Check, Headphones, EarOff } from 'lucide-react'
import { useAuth } from '../hooks/useAuth'
import { supabase } from '../lib/supabase'
import { useT } from '../i18n'
import {
  useCallSession, getCallRoom, joinCall, leaveCall, toggleMic, toggleCam, toggleDeafen, listDevices, setDevice, getChosenDevice, isStudyLeader, setStudyLeaders, isRoomHost, leaveBreakout, setPassageOpen,
  getAudioPref, setParticipantAudio, muteParticipant, muteAllParticipants, kickParticipant, requestUnmute, acceptUnmute, dismissUnmuteAsk,
} from '../lib/callSession'
import { buildBibleLink } from '../lib/bibleLink'
import { useCallChat, setCallChatOpen } from '../lib/callChat'
import CallChatPanel from '../components/community/CallChatPanel'
import ResizeHandle from '../components/common/ResizeHandle'
import BreakoutPanel, { GROUP_COLORS } from '../components/community/BreakoutPanel'
import StudyPassagePanel from '../components/bible/StudyPassagePanel'
import { planTiles, TILE_ASPECT, TILE_GAP, PAGER_W } from '../lib/callLayout'
import SheetHandle from '../components/common/SheetHandle'

// Max. gleichzeitig abonnierte Videos (Rest: nur Audio + Namenskachel).
const MAX_VISIBLE_VIDEOS = 12

function initials(name = '') {
  return (name.trim().split(/\s+/).map(w => [...w][0]).slice(0, 2).join('') || '?').toUpperCase()
}

// Audio spielt callSession.js – hier nur das Video. Kacheln sind immer 16:9 (`box`), das Video wird nie beschnitten.
function Tile({ p, showVideo, onClick, onMenu, box, pinned }) {
  const videoRef = useRef(null)
  const camPub = p.getTrackPublication(Track.Source.Camera)
  const micPub = p.getTrackPublication(Track.Source.Microphone)
  const camTrack = showVideo && camPub?.track && !camPub.isMuted ? camPub.track : null

  useEffect(() => {
    const el = videoRef.current
    if (!el || !camTrack) return
    camTrack.attach(el)
    return () => { camTrack.detach(el) }
  }, [camTrack])

  const muted = !micPub || micPub.isMuted
  const ds = Math.max(36, Math.min(120, Math.round(box.h * 0.42))) // Avatar wächst mit der Kachel
  return (
    <div data-tile={p.identity} onClick={onClick} onContextMenu={onMenu ? e => { e.preventDefault(); onMenu() } : undefined} style={{
      position: 'relative', borderRadius: 14, overflow: 'hidden', background: '#243245', border: '1px solid #3a4b60', cursor: onClick ? 'pointer' : 'default',
      width: box.w, height: box.h, flexShrink: 0, boxSizing: 'border-box', outline: p.isSpeaking ? '3px solid #6FA8DC' : 'none', outlineOffset: -3,
      display: 'flex', alignItems: 'center', justifyContent: 'center',
    }}>
      {camTrack
        ? <video ref={videoRef} autoPlay playsInline muted style={{ width: '100%', height: '100%', objectFit: 'contain', transform: p.isLocal ? 'scaleX(-1)' : 'none' }} />
        : <div style={{ width: ds, height: ds, borderRadius: ds, background: '#3A5F8A', color: '#fff', fontWeight: 700, fontSize: Math.round(ds * 0.36), display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{initials(p.name || p.identity)}</div>}
      {onMenu && (
        <button aria-label="Menü" onClick={e => { e.stopPropagation(); onMenu() }}
          style={{ position: 'absolute', top: 6, right: 6, width: 28, height: 28, borderRadius: 14, border: 'none', cursor: 'pointer', background: 'rgba(0,0,0,.45)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><MoreVertical size={16} /></button>
      )}
      {pinned && <Pin size={14} style={{ position: 'absolute', top: 10, left: 10 }} />}
      <div style={{ position: 'absolute', left: 8, bottom: 8, right: 8, display: 'flex', alignItems: 'center', gap: 6, color: '#fff', fontSize: box.w < 170 ? 11 : 12, textShadow: '0 1px 3px rgba(0,0,0,.7)' }}>
        {muted && <MicOff size={14} />}
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name || p.identity}{p.isLocal ? ' (Du)' : ''}</span>
      </div>
    </div>
  )
}

export default function CallRoom() {
  const { roomId } = useParams()
  const navigate = useNavigate()
  const goBack = useGoBack('/bible')
  const { user } = useAuth()
  const { t } = useT()
  const s = useCallSession()
  const [showList, setShowList] = useState(false)
  // Offen/zu liegt im Store: ein Tipp auf das Chat-Pop-up öffnet den Chat von überall.
  const callChat = useCallChat()
  const showChat = callChat.open && callChat.roomId === roomId
  const setShowChat = open => setCallChatOpen(roomId, open)
  const chatUnread = callChat.roomId === roomId ? callChat.unread : 0
  const [showBreak, setShowBreak] = useState(false)
  const [person, setPerson] = useState(null)
  const [pinned, setPinned] = useState(null) // Discord-Stil: angeklickte Person groß
  const [gridEl, setGridEl] = useState(null)
  const [gridBox, setGridBox] = useState({ w: 0, h: 0 })
  useEffect(() => {
    if (!gridEl) return
    const upd = r => setGridBox(prev => (Math.abs(prev.w - r.width) < 1 && Math.abs(prev.h - r.height) < 1 ? prev : { w: r.width, h: r.height }))
    const ro = new ResizeObserver(([e]) => upd(e.contentRect)) // contentRect = ohne Padding
    ro.observe(gridEl)
    return () => ro.disconnect()
  }, [gridEl])
  const [wide, setWide] = useState(() => typeof window !== 'undefined' && window.innerWidth >= 900)
  const [narrow, setNarrow] = useState(() => typeof window !== 'undefined' && window.innerWidth < 420)
  const [portrait, setPortrait] = useState(() => typeof window !== 'undefined' && window.innerHeight > window.innerWidth)
  const [page, setPage] = useState(0)
  const swipeX = useRef(null)
  useEffect(() => {
    const f = () => { setWide(window.innerWidth >= 900); setNarrow(window.innerWidth < 420); setPortrait(window.innerHeight > window.innerWidth) }
    window.addEventListener('resize', f)
    return () => window.removeEventListener('resize', f)
  }, [])
  const [chatH, setChatH] = useState(0.62)
  const [passH, setPassH] = useState(0.56)
  const [bibleOpen, setBibleOpen] = useState(false) // Bibel-Fenster unten (Tabs)
  const startedRef = useRef(false)

  useEffect(() => { joinCall(roomId) }, [roomId])
  // Verbindung wurde (z. B. durch Auflegen in der Mini-Leiste) beendet → zurück.
  useEffect(() => {
    if (s.status !== 'idle') startedRef.current = true
    else if (startedRef.current && !s.error) goBack()
  }, [s.status, s.error, goBack])

  const room = getCallRoom()
  const connected = s.status === 'connected' && room && s.roomId === roomId
  const allParticipants = connected ? [room.localParticipant, ...room.remoteParticipants.values()] : []
  // Hauptraum zeigt nur, wer nicht in eine Gruppe eingeteilt ist; die Gruppen stehen separat darunter.
  const assigned = new Set((s.breakout?.groups || []).flatMap(g => g.members))
  const participants = s.breakout && !s.myGroup ? allParticipants.filter(p => !assigned.has(p.identity)) : allParticipants
  const mic = connected && room.localParticipant.isMicrophoneEnabled
  const cam = connected && room.localParticipant.isCameraEnabled

  // Sprecheransicht (wie bei Zoom): standardmäßig aus = alle Kacheln gleich groß, feste Reihenfolge.
  // Eingeschaltet wird erst groß, wer ≥ 3 s am Stück spricht (Husten o. Ä. zählt nicht);
  // danach kurze Nachlaufzeit gegen Flackern.
  const SPEAK_MS = 3000
  const GAP_MS = 1000 // kurze Sprechpausen unterbrechen das Dauerreden nicht
  const HOLD_MS = 1500
  const [speakerView, setSpeakerView] = useState(() => { try { return localStorage.getItem('oikos-speaker-view') === '1' } catch { return false } })
  const toggleSpeakerView = () => setSpeakerView(v => { const n = !v; try { localStorage.setItem('oikos-speaker-view', n ? '1' : '0') } catch { /* ignorieren */ } return n })
  const speakerRef = useRef(null)
  const speakAtRef = useRef(0)
  const speakInfoRef = useRef(new Map()) // identity -> { start, last }
  const [, setTick] = useState(0)
  const now = Date.now()
  for (const p of participants) {
    if (!p.isSpeaking) continue
    const inf = speakInfoRef.current.get(p.identity)
    if (!inf || now - inf.last > GAP_MS) speakInfoRef.current.set(p.identity, { start: now, last: now })
    else inf.last = now
  }
  // Reihenfolge bleibt stabil (nichts springt), nur wer die Kamera an hat kommt nach vorn.
  const ordered0 = useMemo(() => {
    const score = p => (p.isCameraEnabled ? 2 : 0) + (p.isLocal ? 1 : 0)
    return [...participants].sort((a, b) => score(b) - score(a))
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [participants.map(p => `${p.identity}:${p.isCameraEnabled}`).join('|')])
  const eligible = speakerView
    ? participants.filter(p => { const i = speakInfoRef.current.get(p.identity); return i && now - i.last <= GAP_MS && i.last - i.start >= SPEAK_MS - 50 })
    : []
  const talking = eligible.find(p => p.identity === speakerRef.current)
    || eligible.sort((a, b) => speakInfoRef.current.get(a.identity).start - speakInfoRef.current.get(b.identity).start)[0] || null
  if (talking) { speakerRef.current = talking.identity; speakAtRef.current = now }
  const holding = speakerView && !talking && speakerRef.current && now - speakAtRef.current < HOLD_MS
  const pinnedP = pinned ? participants.find(p => p.identity === pinned) : null
  const main = participants.length > 1
    ? (pinnedP || (speakerView && (talking || holding) ? (participants.find(p => p.identity === speakerRef.current) || talking || null) : null))
    : null
  useEffect(() => {
    if (!speakerView) return
    const id = setInterval(() => setTick(x => x + 1), 500) // Dauerreden/Nachlauf auswerten
    return () => clearInterval(id)
  }, [speakerView])
  const ordered = main ? [main, ...ordered0.filter(p => p.identity !== main.identity)] : ordered0
  // Kachel-Plan: immer 16:9. Viel Platz (Bibel klein) = viele Personen, wenig Platz (Bibel groß) = weniger,
  // dafür klar erkennbar; der Rest per Blättern. Nur sichtbare Kacheln bekommen Video.
  const stageW = Math.max(gridBox.w, 1), stageH = Math.max(gridBox.h, 1)
  const plan = planTiles(ordered.length, stageW, stageH)
  const curPage = Math.min(page, plan.pages - 1)
  const thumbW = stageW < 600 ? 112 : 150
  const thumb = { w: thumbW, h: Math.floor(thumbW / TILE_ASPECT) }
  const mainH = Math.max(stageH - thumb.h - TILE_GAP - 4, 60)
  const mainW = Math.min(stageW, Math.floor(mainH * TILE_ASPECT))
  const mainBox = { w: mainW, h: Math.floor(mainW / TILE_ASPECT) }
  const shown = main ? ordered : ordered.slice(curPage * plan.per, curPage * plan.per + plan.per)
  const videoIds = new Set(shown.filter(p => p.isCameraEnabled).slice(0, MAX_VISIBLE_VIDEOS).map(p => p.identity))

  useEffect(() => {
    // Außerhalb des Limits Video abbestellen (spart Bandbreite/CPU), Audio bleibt.
    for (const p of room?.remoteParticipants?.values?.() || []) {
      const pub = p.getTrackPublication(Track.Source.Camera)
      if (pub) pub.setSubscribed(videoIds.has(p.identity))
    }
  })

  async function flipCam() {
    const pub = room?.localParticipant.getTrackPublication(Track.Source.Camera)
    const cur = pub?.track?.mediaStreamTrack?.getSettings?.().facingMode
    await pub?.videoTrack?.restartTrack({ facingMode: cur === 'environment' ? 'user' : 'environment' }).catch(() => {})
  }
  async function messagePerson(id) {
    try {
      const { data: convId, error } = await supabase.rpc('start_direct_chat', { other_user_id: id })
      if (error) throw error
      setPerson(null)
      navigate(`/chat/${convId}`)
    } catch (e) {
      const m = e?.message || ''
      alert(m.includes('dm_restricted') ? t('Diese Person nimmt Nachrichten nur von Geschwistern an') : m.includes('user_blocked') ? t('Chat nicht möglich') : t('Fehler beim Öffnen des Chats'))
    }
  }
  async function hangUp() { await leaveCall(); goBack() }

  const isLeader = connected && isStudyLeader(s.meta, user?.id)
  const isHost = connected && isRoomHost(s.meta, user?.id)
  const passage = s.passage
  const isStudy = !!s.meta?.isStudy
  const sharedVisible = !!(passage && s.passageOpen !== false)
  // Neue/geteilte Stelle öffnet das Fenster; blendet die Leitung die Stelle aus, schließt es bei den Teilnehmern.
  useEffect(() => { if (connected && isStudy && sharedVisible) setBibleOpen(true) }, [connected, isStudy, sharedVisible, passage?.seq])
  // Blendet die Leitung die Stelle aus, fragt es die Teilnehmer: Bibel schließen oder für sich offen lassen
  const [hideNotice, setHideNotice] = useState(false)
  const wasOpen = useRef(true)
  const bibleOpenRef = useRef(false)
  bibleOpenRef.current = bibleOpen
  useEffect(() => {
    const was = wasOpen.current
    wasOpen.current = s.passageOpen !== false
    if (isLeader) return
    if (s.passageOpen === false && was && bibleOpenRef.current) setHideNotice(true)
    if (s.passageOpen !== false) setHideNotice(false)
  }, [s.passageOpen, isLeader])
  const panelShown = connected && isStudy && bibleOpen
  const [devMenu, setDevMenu] = useState(null) // { kind, items }
  async function openDevMenu(kind) {
    if (devMenu?.kind === kind) { setDevMenu(null); return }
    setDevMenu({ kind, items: null })
    setDevMenu({ kind, items: await listDevices(kind) })
  }
  const split = (kind, main) => (
    <div style={{ position: 'relative', flexShrink: 0 }}>
      {main}
      <button aria-label={t('Gerät wählen')} title={t('Gerät wählen')} onClick={() => openDevMenu(kind)} disabled={!connected}
        style={{ position: 'absolute', right: -4, top: -4, width: 24, height: 24, borderRadius: 12, border: '2px solid #0E151D', cursor: 'pointer', background: '#26323f', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0 }}>
        <ChevronUp size={14} />
      </button>
      {devMenu?.kind === kind && (
        <div style={{ position: 'absolute', bottom: 62, left: '50%', transform: 'translateX(-50%)', width: 280, maxWidth: '86vw', maxHeight: 260, overflowY: 'auto', background: '#1c2733', borderRadius: 12, padding: 6, boxShadow: '0 6px 24px rgba(0,0,0,.5)', zIndex: 20, textAlign: 'left' }}>
          {!devMenu.items ? <div style={{ padding: 10, fontSize: 13, opacity: .7 }}>…</div>
            : devMenu.items.length === 0 ? <div style={{ padding: 10, fontSize: 13, opacity: .7 }}>{t('Keine Geräte gefunden')}</div>
            : devMenu.items.map(d => (
              <button key={d.id} onClick={async () => { await setDevice(kind, d.id); setDevMenu(null) }}
                style={{ width: '100%', border: 'none', background: 'none', color: '#fff', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 8, padding: '8px 10px', borderRadius: 8, fontSize: 13, textAlign: 'left' }}>
                <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{d.label}</span>
                {(getChosenDevice(kind) || devMenu.items[0]?.id) === d.id && <Check size={14} />}
              </button>
            ))}
        </div>
      )}
    </div>
  )
  const btn = (on, danger) => ({
    width: narrow ? 40 : wide ? 52 : 46, height: narrow ? 40 : wide ? 52 : 46, borderRadius: 26, border: 'none', cursor: 'pointer', color: '#fff', flexShrink: 0,
    background: danger ? '#D64545' : on ? '#3A4A5C' : '#6B7785', display: 'flex', alignItems: 'center', justifyContent: 'center',
  })

  return (
    <div data-resize-parent style={{
      position: 'fixed', inset: 0, zIndex: 60, background: '#0E151D', color: '#fff', display: 'flex', flexDirection: 'column',
      paddingTop: 'env(safe-area-inset-top)',
    }}>
      <div style={{ padding: '12px 16px', display: 'flex', alignItems: 'center', gap: 8 }}>
        <span style={{ fontFamily: 'var(--font-ui)', fontWeight: 600, fontSize: 16, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.meta?.name || t('Raum')}</span>
        <button onClick={toggleSpeakerView} aria-pressed={speakerView}
          title={t('Sprecher automatisch groß zeigen, sobald jemand 3 Sekunden am Stück spricht')}
          style={{ background: speakerView ? '#3A5F8A' : '#26323f', border: 'none', borderRadius: 999, padding: '5px 10px', color: '#fff', cursor: 'pointer', display: 'flex', gap: 5, alignItems: 'center', fontSize: 12, whiteSpace: 'nowrap' }}>
          <MicVocal size={15} /> {t('Auto-Fokus')}: {speakerView ? t('An') : t('Aus')}
        </button>
        <button onClick={() => setShowList(v => !v)} style={{ background: 'none', border: 'none', color: '#fff', display: 'flex', gap: 4, alignItems: 'center', cursor: 'pointer' }}>
          <Users size={18} /> {allParticipants.length}
        </button>
      </div>

      {s.status === 'connecting' && <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{t('Verbinde …')}</div>}
      {s.status === 'idle' && s.error && (
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'center', justifyContent: 'center', padding: 24, textAlign: 'center' }}>
          <div>{t('Verbindung fehlgeschlagen')}</div>
          <div style={{ fontSize: 12, opacity: .6 }}>{s.error}</div>
          <button onClick={goBack} style={{ padding: '10px 20px', borderRadius: 999, border: 'none', background: 'var(--color-accent)', color: 'var(--color-on-accent)', fontWeight: 700, cursor: 'pointer' }}>{t('Zurück')}</button>
        </div>
      )}
      {connected && (
        <div data-resize-parent style={{ flex: 1, minHeight: 0, position: 'relative' }}>
          <div style={{ position: 'absolute', inset: 0, right: wide && showChat ? 360 : 0 }}>
          <div ref={setGridEl} style={{ height: '100%', padding: 12, boxSizing: 'border-box', position: 'relative' }}>
            {main ? (
              <div style={{ height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: TILE_GAP }}>
                <div style={{ flex: 1, minHeight: 0, width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Tile p={main} box={mainBox} pinned={pinned === main.identity} showVideo={videoIds.has(main.identity)} onClick={pinned ? () => setPinned(null) : () => setPinned(main.identity)} onMenu={main.isLocal ? undefined : () => setPerson(main)} />
                </div>
                <div style={{ display: 'flex', gap: 8, overflowX: 'auto', flexShrink: 0, maxWidth: '100%', paddingBottom: 2 }}>
                  {ordered.slice(1).map(p => (
                    <Tile key={p.identity} p={p} box={thumb} showVideo={videoIds.has(p.identity)} onClick={() => setPinned(p.identity)} onMenu={p.isLocal ? undefined : () => setPerson(p)} />
                  ))}
                </div>
              </div>
            ) : (() => {
              const go = d => setPage(Math.max(0, Math.min(plan.pages - 1, curPage + d)))
              const arrow = (side, d, off) => (
                <button aria-label={side} onClick={() => go(d)} disabled={off}
                  style={{ position: 'absolute', top: '50%', [side]: 6, transform: 'translateY(-50%)', width: 36, height: 36, borderRadius: 18, border: 'none', cursor: off ? 'default' : 'pointer', opacity: off ? .25 : stageW < 600 ? .85 : 1, background: '#26323f', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 2 }}>
                  {d < 0 ? <ChevronLeft size={20} /> : <ChevronRight size={20} />}
                </button>
              )
              const gridW = plan.cols * plan.tw + (plan.cols - 1) * TILE_GAP
              return (
                <div data-stage style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', touchAction: 'pan-y', boxSizing: 'border-box', paddingBottom: plan.paged ? 20 : 0 }}
                  onTouchStart={e => { swipeX.current = e.touches[0].clientX }}
                  onTouchEnd={e => { const dx = e.changedTouches[0].clientX - (swipeX.current ?? 0); swipeX.current = null; if (plan.paged && Math.abs(dx) > 50) go(dx < 0 ? 1 : -1) }}>
                  {plan.paged && arrow('left', -1, curPage === 0)}
                  <div style={{ width: gridW, display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: TILE_GAP }}>
                    {shown.map(p => <Tile key={p.identity} p={p} box={{ w: plan.tw, h: plan.th }} showVideo={videoIds.has(p.identity)} onClick={() => setPinned(p.identity)} onMenu={p.isLocal ? undefined : () => setPerson(p)} />)}
                  </div>
                  {plan.paged && arrow('right', 1, curPage >= plan.pages - 1)}
                  {plan.paged && <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, textAlign: 'center', fontSize: 11, opacity: .65 }}>{curPage + 1} / {plan.pages} · {ordered.length} {t('Personen')}</div>}
                </div>
              )
            })()}
          </div>
          </div>
          {showList && (
            <div style={{ position: 'absolute', top: 4, right: 12, background: '#1c2733', borderRadius: 12, padding: 12, minWidth: 260, maxHeight: '60%', overflowY: 'auto', boxShadow: '0 6px 24px rgba(0,0,0,.5)' }}>
              {isHost && allParticipants.length > 1 && (
                <button onClick={() => muteAllParticipants()} style={{ width: '100%', border: 'none', borderRadius: 10, padding: '8px 10px', marginBottom: 6, cursor: 'pointer', fontSize: 13, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, background: '#26323f', color: '#fff' }}><MicOff size={14} /> {t('Alle stummschalten')}</button>
              )}
              {isHost && allParticipants.length > 1 && (
                <button onClick={() => requestUnmute()} style={{ width: '100%', border: 'none', borderRadius: 10, padding: '8px 10px', marginBottom: 6, cursor: 'pointer', fontSize: 13, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, background: '#26323f', color: '#fff' }}><Mic size={14} /> {t('Alle bitten, Mikro einzuschalten')}</button>
              )}
              {allParticipants.map(p => {
                const pLeader = isStudyLeader(s.meta, p.identity)
                const primary = p.identity === s.meta?.leaderId
                const pref = getAudioPref(p.identity)
                const vol = pref.muted ? 0 : Math.round(pref.volume * 100)
                return (
                  <div key={p.identity} style={{ padding: '6px 0', fontSize: 14 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      {p.isMicrophoneEnabled ? <Mic size={14} /> : <MicOff size={14} opacity={.6} />}
                      <span style={{ flex: 1 }}>{p.name || p.identity}{p.isLocal ? ' (Du)' : ''}{pLeader ? ` · ${t('Leitung')}` : ''}</span>
                      {isHost && !p.isLocal && p.isMicrophoneEnabled && (
                        <button onClick={() => muteParticipant(p.identity)} aria-label={t('Stummschalten')} title={t('Stummschalten')}
                          style={{ border: 'none', borderRadius: 999, padding: '4px 8px', cursor: 'pointer', fontSize: 11, display: 'flex', alignItems: 'center', gap: 4, background: '#26323f', color: '#fff' }}
                        ><MicOff size={12} /> {t('Stumm')}</button>
                      )}
                      {isHost && !p.isLocal && !p.isMicrophoneEnabled && (
                        <button onClick={() => requestUnmute([p.identity])} aria-label={t('Bitten, das Mikro einzuschalten')} title={t('Bitten, das Mikro einzuschalten')}
                          style={{ border: 'none', borderRadius: 999, padding: '4px 8px', cursor: 'pointer', fontSize: 11, display: 'flex', alignItems: 'center', gap: 4, background: '#26323f', color: '#fff' }}
                        ><Mic size={12} /> {t('Bitten')}</button>
                      )}
                      {isLeader && !primary && (
                        <button
                          onClick={() => setStudyLeaders(pLeader ? (s.meta.leaderIds || []).filter(id => id !== p.identity) : [...(s.meta.leaderIds || []), p.identity])}
                          aria-label={pLeader ? t('Leitung entziehen') : t('Zur Leitung machen')}
                          title={pLeader ? t('Leitung entziehen') : t('Zur Leitung machen')}
                          style={{ border: 'none', borderRadius: 999, padding: '4px 8px', cursor: 'pointer', fontSize: 11, display: 'flex', alignItems: 'center', gap: 4, background: pLeader ? '#3A5F8A' : '#26323f', color: '#fff' }}
                        ><Crown size={12} /> {pLeader ? t('Entziehen') : t('Leitung')}</button>
                      )}
                    </div>
                    {!p.isLocal && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4, paddingLeft: 22 }}>
                        <button onClick={() => setParticipantAudio(p.identity, { muted: !pref.muted })}
                          aria-label={pref.muted ? t('Für mich einschalten') : t('Für mich stummschalten')}
                          title={pref.muted ? t('Für mich einschalten') : t('Für mich stummschalten')}
                          style={{ border: 'none', background: 'none', color: pref.muted ? '#e07a7a' : '#fff', cursor: 'pointer', padding: 0, display: 'flex' }}
                        >{pref.muted || vol === 0 ? <VolumeX size={16} /> : <Volume2 size={16} />}</button>
                        <input type="range" min={0} max={200} step={5} value={vol} aria-label={t('Lautstärke')}
                          onChange={e => setParticipantAudio(p.identity, { volume: +e.target.value / 100, muted: false })}
                          style={{ flex: 1, minWidth: 80 }} />
                        <span style={{ fontSize: 11, opacity: .7, width: 32, textAlign: 'right' }}>{vol}%</span>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
          {showChat && (
            <div data-resize-panel style={wide
              ? { position: 'absolute', top: 0, right: 0, bottom: 0, width: 360, display: 'flex', flexDirection: 'column', background: '#0E151D', borderLeft: '1px solid #26323f' }
              : { position: 'absolute', left: 0, right: 0, bottom: 0, height: `${(chatH * 100).toFixed(2)}%`, display: 'flex', flexDirection: 'column', background: '#0E151D', borderTop: '1px solid #26323f', borderRadius: chatH > 0.97 ? 0 : '16px 16px 0 0', boxShadow: '0 -8px 24px rgba(0,0,0,.4)' }}>
              {!wide && <ResizeHandle onHeight={setChatH} min={0.15} max={1} />}
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '0 12px 4px 16px', flexShrink: 0 }}>
                <span style={{ flex: 1, fontWeight: 600, fontSize: 15 }}>{t('Chat')}</span>
                {!wide && <button aria-label={chatH > 0.9 ? t('Verkleinern') : t('Vergrößern')} onClick={() => setChatH(h => h > 0.9 ? 0.62 : 1)} style={{ width: 34, height: 34, borderRadius: 17, border: 'none', cursor: 'pointer', background: '#26323f', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{chatH > 0.9 ? <Minimize2 size={16} /> : <Maximize2 size={16} />}</button>}
                <button aria-label={t('Schließen')} onClick={() => { setShowChat(false) }} style={{ width: 34, height: 34, borderRadius: 17, border: 'none', cursor: 'pointer', background: '#26323f', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><X size={16} /></button>
              </div>
              <div style={{ flex: 1, minHeight: 0 }}><CallChatPanel roomId={roomId} /></div>
            </div>
          )}
        </div>
      )}

      {panelShown && (
        <StudyPassagePanel roomId={roomId} passage={passage} sharedVisible={sharedVisible} isLeader={isLeader} follow={s.follow} verseSync={s.verseSync} syncedView={s.syncedView}
          height={passH} maxBottom={portrait ? 320 : window.innerHeight < 600 ? 260 : 350} onHeight={setPassH} onClose={() => setBibleOpen(false)}
          onExpand={pos => navigate(buildBibleLink(pos || passage))} />
      )}

      {connected && s.breakout && !s.myGroup && (
        <div style={{ flexShrink: 0, display: 'flex', gap: 8, overflowX: 'auto', padding: '8px 16px', background: '#16212c', borderTop: '1px solid #26323f' }}>
          {s.breakout.groups.filter(g => g.members.length > 0).map(g => {
            const c = GROUP_COLORS[(Number(g.id.slice(1)) - 1) % GROUP_COLORS.length]
            return (
              <div key={g.id} style={{ flexShrink: 0, fontSize: 12, padding: '5px 11px', borderRadius: 999, background: '#26323f', borderLeft: `3px solid ${c}`, color: '#fff', whiteSpace: 'nowrap' }}>
                <b style={{ color: c }}>{t('Gruppe')} {Number(g.id.slice(1))}:</b>{' '}
                {g.members.map(id => allParticipants.find(p => p.identity === id)?.name || '…').join(', ')}
              </div>
            )
          })}
        </div>
      )}
      {s.myGroup && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 16px', background: '#3A5F8A', fontSize: 13 }}>
          <span style={{ flex: 1 }}>{t('Gruppe')} {Number(String(s.myGroup).slice(1))}</span>
          <button onClick={() => leaveBreakout()} style={{ border: 'none', borderRadius: 999, padding: '4px 10px', cursor: 'pointer', background: '#0E151D', color: '#fff', fontSize: 12 }}>{t('Zurück zum Hauptraum')}</button>
        </div>
      )}
      {person && (() => {
        const pr = getAudioPref(person.identity)
        const pv = pr.muted ? 0 : Math.round(pr.volume * 100)
        const row = (extra) => ({ width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: 12, border: 'none', borderRadius: 12, background: '#26323f', color: '#fff', cursor: 'pointer', fontSize: 15, marginBottom: 8, ...extra })
        const live = room?.remoteParticipants?.get?.(person.identity) || person
        const canKick = isHost && person.identity !== s.meta?.leaderId && person.identity !== s.meta?.hostId
        return (
          <div onClick={() => setPerson(null)} style={{ position: 'fixed', inset: 0, zIndex: 70, background: 'rgba(0,0,0,.5)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
            <div onClick={e => e.stopPropagation()} style={{ width: '100%', maxWidth: 480, maxHeight: '85%', overflowY: 'auto', background: '#1c2733', borderRadius: '16px 16px 0 0', padding: '16px 16px calc(16px + env(safe-area-inset-bottom))' }}>
              <SheetHandle onClose={() => setPerson(null)} margin="-4px auto 12px" color="rgba(255,255,255,0.3)" />
              <div style={{ fontWeight: 600, fontSize: 16, marginBottom: 12 }}>{person.name || person.identity}</div>
              <div style={{ ...row({ cursor: 'default' }), flexDirection: 'column', alignItems: 'stretch', gap: 6 }}>
                <div style={{ fontSize: 12, opacity: .7 }}>{t('Lautstärke (nur für dich)')}</div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <button onClick={() => setParticipantAudio(person.identity, { muted: !pr.muted })} aria-label={pr.muted ? t('Für mich einschalten') : t('Für mich stummschalten')}
                    style={{ border: 'none', background: 'none', color: pr.muted ? '#e07a7a' : '#fff', cursor: 'pointer', padding: 0, display: 'flex' }}>{pv === 0 ? <VolumeX size={20} /> : <Volume2 size={20} />}</button>
                  <input type="range" min={0} max={200} step={5} value={pv} aria-label={t('Lautstärke')} style={{ flex: 1 }}
                    onChange={e => setParticipantAudio(person.identity, { volume: +e.target.value / 100, muted: false })} />
                  <span style={{ fontSize: 12, width: 38, textAlign: 'right' }}>{pv}%</span>
                </div>
              </div>
              <button onClick={() => { setPinned(pinned === person.identity ? null : person.identity); setPerson(null) }} style={row()}>
                {pinned === person.identity ? <PinOff size={18} /> : <Pin size={18} />} {pinned === person.identity ? t('Nicht mehr groß zeigen') : t('Groß zeigen')}
              </button>
              <button onClick={() => { const id = person.identity; setPerson(null); navigate(`/user/${id}`) }} style={row()}><User size={18} /> {t('Profil anzeigen')}</button>
              <button onClick={() => messagePerson(person.identity)} style={row({ background: 'var(--color-accent)', color: 'var(--color-on-accent)' })}><Send size={18} /> {t('Nachricht schreiben')}</button>
              {isHost && (
                <>
                  <div style={{ fontSize: 12, opacity: .6, margin: '8px 0 6px' }}>{t('Leitung')}</div>
                  {live.isMicrophoneEnabled
                    ? <button onClick={() => { muteParticipant(person.identity); setPerson(null) }} style={row()}><MicOff size={18} /> {t('Stummschalten (für alle)')}</button>
                    : <button onClick={() => { requestUnmute([person.identity]); setPerson(null) }} style={row()}><Mic size={18} /> {t('Bitten, das Mikro einzuschalten')}</button>}
                  {canKick && (
                    <button onClick={() => { if (window.confirm(t('Person aus dem Anruf entfernen?'))) { kickParticipant(person.identity); setPerson(null) } }} style={row({ background: '#5a2a2a' })}><UserX size={18} /> {t('Aus dem Anruf entfernen')}</button>
                  )}
                </>
              )}
            </div>
          </div>
        )
      })()}
      {showBreak && connected && <BreakoutPanel breakout={s.breakout} myGroup={s.myGroup} onClose={() => setShowBreak(false)} />}

      {hideNotice && !isLeader && (
        <div role="dialog" aria-modal="true" style={{ position: 'fixed', inset: 0, zIndex: 90, background: 'rgba(0,0,0,.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
          <div style={{ width: '100%', maxWidth: 360, borderRadius: 18, background: '#16212c', border: '1px solid #26323f', padding: 20, color: '#fff', boxShadow: '0 12px 40px rgba(0,0,0,.5)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 16, fontWeight: 700 }}><BookOpen size={18} /> {t('Keine Bibelstelle mehr geteilt')}</div>
            <p style={{ margin: '10px 0 16px', fontSize: 14, lineHeight: 1.45, color: '#C9D3DD' }}>{t('Die Leitung teilt keine Bibelstelle mehr. Möchtest du die Bibel schließen oder für dich selbst offen lassen?')}</p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <button onClick={() => { setBibleOpen(false); setHideNotice(false) }} style={{ border: 'none', borderRadius: 12, padding: '11px 14px', cursor: 'pointer', background: '#fff', color: '#0E151D', fontWeight: 700, fontSize: 14 }}>{t('Bibel schließen')}</button>
              <button onClick={() => setHideNotice(false)} style={{ border: '1px solid #3A4A5C', borderRadius: 12, padding: '11px 14px', cursor: 'pointer', background: 'transparent', color: '#fff', fontWeight: 600, fontSize: 14 }}>{t('Für mich offen lassen')}</button>
            </div>
          </div>
        </div>
      )}

      {connected && s.unmuteAsk && (
        <div style={{ margin: '0 16px 8px', padding: '10px 12px', borderRadius: 12, background: '#3A5F8A', display: 'flex', alignItems: 'center', gap: 10, fontSize: 14 }}>
          <span style={{ flex: 1 }}>{t('Die Leitung bittet dich, dein Mikrofon einzuschalten.')}</span>
          <button onClick={acceptUnmute} style={{ border: 'none', borderRadius: 999, padding: '6px 12px', cursor: 'pointer', background: '#fff', color: '#0E151D', fontWeight: 600 }}>{t('Einschalten')}</button>
          <button onClick={dismissUnmuteAsk} aria-label={t('Schließen')} style={{ border: 'none', background: 'none', color: '#fff', cursor: 'pointer', display: 'flex' }}><X size={16} /></button>
        </div>
      )}

      <div style={{ padding: '10px 12px calc(14px + env(safe-area-inset-bottom))', display: 'flex', justifyContent: 'center', flexWrap: 'wrap', gap: wide ? 12 : narrow ? 6 : 8, flexShrink: 0 }}>
        {split('audioinput', <button aria-label="Mikrofon" onClick={toggleMic} disabled={!connected} style={btn(mic)}>{mic ? <Mic size={22} /> : <MicOff size={22} />}</button>)}
        {split('audiooutput', <button aria-label={t('Kopfhörer stumm')} title={s.deafened ? t('Ton wieder einschalten') : t('Alles stummschalten (Kopfhörer)')} onClick={toggleDeafen} disabled={!connected} style={btn(!s.deafened, s.deafened)}>{s.deafened ? <EarOff size={22} /> : <Headphones size={22} />}</button>)}
        {split('videoinput', <button aria-label="Kamera" onClick={toggleCam} disabled={!connected} style={btn(cam)}>{cam ? <Video size={22} /> : <VideoOff size={22} />}</button>)}
        {cam && <button aria-label="Kamera wechseln" onClick={flipCam} style={btn(true)}><SwitchCamera size={22} /></button>}
        {connected && isRoomHost(s.meta, user?.id) && <button aria-label={t('Gruppenräume')} onClick={() => setShowBreak(v => !v)} style={btn(showBreak)}><LayoutGrid size={22} /></button>}
        {connected && isStudy && <button aria-label={t('Bibel')} title={t('Bibel öffnen/schließen')} onClick={() => setBibleOpen(v => !v)} style={btn(bibleOpen)}><BookOpen size={22} /></button>}
        <button aria-label={chatUnread > 0 ? `Chat (${chatUnread})` : 'Chat'} onClick={() => setShowChat(!showChat)} disabled={!connected} style={{ ...btn(showChat), position: 'relative' }}>
          <MessageCircle size={22} />
          {chatUnread > 0 && !showChat && (
            <span style={{ position: 'absolute', top: -3, right: -3, minWidth: 20, height: 20, padding: '0 5px', boxSizing: 'border-box', borderRadius: 10, background: '#D64545', border: '2px solid #0E151D', color: '#fff', fontSize: 11, fontWeight: 700, lineHeight: '16px', textAlign: 'center' }}>{chatUnread > 9 ? '9+' : chatUnread}</span>
          )}
        </button>
        <button aria-label="Auflegen" onClick={hangUp} style={btn(true, true)}><PhoneOff size={22} /></button>
      </div>
    </div>
  )
}
