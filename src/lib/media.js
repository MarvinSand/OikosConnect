// Audio-/Videonachrichten: Limits, Aufnahme-Format, Kompression, Upload (Bucket „media“).
import { supabase } from './supabase'

export const MAX_AUDIO_SEC = 180   // 3 Minuten
export const MAX_CREED_AUDIO_SEC = 600 // Vorlese-Audio eines Bekenntnisses: 10 Minuten
export const MAX_VIDEO_SEC = 60    // 1 Minute
export const MAX_MEDIA_BYTES = 15 * 1024 * 1024 // = Bucket-Limit
export const VIDEO_BITRATE = 1_000_000 // ~1 Mbit/s → 1 Min ≈ 8 MB
export const AUDIO_BITRATE = 48_000    // 3 Min ≈ 1 MB
const VIDEO_MAX_SIDE = 1280 // 720p

export function mediaSupported() {
  return typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia
}

export function pickMime(kind) {
  const list = kind === 'video'
    ? ['video/mp4;codecs=avc1', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4']
    : ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus']
  for (const m of list) { try { if (MediaRecorder.isTypeSupported(m)) return m } catch {} }
  return ''
}

export function extFor(mime) {
  if (mime.includes('m4a')) return 'm4a'
  if (mime.includes('aac')) return 'aac'
  if (mime.includes('mp4') || mime.includes('quicktime')) return 'mp4'
  if (mime.includes('ogg')) return 'ogg'
  if (mime.includes('mpeg')) return 'mp3'
  return 'webm'
}

export function fmtDuration(sec) {
  const s = Math.max(0, Math.round(sec || 0))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

export function getStream(kind) {
  return navigator.mediaDevices.getUserMedia(kind === 'video'
    ? { audio: { echoCancellation: true, noiseSuppression: true }, video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 24, max: 30 } } }
    : { audio: { echoCancellation: true, noiseSuppression: true } })
}

export function createRecorder(stream, kind) {
  const mimeType = pickMime(kind)
  const opts = kind === 'video'
    ? { videoBitsPerSecond: VIDEO_BITRATE, audioBitsPerSecond: 64_000 }
    : { audioBitsPerSecond: AUDIO_BITRATE }
  if (mimeType) opts.mimeType = mimeType
  return new MediaRecorder(stream, opts)
}

// Gewählte Audiodatei auf einen Typ bringen, den der Bucket annimmt (Handys melden oft keinen oder
// einen eigenen Typ). Unbekanntes Format → null.
export function toBucketAudio(file) {
  const byExt = { m4a: 'audio/mp4', mp4: 'audio/mp4', mp3: 'audio/mpeg', aac: 'audio/aac', ogg: 'audio/ogg', opus: 'audio/ogg', webm: 'audio/webm' }
  const allowed = ['audio/webm', 'audio/mp4', 'audio/aac', 'audio/mpeg', 'audio/ogg', 'audio/x-m4a']
  const type = (file.type || '').split(';')[0]
  if (allowed.includes(type)) return file
  const mapped = byExt[file.name?.split('.').pop()?.toLowerCase()]
  return mapped ? new Blob([file], { type: mapped }) : null
}

// Dauer einer Mediendatei (Sekunden)
export function probeDuration(blobOrUrl, kind) {
  return new Promise((resolve) => {
    const url = typeof blobOrUrl === 'string' ? blobOrUrl : URL.createObjectURL(blobOrUrl)
    const el = document.createElement(kind === 'video' ? 'video' : 'audio')
    el.preload = 'metadata'
    el.muted = true
    const done = (d) => { if (typeof blobOrUrl !== 'string') URL.revokeObjectURL(url); resolve(d) }
    el.onloadedmetadata = () => {
      if (el.duration === Infinity || isNaN(el.duration)) {
        // MediaRecorder-WebM ohne Dauer im Header: ans Ende springen
        el.currentTime = 1e101
        el.ontimeupdate = () => { el.ontimeupdate = null; done(el.duration) }
      } else done(el.duration)
    }
    el.onerror = () => done(null)
    el.src = url
  })
}

// Gewähltes Video (Galerie) auf max. 720p / ~1 Mbit/s neu kodieren, wenn es zu groß ist.
// Läuft in Echtzeit (≤ 60 s) über Canvas + MediaRecorder; ohne Unterstützung → null.
export async function compressVideoFile(file, duration, onProgress) {
  if (file.size <= 6 * 1024 * 1024 && /mp4|webm|quicktime/.test(file.type)) return file
  const canvasOk = typeof HTMLCanvasElement !== 'undefined' && HTMLCanvasElement.prototype.captureStream
  if (!mediaSupported() || !canvasOk) return file.size <= MAX_MEDIA_BYTES ? file : null
  const url = URL.createObjectURL(file)
  const video = document.createElement('video')
  video.src = url; video.playsInline = true; video.preload = 'auto'
  try {
    await new Promise((res, rej) => { video.onloadeddata = res; video.onerror = rej })
    const scale = Math.min(1, VIDEO_MAX_SIDE / Math.max(video.videoWidth, video.videoHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(video.videoWidth * scale / 2) * 2
    canvas.height = Math.round(video.videoHeight * scale / 2) * 2
    const ctx = canvas.getContext('2d')
    const out = canvas.captureStream(24)
    const src = video.captureStream?.()
    src?.getAudioTracks().forEach(t => out.addTrack(t))
    const rec = createRecorder(out, 'video')
    const chunks = []
    rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data) }
    const stopped = new Promise(r => { rec.onstop = r })
    rec.start(500)
    await video.play()
    let raf
    const draw = () => {
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
      onProgress?.(Math.min(1, video.currentTime / duration))
      raf = requestAnimationFrame(draw)
    }
    draw()
    await new Promise(r => { video.onended = r })
    cancelAnimationFrame(raf)
    rec.stop(); await stopped
    const blob = new Blob(chunks, { type: rec.mimeType || 'video/webm' })
    return blob.size <= MAX_MEDIA_BYTES ? blob : null
  } catch {
    return file.size <= MAX_MEDIA_BYTES ? file : null
  } finally {
    URL.revokeObjectURL(url)
  }
}

const randomPart = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(16).padStart(2, '0')).join('')

// Upload in den Bucket „media“ (Pfad <user>/<ordner>/<zeit>-<zufall>.<ext>), liefert { path, url }.
// Der Bucket ist öffentlich abrufbar, deshalb darf die Adresse nicht zu erraten sein.
export async function uploadMedia(blob, userId, folder, kind) {
  if (blob.size > MAX_MEDIA_BYTES) throw new Error('too_large')
  const type = (blob.type || (kind === 'video' ? 'video/mp4' : 'audio/mp4')).split(';')[0]
  const path = `${userId}/${folder}/${Date.now()}-${randomPart()}.${extFor(type)}`
  const { error } = await supabase.storage.from('media').upload(path, blob, { contentType: type, upsert: false, cacheControl: '31536000' })
  if (error) throw error
  return { path, url: mediaUrl(path) }
}

// Pfade mit „/“ am Anfang sind mit der App ausgelieferte Dateien (public/), alle anderen liegen im Bucket.
export function mediaUrl(path) {
  if (path?.startsWith('/')) return path
  return path ? supabase.storage.from('media').getPublicUrl(path).data?.publicUrl || null : null
}
