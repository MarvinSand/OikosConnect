import { useSyncExternalStore } from 'react'
import { WORSHIP_TRACKS as TRACKS } from './worshipTracks'

// Ruhige Musik beim Beten: ein Player für Gebetsmodus und Live-Gebet. Er läuft, solange
// irgendwo ein WorshipButton zu sehen ist und der Lautsprecher an ist (je Gerät gemerkt).
const KEY = 'oikos_worship'
const LOUD = 0.6
const SOFT = 0.15 // unter Stimmen im Sprachraum

let on = false
try { on = localStorage.getItem(KEY) === '1' } catch { /* dann eben aus */ }
let hosts = 0
let clock = null    // Live: Serverzeit in ms, damit alle dieselbe Stelle hören
let ducked = false
let recording = 0   // Aufnahme läuft: Musik muss aus sein
const others = new Set() // andere Audios/Videos, die gerade spielen
let audio = null
let index = -1
let fadeId = null
let stopId = null
const subs = new Set()
const emit = () => subs.forEach(f => f())

// iPhone und iPad lassen die Lautstärke nicht ändern, dort pausiert die Musik statt leiser zu werden
let quietable = null
const canQuiet = () => { if (quietable === null) { const a = new Audio(); a.volume = 0.5; quietable = a.volume === 0.5 } return quietable }

const wanted = () => on && hosts > 0 && TRACKS.length > 0 && !document.hidden && !recording && !others.size && (!ducked || canQuiet())

function fade(to, done) {
  clearInterval(fadeId)
  if (!audio || !canQuiet()) { done?.(); return }
  const from = audio.volume
  let i = 0
  fadeId = setInterval(() => {
    i += 1
    audio.volume = Math.max(0, Math.min(1, from + ((to - from) * i) / 12))
    if (i >= 12) { clearInterval(fadeId); done?.() }
  }, 60)
}

// Stelle im gemeinsamen Ablauf: Serverzeit modulo Gesamtlänge aller Stücke
function livePlace() {
  const total = TRACKS.reduce((s, x) => s + x.seconds, 0)
  let at = (clock() / 1000) % total
  let i = 0
  while (at >= TRACKS[i].seconds) { at -= TRACKS[i].seconds; i += 1 }
  return [i, at]
}

function load(i, at = 0) {
  if (i !== index) { index = i; audio.src = TRACKS[i].src }
  const jump = () => { if (Math.abs(audio.currentTime - at) > 1.5) audio.currentTime = at }
  if (audio.readyState >= 1) jump()
  else if (at > 1.5) audio.addEventListener('loadedmetadata', jump, { once: true })
}

function place() {
  if (clock) load(...livePlace())
  else if (index < 0) load(Math.floor(Math.random() * TRACKS.length))
}

const retry = () => apply()
function apply() {
  if (wanted()) {
    if (!audio) {
      audio = new Audio()
      audio.preload = 'auto'
      audio.addEventListener('ended', () => { if (clock) place(); else load((index + 1) % TRACKS.length); if (wanted()) audio.play().catch(() => {}) })
      setInterval(() => { if (clock && !audio.paused) place() }, 15000) // läuft die Uhr auseinander, nachziehen
    }
    const silent = audio.paused
    if (silent) { place(); if (canQuiet()) audio.volume = 0 }
    // Ohne vorherige Berührung verbietet der Browser Ton: beim nächsten Tippen noch einmal
    if (silent) audio.play().catch(e => { if (e?.name === 'NotAllowedError') document.addEventListener('pointerup', retry, { once: true }) })
    fade(ducked ? SOFT : LOUD)
  } else if (audio && !audio.paused) {
    // Aufnahme, andere Medien und Hintergrund: sofort still, sonst sanft
    if (recording || others.size || document.hidden) { clearInterval(fadeId); audio.pause() } else fade(0, () => audio.pause())
  }
}

document.addEventListener('visibilitychange', apply)
// Sprachnachrichten und Videos haben Vorrang (Medien-Ereignisse steigen nicht auf, daher capture)
document.addEventListener('play', e => { if (!e.target.muted) { others.add(e.target); if (hosts) apply() } }, true)
;['pause', 'ended', 'emptied'].forEach(type => document.addEventListener(type, e => { if (others.delete(e.target) && hosts) apply() }, true))

export function toggleWorship() {
  on = !on
  try { localStorage.setItem(KEY, on ? '1' : '0') } catch { /* gilt dann nur jetzt */ }
  apply(); emit()
  return on
}

// Ein sichtbarer Lautsprecher-Knopf hält die Musik am Laufen. liveClock: siehe clock.
export function holdWorship(liveClock = null) {
  hosts += 1
  clock = liveClock
  clearTimeout(stopId)
  if (clock && audio && !audio.paused) place() // kommt aus dem Gebetsmodus: zur gemeinsamen Stelle springen
  apply()
  return () => {
    hosts -= 1
    // Beim Wechsel der Ansicht kommt gleich der nächste Knopf
    stopId = setTimeout(() => { others.forEach(m => { if (!m.isConnected) others.delete(m) }); apply() }, 600)
  }
}
export function duckWorship(value) { if (ducked !== value) { ducked = value; apply() } }
export function pauseWorshipForRecording() {
  recording += 1; apply()
  let done = false
  return () => { if (!done) { done = true; recording -= 1; apply() } }
}

export const worshipAvailable = TRACKS.length > 0
export const useWorshipOn = () => useSyncExternalStore(f => { subs.add(f); return () => subs.delete(f) }, () => on)
