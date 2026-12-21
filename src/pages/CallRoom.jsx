import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Track } from 'livekit-client'
import { Mic, MicOff, Video, VideoOff, PhoneOff, SwitchCamera, Users, MessageCircle, BookOpen, Maximize2, Minimize2, X, Crown, LayoutGrid, Eye, EyeOff, User, Send, Volume2, VolumeX } from 'lucide-react'
import { useAuth } from '../hooks/useAuth'
import { supabase } from '../lib/supabase'
import { useT } from '../i18n'
import {
  useCallSession, getCallRoom, joinCall, leaveCall, toggleMic, toggleCam, isStudyLeader, setStudyLeaders, isRoomHost, leaveBreakout, setPassageOpen,
  getAudioPref, setParticipantAudio, muteParticipant, muteAllParticipants,
} from '../lib/callSession'
import { buildBibleLink } from '../lib/bibleLink'
import CallChatPanel from '../components/community/CallChatPanel'
import StudyLeaderControls from '../components/bible/StudyLeaderControls'
import ResizeHandle from '../components/common/ResizeHandle'
import BreakoutPanel, { GROUP_COLORS } from '../components/community/BreakoutPanel'
import StudyPassagePanel from '../components/bible/StudyPassagePanel'

// Max. gleichzeitig abonnierte Videos (Rest: nur Audio + Namenskachel).
const MAX_VISIBLE_VIDEOS = 6

function initials(name = '') {
  return (name.trim().split(/\s+/).map(w => [...w][0]).slice(0, 2).join('') || '?').toUpperCase()
}

// Audio spielt callSession.js – hier nur das Video.
function Tile({ p, showVideo, onClick, big }) {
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
  return (
    <div onClick={onClick} style={{
      position: 'relative', borderRadius: 16, overflow: 'hidden', background: '#243245', border: '1px solid #3a4b60', minHeight: big ? 0 : 120, cursor: onClick ? 'pointer' : 'default',
      ...(big ? { width: '100%', height: '100%' } : { aspectRatio: '4 / 3' }), outline: p.isSpeaking ? '3px solid #6FA8DC' : 'none',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
    }}>
      {camTrack
        ? <video ref={videoRef} autoPlay playsInline muted style={{ width: '100%', height: '100%', objectFit: big ? 'contain' : 'cover', transform: p.isLocal ? 'scaleX(-1)' : 'none' }} />
        : <div style={{ width: big ? 110 : 64, height: big ? 110 : 64, borderRadius: 60, background: '#3A5F8A', color: '#fff', fontWeight: 700, fontSize: big ? 38 : 22, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{initials(p.name || p.identity)}</div>}
      <div style={{ position: 'absolute', left: 8, bottom: 8, right: 8, display: 'flex', alignItems: 'center', gap: 6, color: '#fff', fontSize: 12, textShadow: '0 1px 3px rgba(0,0,0,.7)' }}>
        {muted && <MicOff size={14} />}
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name || p.identity}{p.isLocal ? ' (Du)' : ''}</span>
      </div>
    </div>
  )
}

export default function CallRoom() {
  const { roomId } = useParams()
  const navigate = useNavigate()
  const { user } = useAuth()
  const { t } = useT()
  const s = useCallSession()
  const [showList, setShowList] = useState(false)
  const [showChat, setShowChat] = useState(false)
  const [showBreak, setShowBreak] = useState(false)
  const [person, setPerson] = useState(null)
  const [chatH, setChatH] = useState(0.62)
  const [passH, setPassH] = useState(0.56)
  const [hiddenSeq, setHiddenSeq] = useState(null) // Stelle (seq) vom Nutzer geschlossen
  const startedRef = useRef(false)

  useEffect(() => { joinCall(roomId) }, [roomId])
  // Verbindung wurde (z. B. durch Auflegen in der Mini-Leiste) beendet → zurück.
  useEffect(() => {
    if (s.status !== 'idle') startedRef.current = true
    else if (startedRef.current && !s.error) navigate(-1)
  }, [s.status, s.error, navigate])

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
  const HOLD_MS = 1500
  const [speakerView, setSpeakerView] = useState(() => { try { return localStorage.getItem('oikos-speaker-view') === '1' } catch { return false } })
  const toggleSpeakerView = () => setSpeakerView(v => { const n = !v; try { localStorage.setItem('oikos-speaker-view', n ? '1' : '0') } catch { /* ignorieren */ } return n })
  const speakerRef = useRef(null)
  const speakAtRef = useRef(0)
  const speakStartRef = useRef(new Map()) // identity -> Beginn des aktuellen Dauerredens
  const [, setTick] = useState(0)
  const now = Date.now()
  for (const p of participants) {
    if (p.isSpeaking) { if (!speakStartRef.current.has(p.identity)) speakStartRef.current.set(p.identity, now) }
    else speakStartRef.current.delete(p.identity)
  }
  const ordered0 = useMemo(() => {
    if (!speakerView) return [...participants]
    const score = p => (p.isSpeaking ? 4 : 0) + (p.isCameraEnabled ? 2 : 0) + (p.isLocal ? 1 : 0)
    return [...participants].sort((a, b) => score(b) - score(a) || (b.lastSpokeAt || 0) - (a.lastSpokeAt || 0))
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [speakerView, participants.map(p => `${p.identity}:${p.isSpeaking}:${p.isCameraEnabled}`).join('|')])
  const longTalker = speakerView
    ? participants.filter(p => p.isSpeaking && now - (speakStartRef.current.get(p.identity) || now) >= SPEAK_MS)
      .sort((a, b) => (speakStartRef.current.get(a.identity) - speakStartRef.current.get(b.identity)))[0]
    : null
  const talking = longTalker && (participants.find(p => p.identity === speakerRef.current && p.isSpeaking && now - speakStartRef.current.get(p.identity) >= SPEAK_MS) || longTalker)
  if (talking) { speakerRef.current = talking.identity; speakAtRef.current = now }
  const holding = speakerView && !talking && speakerRef.current && now - speakAtRef.current < HOLD_MS
  const main = speakerView && participants.length > 1 && (talking || holding)
    ? (participants.find(p => p.identity === speakerRef.current) || talking || null)
    : null
  useEffect(() => {
    if (!speakerView) return
    // Neu rendern, sobald jemand die 3 s erreicht bzw. die Nachlaufzeit endet.
    let rest = Infinity
    for (const p of participants) {
      const st = speakStartRef.current.get(p.identity)
      if (p.isSpeaking && st && Date.now() - st < SPEAK_MS) rest = Math.min(rest, SPEAK_MS - (Date.now() - st))
    }
    if (!talking && speakerRef.current) rest = Math.min(rest, HOLD_MS - (Date.now() - speakAtRef.current))
    if (!Number.isFinite(rest) || rest < 0) return
    const id = setTimeout(() => setTick(x => x + 1), rest + 50)
    return () => clearTimeout(id)
  })
  const ordered = main ? [main, ...ordered0.filter(p => p.identity !== main.identity)] : ordered0
  const videoIds = new Set(ordered.filter(p => p.isCameraEnabled).slice(0, MAX_VISIBLE_VIDEOS).map(p => p.identity))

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
  async function hangUp() { await leaveCall(); navigate(-1) }

  const isLeader = connected && isStudyLeader(s.meta, user?.id)
  const isHost = connected && isRoomHost(s.meta, user?.id)
  const passage = s.passage
  const btn = (on, danger) => ({
    width: 52, height: 52, borderRadius: 26, border: 'none', cursor: 'pointer', color: '#fff', flexShrink: 0,
    background: danger ? '#D64545' : on ? '#3A4A5C' : '#6B7785', display: 'flex', alignItems: 'center', justifyContent: 'center',
  })

  return (
    <div data-resize-parent style={{
      position: 'fixed', inset: 0, zIndex: 60, background: '#0E151D', color: '#fff', display: 'flex', flexDirection: 'column',
      paddingTop: 'env(safe-area-inset-top)',
    }}>
      <div style={{ padding: '12px 16px', display: 'flex', alignItems: 'center', gap: 8 }}>
        <span style={{ fontFamily: 'Lora, serif', fontWeight: 600, fontSize: 16, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.meta?.name || t('Raum')}</span>
        {s.meta?.isStudy && passage && s.passageOpen !== false && hiddenSeq === passage.seq && (
          <button aria-label={t('Aktuelle Stelle')} onClick={() => setHiddenSeq(null)} style={{ background: 'none', border: 'none', color: '#fff', cursor: 'pointer', display: 'flex' }}><BookOpen size={18} /></button>
        )}
        {s.meta?.isStudy && isLeader && (
          <button aria-label={s.passageOpen ? t('Stelle für alle ausblenden') : t('Stelle für alle einblenden')} title={s.passageOpen ? t('Stelle für alle ausblenden') : t('Stelle für alle einblenden')}
            onClick={() => setPassageOpen(!s.passageOpen)} style={{ background: 'none', border: 'none', color: '#fff', cursor: 'pointer', display: 'flex', gap: 4, alignItems: 'center', fontSize: 12 }}>
            {s.passageOpen ? <Eye size={18} /> : <EyeOff size={18} />}
          </button>
        )}
        <button onClick={toggleSpeakerView} aria-pressed={speakerView}
          aria-label={t('Sprecheransicht')} title={speakerView ? t('Sprecheransicht aus') : t('Sprecheransicht: Sprecher groß zeigen')}
          style={{ background: speakerView ? '#3A5F8A' : 'none', border: 'none', borderRadius: 999, padding: '5px 8px', color: '#fff', cursor: 'pointer', display: 'flex', gap: 4, alignItems: 'center', fontSize: 12 }}>
          <Maximize2 size={16} /> {t('Sprecher')}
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
          <button onClick={() => navigate(-1)} style={{ padding: '10px 20px', borderRadius: 12, border: 'none', background: '#3A5F8A', color: '#fff', cursor: 'pointer' }}>{t('Zurück')}</button>
        </div>
      )}
      {connected && (
        <div data-resize-parent style={{ flex: 1, minHeight: 0, position: 'relative' }}>
          {main ? (
            <div style={{ height: '100%', display: 'flex', flexDirection: 'column', gap: 10, padding: 12 }}>
              <div style={{ flex: 1, minHeight: 0 }}>
                <Tile p={main} big showVideo={videoIds.has(main.identity)} onClick={main.isLocal ? undefined : () => setPerson(main)} />
              </div>
              <div style={{ display: 'flex', gap: 8, overflowX: 'auto', flexShrink: 0, paddingBottom: 2 }}>
                {ordered.slice(1).map(p => (
                  <div key={p.identity} style={{ width: 120, flexShrink: 0 }}>
                    <Tile p={p} showVideo={videoIds.has(p.identity)} onClick={p.isLocal ? undefined : () => setPerson(p)} />
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div style={{ height: '100%', overflowY: 'auto', padding: 12 }}>
              <div style={{ margin: '0 auto', maxWidth: 1100, display: 'grid', gap: 10, gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))' }}>
                {ordered.map(p => <Tile key={p.identity} p={p} showVideo={videoIds.has(p.identity)} />)}
              </div>
            </div>
          )}
          {showList && (
            <div style={{ position: 'absolute', top: 4, right: 12, background: '#1c2733', borderRadius: 12, padding: 12, minWidth: 260, maxHeight: '60%', overflowY: 'auto', boxShadow: '0 6px 24px rgba(0,0,0,.5)' }}>
              {isHost && allParticipants.length > 1 && (
                <button onClick={() => muteAllParticipants()} style={{ width: '100%', border: 'none', borderRadius: 10, padding: '8px 10px', marginBottom: 6, cursor: 'pointer', fontSize: 13, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, background: '#26323f', color: '#fff' }}><MicOff size={14} /> {t('Alle stummschalten')}</button>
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
            <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: `${Math.round(chatH * 100)}%`, display: 'flex', flexDirection: 'column', background: '#0E151D', borderTop: '1px solid #26323f', borderRadius: chatH > 0.97 ? 0 : '16px 16px 0 0', boxShadow: '0 -8px 24px rgba(0,0,0,.4)' }}>
              <ResizeHandle onHeight={setChatH} min={0.15} max={1} />
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '0 12px 4px 16px', flexShrink: 0 }}>
                <span style={{ flex: 1, fontWeight: 600, fontSize: 15 }}>{t('Chat')}</span>
                <button aria-label={chatH > 0.9 ? t('Verkleinern') : t('Vergrößern')} onClick={() => setChatH(h => h > 0.9 ? 0.62 : 1)} style={{ width: 34, height: 34, borderRadius: 17, border: 'none', cursor: 'pointer', background: '#26323f', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{chatH > 0.9 ? <Minimize2 size={16} /> : <Maximize2 size={16} />}</button>
                <button aria-label={t('Schließen')} onClick={() => { setShowChat(false) }} style={{ width: 34, height: 34, borderRadius: 17, border: 'none', cursor: 'pointer', background: '#26323f', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><X size={16} /></button>
              </div>
              <div style={{ flex: 1, minHeight: 0 }}><CallChatPanel roomId={roomId} /></div>
            </div>
          )}
        </div>
      )}

      {connected && s.meta?.isStudy && passage && s.passageOpen !== false && hiddenSeq !== passage.seq && (
        <StudyPassagePanel passage={passage} height={passH} onHeight={setPassH} onClose={() => setHiddenSeq(passage.seq)}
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
      {person && (
        <div onClick={() => setPerson(null)} style={{ position: 'fixed', inset: 0, zIndex: 70, background: 'rgba(0,0,0,.5)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
          <div onClick={e => e.stopPropagation()} style={{ width: '100%', maxWidth: 480, background: '#1c2733', borderRadius: '16px 16px 0 0', padding: '16px 16px calc(16px + env(safe-area-inset-bottom))' }}>
            <div style={{ fontWeight: 600, fontSize: 16, marginBottom: 12 }}>{person.name || person.identity}</div>
            <button onClick={() => { const id = person.identity; setPerson(null); navigate(`/user/${id}`) }} style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: 12, border: 'none', borderRadius: 12, background: '#26323f', color: '#fff', cursor: 'pointer', fontSize: 15, marginBottom: 8 }}><User size={18} /> {t('Profil anzeigen')}</button>
            <button onClick={() => messagePerson(person.identity)} style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: 12, border: 'none', borderRadius: 12, background: '#3A5F8A', color: '#fff', cursor: 'pointer', fontSize: 15 }}><Send size={18} /> {t('Nachricht schreiben')}</button>
          </div>
        </div>
      )}
      {showBreak && connected && <BreakoutPanel breakout={s.breakout} myGroup={s.myGroup} onClose={() => setShowBreak(false)} />}

      {isLeader && <StudyLeaderControls />}

      <div style={{ padding: '12px 16px calc(16px + env(safe-area-inset-bottom))', display: 'flex', justifyContent: 'center', gap: 12 }}>
        <button aria-label="Mikrofon" onClick={toggleMic} disabled={!connected} style={btn(mic)}>{mic ? <Mic size={22} /> : <MicOff size={22} />}</button>
        <button aria-label="Kamera" onClick={toggleCam} disabled={!connected} style={btn(cam)}>{cam ? <Video size={22} /> : <VideoOff size={22} />}</button>
        {cam && <button aria-label="Kamera wechseln" onClick={flipCam} style={btn(true)}><SwitchCamera size={22} /></button>}
        {connected && isRoomHost(s.meta, user?.id) && <button aria-label={t('Gruppenräume')} onClick={() => setShowBreak(v => !v)} style={btn(showBreak)}><LayoutGrid size={22} /></button>}
        <button aria-label="Chat" onClick={() => setShowChat(v => !v)} disabled={!connected} style={btn(showChat)}><MessageCircle size={22} /></button>
        <button aria-label="Auflegen" onClick={hangUp} style={btn(true, true)}><PhoneOff size={22} /></button>
      </div>
    </div>
  )
}
