import { useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { haptic } from '../lib/haptics'
import { useAuth } from './useAuth'
import { prayedNow } from './useStreak'

// Länger als das wird an einem Stück nie gezählt (Handy gesperrt, App im Hintergrund)
const MAX_GAP = 5 * 60000

// Ablauf einer Gebetszeit: Karten, Zeit je Anliegen, Pause, Speichern.
// Jedes Anliegen zählt je Sitzung höchstens einmal als gebetet, auch nach „Zurück“.
export function usePrayerSession({ onExpire } = {}) {
  const { user } = useAuth()
  const [cards, setCards] = useState([])
  const [cardIndex, setCardIndex] = useState(0)
  const [prayed, setPrayed] = useState(() => new Set()) // Positionen der gebeteten Karten
  const [timerDuration, setTimerDuration] = useState(60)
  const [timeLeft, setTimeLeft] = useState(60)
  const [elapsed, setElapsed] = useState(0) // Sekunden ohne Pausen
  const [paused, setPaused] = useState(false)
  const [phase, setPhase] = useState('idle') // idle | running | finished
  const [summary, setSummary] = useState(null)

  // Aktueller Stand für Timer und Aktionen (unabhängig vom letzten Render)
  const live = useRef({ cards: [], index: 0, prayed: new Set(), left: 0, activeMs: 0, startedAt: 0 })
  const ids = useRef({}) // { listId, goalId, dailyPrayerId }
  const expire = useRef(onExpire); expire.current = onExpire

  const running = phase === 'running'

  // Bildschirm anlassen, solange gebetet wird
  useEffect(() => {
    if (!running) return undefined
    let lock = null; let gone = false
    const get = async () => {
      if (document.hidden) return
      try { const l = await navigator.wakeLock?.request('screen'); if (gone) l?.release(); else lock = l } catch { /* nicht überall erlaubt */ }
    }
    get()
    document.addEventListener('visibilitychange', get)
    return () => { gone = true; document.removeEventListener('visibilitychange', get); lock?.release?.().catch(() => {}) }
  }, [running])

  // Zeit je Anliegen und Gesamtzeit
  useEffect(() => {
    if (!running || paused) return undefined
    let last = Date.now()
    const count = () => {
      const now = Date.now()
      live.current.activeMs += Math.min(now - last, MAX_GAP)
      last = now
    }
    const id = setInterval(() => {
      count()
      setElapsed(Math.floor(live.current.activeMs / 1000))
      if (!timerDuration || live.current.left <= 0) return
      live.current.left -= 1
      setTimeLeft(live.current.left)
      if (live.current.left === 0) { haptic('success'); expire.current?.() }
    }, 1000)
    return () => { count(); clearInterval(id) }
  }, [running, paused, timerDuration])

  function show(index) {
    live.current.index = index
    live.current.left = timerDuration
    setCardIndex(index)
    setTimeLeft(timerDuration)
    setPaused(false)
  }

  function start(items, { seconds = 60, listId = null, goalId = null, dailyPrayerId = null } = {}) {
    ids.current = { listId, goalId, dailyPrayerId }
    live.current = { cards: items, index: 0, prayed: new Set(), left: seconds, activeMs: 0, startedAt: Date.now() }
    setCards(items); setCardIndex(0); setPrayed(new Set()); setElapsed(0)
    setTimerDuration(seconds); setTimeLeft(seconds); setPaused(false); setSummary(null)
    setPhase('running')
  }

  async function log(card) {
    if (!card?.request || !user || card.type === 'topic') return // Themen zählen über prayer_sessions
    try {
      if (card.type === 'personal') await supabase.from('personal_prayer_logs').insert({ request_id: card.request.id, user_id: user.id })
      else await supabase.from('prayer_logs').insert({ prayer_request_id: card.request.id, user_id: user.id })
      prayedNow()
    } catch { /* die Gebetszeit läuft trotzdem weiter */ }
  }

  async function save({ count, duration, minutes }) {
    const { listId, goalId, dailyPrayerId } = ids.current
    const quiet = async run => { try { await run() } catch { /* die Zusammenfassung steht schon */ } }
    await quiet(() => supabase.from('prayer_sessions').insert({
      user_id: user.id, list_id: listId, prayers_count: count, duration_seconds: duration,
      started_at: new Date(live.current.startedAt).toISOString(), ended_at: new Date().toISOString(),
    }))
    if (goalId) await quiet(() => supabase.rpc('contribute_to_prayer_goal', { p_goal_id: goalId, p_minutes: minutes }))
    if (dailyPrayerId) await quiet(() => supabase.from('daily_prayer_logs').insert({ daily_prayer_id: dailyPrayerId, user_id: user.id }))
    prayedNow()
  }

  function finish() {
    const count = live.current.prayed.size
    const duration = Math.round(live.current.activeMs / 1000)
    const minutes = Math.max(1, Math.round(duration / 60))
    setPhase('finished')
    setSummary({ count, duration, goalMinutes: ids.current.goalId && count > 0 ? minutes : 0 })
    if (count > 0 && user) save({ count, duration, minutes })
  }

  function next() {
    const index = live.current.index + 1
    if (index >= live.current.cards.length) finish()
    else show(index)
  }

  function amen() {
    const { index, prayed: done, cards: list } = live.current
    if (!done.has(index)) {
      done.add(index)
      setPrayed(new Set(done))
      log(list[index])
    }
    next()
  }

  return {
    phase, summary, cards, card: cards[cardIndex] || null, cardIndex, prayed,
    timerDuration, timeLeft, expired: timerDuration > 0 && timeLeft <= 0, elapsed, paused, setPaused,
    start, amen, next, back: () => { if (live.current.index > 0) show(live.current.index - 1) }, finish,
  }
}
