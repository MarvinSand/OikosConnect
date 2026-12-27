import { useSyncExternalStore } from 'react'
import { supabase } from './supabase'

// Globale Anruf-Sitzung (LiveKit). Die Verbindung gehört nicht der Seite
// /call/:id, sondern lebt in diesem Modul – so bleibt man im Raum (Audio,
// Mini-Leiste), während man z. B. im Bibel-Tab liest. Remote-Audio wird hier
// abgespielt, Video rendert nur die Raum-Seite.

const initial = {
  status: 'idle', // idle | connecting | connected
  roomId: null,
  meta: null, // { name, kind, isStudy, leaderId, leaderIds, communityId }
  passage: null, // { bibleId, book, chapter, verseStart?, verseEnd?, seq, own? }
  follow: true,
  breakout: null, // { groups: [{ id, members[] }] } solange Gruppenräume laufen
  myGroup: null, // Gruppen-ID, in der ich gerade bin (null = Hauptraum)
  passageOpen: true, // Leitung: Bibelstelle für alle ein-/ausblenden
  verseSync: false, // Leitung: ausgewählte Verse für alle mitsenden
  deafened: false, // Kopfhörer stumm: nichts mehr hören (und Mikro aus)
  unmuteAsk: false, // Leitung bittet, das Mikro einzuschalten
  syncedView: null, // { book, chapter, verses[], off?, seq } von der Leitung
  error: '',
  rev: 0,
}
let state = initial
let room = null // Hauptraum (Daten/Signalisierung bleiben immer hier)
let subRoom = null // Gruppenraum (eigener LiveKit-Raum), solange ich in einer Gruppe bin
let joinToken = 0
let passageSeq = 0
let viewSeq = 0
const subs = new Set()
const audioEls = new Map()
// Nur lokal: Lautstärke (0–2, 1 = 100 %) bzw. Stummschaltung je Teilnehmer.
const audioPrefs = new Map() // identity -> { volume, muted }

function emit(patch = {}) {
  state = { ...state, ...patch, rev: state.rev + 1 }
  subs.forEach(f => f())
}
const subscribe = f => { subs.add(f); return () => subs.delete(f) }
export const useCallSession = () => useSyncExternalStore(subscribe, () => state)
// Aktiver Raum für Kacheln/Mikro/Kamera: Gruppenraum, sonst Hauptraum.
export const getCallRoom = () => subRoom || room
export const getMainRoom = () => room

// Haupt-Leiter oder weiterer Leiter
const nums = a => (Array.isArray(a) ? a : []).map(Number).filter(Number.isFinite)

export function isStudyLeader(meta, userId) {
  return !!meta?.isStudy && !!userId && (meta.leaderId === userId || (meta.leaderIds || []).includes(userId))
}

export function isRoomHost(meta, userId) {
  return !!userId && (isStudyLeader(meta, userId) || meta?.hostId === userId)
}

function dropAudio(tag) {
  audioEls.forEach((el, k) => { if (!tag || k.startsWith(`${tag}:`)) { el.remove(); audioEls.delete(k) } })
}

function attachMainAudio() {
  if (!room) return
  for (const p of room.remoteParticipants.values()) {
    for (const pub of p.audioTrackPublications.values()) {
      const key = `main:${p.identity}:${pub.trackSid}`
      if (!pub.track || audioEls.has(key)) continue
      const el = pub.track.attach()
      el.style.display = 'none'
      document.body.appendChild(el)
      audioEls.set(key, el)
      applyAudioPref(p)
    }
  }
}

export const getAudioPref = identity => audioPrefs.get(identity) || { volume: 1, muted: false }

function applyAudioPref(p) {
  const { volume, muted } = getAudioPref(p.identity)
  for (const pub of p.audioTrackPublications.values()) pub.track?.setVolume?.(state.deafened || muted ? 0 : volume)
}

// Wirkt nur auf diesem Gerät – der/die andere merkt nichts.
export function setParticipantAudio(identity, patch) {
  audioPrefs.set(identity, { ...getAudioPref(identity), ...patch })
  for (const r of [room, subRoom]) {
    const p = r?.remoteParticipants?.get(identity)
    if (p) applyAudioPref(p)
  }
  emit()
}

// Leitung/Host: serverseitig stummschalten (Edge Function prüft die Berechtigung).
export async function muteParticipant(identity) {
  return invokeMute({ identity })
}
export async function muteAllParticipants() {
  return invokeMute({ all: true })
}
async function invokeMute(mute) { return invokeHost({ mute }) }
async function invokeHost(extra) {
  if (!state.roomId) return false
  const { data, error } = await supabase.functions.invoke('livekit-token', {
    body: { roomId: state.roomId, breakout: state.myGroup || undefined, ...extra },
  })
  return !error && !data?.error
}

// Leitung: Person aus dem Anruf werfen (serverseitig, Edge Function prüft die Berechtigung).
export const kickParticipant = identity => invokeHost({ kick: { identity } })

// Leitung: Mikro-Freigabe anfragen (Person bestätigt selbst – niemand wird heimlich entstummt).
export async function requestUnmute(identities = null) {
  if (!room) return false
  const opts = { reliable: true, topic: 'host-unmute' }
  if (identities) opts.destinationIdentities = identities
  await room.localParticipant.publishData(new TextEncoder().encode('{}'), opts).catch(() => {})
  return true
}
export const dismissUnmuteAsk = () => emit({ unmuteAsk: false })
export async function acceptUnmute() {
  const ar = subRoom || room
  emit({ unmuteAsk: false })
  if (ar) await ar.localParticipant.setMicrophoneEnabled(true).catch(() => {})
  emit()
}

function roomOptions(VideoPresets) {
  return {
    webAudioMix: true, // Lautstärke > 100 % und Regler auch auf iOS
    adaptiveStream: true,
    dynacast: true,
    videoCaptureDefaults: { resolution: VideoPresets.h360.resolution, facingMode: 'user' },
    publishDefaults: { simulcast: true, videoSimulcastLayers: [VideoPresets.h180, VideoPresets.h360] },
  }
}

// Gemeinsame Ereignisse (Kacheln neu zeichnen, Audio abspielen) für Haupt- und Gruppenraum.
function wireMedia(r, RoomEvent, tag) {
  const touch = () => emit()
  ;[RoomEvent.ParticipantConnected, RoomEvent.ParticipantDisconnected, RoomEvent.TrackMuted,
    RoomEvent.TrackUnmuted, RoomEvent.LocalTrackPublished, RoomEvent.LocalTrackUnpublished,
    RoomEvent.ActiveSpeakersChanged, RoomEvent.TrackPublished, RoomEvent.TrackUnpublished,
  ].forEach(e => r.on(e, touch))
  r.on(RoomEvent.TrackSubscribed, (track, pub, p) => {
    // Im Gruppenraum bleibt der Hauptraum stumm.
    if (track.kind === 'audio' && !(tag === 'main' && state.myGroup)) {
      const el = track.attach()
      el.style.display = 'none'
      document.body.appendChild(el)
      audioEls.set(`${tag}:${p.identity}:${pub.trackSid}`, el)
      applyAudioPref(p)
    }
    emit()
  })
  r.on(RoomEvent.TrackUnsubscribed, (track, pub, p) => {
    if (track.kind === 'audio') {
      track.detach().forEach(el => el.remove())
      audioEls.delete(`${tag}:${p.identity}:${pub.trackSid}`)
    }
    emit()
  })
}

// mic: false = erst nur zuhören (Live-Gebet)
export async function joinCall(roomId, { mic = true } = {}) {
  if (state.roomId === roomId && (state.status === 'connected' || state.status === 'connecting')) return
  if (room) await leaveCall()
  const token = ++joinToken
  emit({ status: 'connecting', roomId, meta: null, passage: null, passageOpen: true, verseSync: false, syncedView: null, error: '' })
  try {
    const [rowRes, tokRes] = await Promise.all([
      supabase.from('call_rooms')
        .select('id, name, kind, is_study, leader_id, leader_ids, live_passage, community_id, created_by').eq('id', roomId).maybeSingle(),
      supabase.functions.invoke('livekit-token', { body: { roomId } }),
    ])
    const tok = tokRes.data
    if (tokRes.error || !tok?.token) throw new Error(tok?.error || tokRes.error?.message || 'token')
    if (token !== joinToken) return
    const row = rowRes.data
    const meta = {
      name: row?.name || tok.roomName || '', kind: row?.kind || tok.kind || 'video',
      isStudy: !!row?.is_study, leaderId: row?.leader_id || null, leaderIds: row?.leader_ids || [], communityId: row?.community_id || null, hostId: row?.created_by || null,
    }

    // livekit-client erst beim Beitreten laden (nicht im Start-Bundle)
    const { Room, RoomEvent, VideoPresets } = await import('livekit-client')
    if (token !== joinToken) return
    const r = new Room(roomOptions(VideoPresets))
    wireMedia(r, RoomEvent, 'main')
    // Host: Spät/neu Verbundene, die zuvor einer Gruppe zugeteilt waren, wieder zuweisen.
    r.on(RoomEvent.ParticipantConnected, p => {
      if (state.passageOpen === false && isStudyLeader(state.meta, r.localParticipant.identity)) {
        r.localParticipant.publishData(new TextEncoder().encode(JSON.stringify({ open: false })), { reliable: true, topic: 'study-show', destinationIdentities: [p.identity] }).catch(() => {})
      }
      if (state.breakout && isRoomHost(state.meta, r.localParticipant.identity)) {
        r.localParticipant.publishData(new TextEncoder().encode(JSON.stringify({ groups: state.breakout.groups })), { reliable: true, topic: 'breakout-assign', destinationIdentities: [p.identity] }).catch(() => {})
      }
    })
    r.on(RoomEvent.DataReceived, (payload, participant, _kind, topic) => {
      if (topic === 'host-unmute') {
        if (isRoomHost(state.meta, participant?.identity)) emit({ unmuteAsk: true })
        return
      }
      if (topic?.startsWith('breakout-')) {
        if (!isRoomHost(state.meta, participant?.identity)) return
        try {
          const p = JSON.parse(new TextDecoder().decode(payload))
          if (topic === 'breakout-assign' && Array.isArray(p?.groups)) {
            const groups = p.groups.filter(g => /^b[1-9]$/.test(g?.id)).map(g => ({ id: g.id, members: (g.members || []).filter(x => typeof x === 'string') }))
            emit({ breakout: { groups } })
            const mine = groups.find(g => g.members.includes(r.localParticipant.identity))
            if (mine) { if (state.myGroup !== mine.id) joinBreakout(mine.id) } else if (subRoom) leaveBreakout()
          } else if (topic === 'breakout-end') {
            emit({ breakout: null })
            if (subRoom) leaveBreakout()
          }
        } catch { /* ignorieren */ }
        return
      }
      if (!topic?.startsWith('study-')) return
      // Nur Nachrichten der Leitung (Haupt-Leiter oder ernannte Leiter) übernehmen.
      if (!isStudyLeader(state.meta, participant?.identity)) return
      try {
        const p = JSON.parse(new TextDecoder().decode(payload))
        if (topic === 'study-passage') {
          if (typeof p?.book === 'string' && Number.isFinite(+p.chapter)) {
            emit({ passage: { bibleId: p.bibleId || null, book: p.book, chapter: +p.chapter, verseStart: p.verseStart ?? null, verseEnd: p.verseEnd ?? null, seq: ++passageSeq } })
          }
        } else if (topic === 'study-view') {
          if (p?.off) emit({ syncedView: { off: true, seq: ++viewSeq } })
          else if (typeof p?.book === 'string' && Number.isFinite(+p.chapter)) {
            emit({ syncedView: { book: p.book, chapter: +p.chapter, verses: nums(p.verses), added: nums(p.added), removed: nums(p.removed), seq: ++viewSeq } })
          }
        } else if (topic === 'study-show') {
          emit({ passageOpen: p?.open !== false })
        } else if (topic === 'study-leaders' && Array.isArray(p?.leaderIds)) {
          emit({ meta: { ...state.meta, leaderIds: p.leaderIds.filter(x => typeof x === 'string') } })
        }
      } catch { /* ungültige Nachricht ignorieren */ }
    })
    r.on(RoomEvent.Disconnected, () => {
      if (room !== r) return
      room = null
      if (subRoom) { subRoom.removeAllListeners(); subRoom.disconnect(); subRoom = null }
      dropAudio()
      emit({ ...initial, rev: state.rev })
    })

    room = r
    state = { ...state, meta }
    await r.connect(tok.url, tok.token)
    if (token !== joinToken) { r.disconnect(); return }
    if (mic) await r.localParticipant.setMicrophoneEnabled(true).catch(() => {})
    // Spät Beigetretene sehen die aktuelle Stelle (ohne automatisches Springen, seq 0).
    const live = row?.live_passage
    emit({ status: 'connected', passage: live?.book ? { ...live, seq: 0 } : null, passageOpen: live?.open !== false })
  } catch (e) {
    if (token !== joinToken) return
    if (room) { room.removeAllListeners(); room.disconnect(); room = null }
    dropAudio()
    emit({ status: 'idle', roomId: null, error: String(e.message || e) })
  }
}

export async function leaveCall() {
  joinToken++
  const r = room
  const sr = subRoom
  room = null
  subRoom = null
  dropAudio()
  audioPrefs.clear()
  if (sr) { sr.removeAllListeners(); await sr.disconnect().catch(() => {}) }
  if (r) { r.removeAllListeners(); await r.disconnect().catch(() => {}) }
  emit({ ...initial, rev: state.rev })
}

export const setFollow = follow => emit({ follow })

export async function toggleMic() {
  const ar = subRoom || room
  if (!ar) return
  await ar.localParticipant.setMicrophoneEnabled(!ar.localParticipant.isMicrophoneEnabled).catch(() => {})
  emit()
}
// Geräteauswahl (Mikrofon, Lautsprecher/Kopfhörer, Kamera)
const chosenDevices = {}
export function getChosenDevice(kind) { return chosenDevices[kind] || '' }
export async function listDevices(kind) {
  try {
    // Ohne Berechtigung sind die Namen leer; ein kurzer Zugriff schaltet sie frei
    let list = await navigator.mediaDevices.enumerateDevices()
    list = list.filter(d => d.kind === kind)
    if (list.length && !list[0].label && kind !== 'audiooutput') {
      const st = await navigator.mediaDevices.getUserMedia(kind === 'videoinput' ? { video: true } : { audio: true }).catch(() => null)
      st?.getTracks().forEach(t => t.stop())
      list = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === kind)
    }
    return list.map((d, i) => ({ id: d.deviceId, label: d.label || `${kind === 'audioinput' ? 'Mikrofon' : kind === 'audiooutput' ? 'Lautsprecher' : 'Kamera'} ${i + 1}` }))
  } catch { return [] }
}
export async function setDevice(kind, deviceId) {
  chosenDevices[kind] = deviceId
  let ok = true
  for (const r of [room, subRoom]) {
    if (!r) continue
    await r.switchActiveDevice(kind, deviceId).catch(() => { ok = false })
  }
  emit()
  return ok
}
let micBeforeDeafen = false
export async function toggleDeafen() {
  const deaf = !state.deafened
  const ar = subRoom || room
  emit({ deafened: deaf })
  for (const r of [room, subRoom]) for (const p of r?.remoteParticipants?.values?.() || []) applyAudioPref(p)
  if (ar) {
    if (deaf) { micBeforeDeafen = ar.localParticipant.isMicrophoneEnabled; await ar.localParticipant.setMicrophoneEnabled(false).catch(() => {}) }
    else if (micBeforeDeafen) await ar.localParticipant.setMicrophoneEnabled(true).catch(() => {})
  }
  emit()
}
export async function toggleCam() {
  const ar = subRoom || room
  if (!ar) return
  await ar.localParticipant.setCameraEnabled(!ar.localParticipant.isCameraEnabled).catch(() => {})
  emit()
}

// Nur der Leiter: Stelle an alle senden und für Spätbeitretende speichern.
export async function publishPassage({ bibleId, book, chapter, verseStart = null, verseEnd = null }) {
  if (!room || !state.roomId) return false
  const p = { bibleId: bibleId ? String(bibleId) : null, book, chapter: +chapter, verseStart, verseEnd }
  await room.localParticipant.publishData(new TextEncoder().encode(JSON.stringify(p)), { reliable: true, topic: 'study-passage' })
  supabase.from('call_rooms').update({ live_passage: { ...p, open: true } }).eq('id', state.roomId).then(() => {})
  logStudyPassage(state.roomId, p)
  emit({ passage: { ...p, seq: ++passageSeq, own: true }, passageOpen: true })
  if (!state.passageOpen) sendStudyData('study-show', { open: true })
  return true
}

// Meeting-Protokoll: gesendete Stelle pro Tag einmal festhalten (nur Leitung darf schreiben)
async function logStudyPassage(roomId, p) {
  try {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return
    const today = new Date().toLocaleDateString('sv-SE')
    const { data: ex } = await supabase.from('study_log_entries').select('id, passage').eq('call_room_id', roomId).eq('kind', 'passage').eq('session_date', today)
    if ((ex || []).some(e => e.passage?.book === p.book && e.passage?.chapter === p.chapter && (e.passage?.verseStart ?? null) === (p.verseStart ?? null) && (e.passage?.verseEnd ?? null) === (p.verseEnd ?? null))) return
    await supabase.from('study_log_entries').insert({ call_room_id: roomId, kind: 'passage', session_date: today, passage: p, created_by: user.id })
  } catch { /* Protokoll ist optional */ }
}

function sendStudyData(topic, payload) {
  if (!room) return Promise.resolve()
  return room.localParticipant.publishData(new TextEncoder().encode(JSON.stringify(payload)), { reliable: true, topic }).catch(() => {})
}

// Leitung: Bibelstelle für alle ein- oder ausblenden.
export function setPassageOpen(open) {
  emit({ passageOpen: !!open })
  const ps = state.passage
  // Für Spätbeitretende speichern (Einstellung der Leitung gilt beim Betreten).
  if (ps?.book && state.roomId) {
    const { seq, own, ...live } = ps
    supabase.from('call_rooms').update({ live_passage: { ...live, open: !!open } }).eq('id', state.roomId).then(() => {})
  }
  return sendStudyData('study-show', { open: !!open })
}

// Leitung: ausgewählte Verse/Kapitel live an alle senden (nur wenn „Live teilen“ aktiv ist).
export function setVerseSync(on) {
  emit({ verseSync: !!on })
  if (!on) sendStudyData('study-view', { off: true })
}
export function publishStudyView({ book, chapter, verses, added = [], removed = [] }) {
  return sendStudyData('study-view', { book, chapter: +chapter, verses, added, removed })
}

// Leitung: weitere Leiter ernennen/entziehen (speichert + sagt es allen im Raum).
export async function setStudyLeaders(leaderIds) {
  if (!state.roomId || !state.meta) return false
  const ids = [...new Set(leaderIds)].filter(id => id !== state.meta.leaderId)
  const { error } = await supabase.from('call_rooms').update({ leader_ids: ids }).eq('id', state.roomId)
  if (error) return false
  emit({ meta: { ...state.meta, leaderIds: ids } })
  sendStudyData('study-leaders', { leaderIds: ids })
  return true
}

// ── Gruppenräume (Breakouts) ─────────────────────────────────────────────
// Jeder Gruppenraum ist ein eigener LiveKit-Raum `<roomId>~b<n>`. Der Hauptraum
// bleibt verbunden (nur Daten, stumm) – darüber ruft der Host alle wieder zurück.

export async function joinBreakout(groupId) {
  if (!room || !state.roomId || !/^b[1-9]$/.test(groupId)) return false
  if (subRoom) await leaveBreakout(false)
  const roomId = state.roomId
  emit({ myGroup: groupId })
  dropAudio('main')
  try {
    const { data: tok, error } = await supabase.functions.invoke('livekit-token', { body: { roomId, breakout: groupId } })
    if (error || !tok?.token) throw new Error(tok?.error || error?.message || 'token')
    const { Room, RoomEvent, VideoPresets } = await import('livekit-client')
    if (state.roomId !== roomId || state.myGroup !== groupId) return false
    const r = new Room(roomOptions(VideoPresets))
    wireMedia(r, RoomEvent, 'sub')
    r.on(RoomEvent.Disconnected, () => { if (subRoom === r) { subRoom = null; leaveBreakout(false) } })
    subRoom = r
    await room.localParticipant.setMicrophoneEnabled(false).catch(() => {})
    await room.localParticipant.setCameraEnabled(false).catch(() => {})
    await r.connect(tok.url, tok.token)
    await r.localParticipant.setMicrophoneEnabled(true).catch(() => {})
    emit()
    return true
  } catch {
    await leaveBreakout()
    return false
  }
}

export async function leaveBreakout(restore = true) {
  const sr = subRoom
  subRoom = null
  dropAudio('sub')
  if (sr) { sr.removeAllListeners(); await sr.disconnect().catch(() => {}) }
  emit({ myGroup: null })
  if (restore && room) {
    attachMainAudio()
    await room.localParticipant.setMicrophoneEnabled(true).catch(() => {})
  }
  emit()
}

// Host: Gruppen (`[{id:'b1', members:[userIds]}]`) allen mitteilen (zufällig oder manuell erstellt).
export async function assignBreakouts(groups) {
  if (!room || !isRoomHost(state.meta, room.localParticipant.identity)) return false
  emit({ breakout: { groups } })
  await room.localParticipant.publishData(new TextEncoder().encode(JSON.stringify({ groups })), { reliable: true, topic: 'breakout-assign' }).catch(() => {})
  return true
}

// Host: Teilnehmer (ohne Leitung/Host) zufällig auf `count` Gruppen verteilen.
export async function startBreakouts(count) {
  if (!room || !isRoomHost(state.meta, room.localParticipant.identity)) return false
  const n = Math.min(9, Math.max(2, Math.floor(count)))
  const ids = [...room.remoteParticipants.values()].map(p => p.identity).filter(id => !isRoomHost(state.meta, id))
  for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]] }
  const groups = Array.from({ length: n }, (_, i) => ({ id: `b${i + 1}`, members: [] }))
  ids.forEach((id, i) => groups[i % n].members.push(id))
  return assignBreakouts(groups)
}

// Host: alle zurück in den Hauptraum.
export async function endBreakouts() {
  if (!room || !isRoomHost(state.meta, room.localParticipant.identity)) return false
  emit({ breakout: null })
  await room.localParticipant.publishData(new TextEncoder().encode('{}'), { reliable: true, topic: 'breakout-end' }).catch(() => {})
  if (subRoom) await leaveBreakout()
  return true
}
