import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { subscribeShared } from '../lib/realtime'
import { useAuth } from './useAuth'
import { prayedNow, refreshStreak } from './useStreak'

// Live-Gebet (phase154): Alle sehen dieselbe Minute (slot = floor(Serverzeit / 60 s)).
// Der Herzschlag alle 20 s hält einen „drin“; ohne ihn gibt der Server weder Chat noch
// Amen frei. Neue Nachrichten und Amen kommen per Realtime.
const BEAT = 20000
const mini = u => ({ id: u.id, username: u.user_metadata?.username, full_name: u.user_metadata?.full_name || u.user_metadata?.username, avatar_url: null })

export function useLivePrayer({ onAmen, onSlot } = {}) {
  const { user, session } = useAuth()
  const uid = user?.id
  const [state, setState] = useState('connecting') // connecting | on | offline | banned
  const [data, setData] = useState({ slots: [], people: [], count: 0, room: null })
  const [lines, setLines] = useState([]) // Chat: { id, kind: text|join, user, body, own, at }
  const [slot, setSlot] = useState(null)
  const [amens, setAmens] = useState({ n: 0, mine: false })
  const [prayed, setPrayed] = useState(0) // Anliegen, für die ich Amen gesagt habe
  const offset = useRef(0)
  const lastBeat = useRef(0)
  const started = useRef(0)
  const known = useRef(new Map()) // Personen, die schon einmal zu sehen waren
  const first = useRef(true)
  const slotRef = useRef(null)
  const cb = useRef({}); cb.current = { onAmen, onSlot }

  const addLine = useCallback(l => setLines(prev => (prev.some(x => x.id === l.id) ? prev : [...prev, l].slice(-80))), [])

  // `reload`: Chat neu mitladen (auch von selbst, sobald ein Herzschlag gefehlt hat, z. B. im Hintergrund)
  const tick = useCallback(async (reload = false) => {
    const join = !!reload || Date.now() - lastBeat.current > 30000
    const { data: d, error } = await supabase.rpc('live_prayer_tick', { p_join: join })
    if (error || !d?.slots) { setState(s => (/banned/.test(error?.message || '') ? 'banned' : s === 'on' && Date.now() - lastBeat.current < 60000 ? s : 'offline')); return }
    lastBeat.current = Date.now()
    offset.current = d.now - Date.now()
    if (join) {
      started.current ||= Date.now()
      const old = (d.messages || []).filter(m => m.kind === 'text').map(m => ({ id: m.id, kind: 'text', user: m.user, body: m.body, own: m.user_id === uid, at: +new Date(m.created_at) }))
      old.forEach(m => known.current.set(m.user.id, m.user))
      // Der Server kennt alles von `from` bis `d.now`; Älteres und gerade erst Eingetroffenes bleibt stehen
      const from = old[0]?.at ?? d.now - 30 * 60000
      const ids = new Set(old.map(l => l.id))
      setLines(prev => [...prev.filter(l => !ids.has(l.id) && (l.pending || l.kind === 'join' || l.at < from || l.at > d.now - 3000)), ...old].sort((a, b) => a.at - b.at).slice(-80))
    }
    const fresh = []
    d.people.forEach(p => { if (!known.current.has(p.id) && !first.current && p.id !== uid) fresh.push(p); known.current.set(p.id, p) })
    first.current = false
    fresh.slice(0, 3).forEach(p => addLine({ id: `join:${p.id}`, kind: 'join', user: p, at: Date.now() }))
    setData(prev => ({ slots: d.slots, people: d.people, count: d.count, room: d.room || prev.room }))
    const now = Math.floor((Date.now() + offset.current) / 60000)
    if (now === d.slot) setAmens({ n: d.amens, mine: d.mine })
    slotRef.current = now
    setSlot(now)
    setState('on')
  }, [uid, addLine])

  // Drinnen sein: beitreten, Herzschlag, beim Verlassen sofort austragen
  useEffect(() => {
    if (!uid) return undefined
    lastBeat.current = 0
    tick()
    const beat = setInterval(() => { if (!document.hidden) tick() }, BEAT)
    // Direkt aus einem Push gestartet, beginnt Realtime erst nach ein paar Sekunden: Lücke schließen
    const gap = setTimeout(() => tick(true), 6500)
    const vis = () => { if (!document.hidden && Date.now() - lastBeat.current > 5000) tick() }
    document.addEventListener('visibilitychange', vis)
    window.addEventListener('online', vis)
    const minute = setInterval(() => {
      const now = Math.floor((Date.now() + offset.current) / 60000)
      if (slotRef.current == null || now === slotRef.current) return
      slotRef.current = now
      setSlot(now); setAmens({ n: 0, mine: false }); cb.current.onSlot?.()
    }, 250)
    return () => {
      clearInterval(beat); clearInterval(minute); clearTimeout(gap)
      document.removeEventListener('visibilitychange', vis); window.removeEventListener('online', vis)
      supabase.rpc('leave_live_prayer').then(() => {
        // Eine volle Minute dabei zählt als Gebet
        if (started.current && Date.now() - started.current > 61000) prayedNow(); else refreshStreak(800)
      })
    }
  }, [uid, tick])

  // App/Tab wird geschlossen: Abmeldung geht noch raus
  const token = useRef(null); token.current = session?.access_token
  useEffect(() => {
    const bye = () => {
      const url = import.meta.env.VITE_SUPABASE_URL; const key = import.meta.env.VITE_SUPABASE_ANON_KEY
      if (token.current) fetch(`${url}/rest/v1/rpc/leave_live_prayer`, { method: 'POST', keepalive: true, body: '{}', headers: { apikey: key, Authorization: `Bearer ${token.current}`, 'Content-Type': 'application/json' } }).catch(() => {})
      lastBeat.current = 0
    }
    window.addEventListener('pagehide', bye)
    return () => window.removeEventListener('pagehide', bye)
  }, [])

  const cur = data.slots.find(s => s.slot === slot) || null
  const next = data.slots.find(s => s.slot === slot + 1) || null
  useEffect(() => { if (state === 'on' && !cur) tick() }, [state, cur, tick])

  // Realtime: Nachrichten, Amen, zurückgenommene Nachrichten
  const on = state === 'on'
  useEffect(() => {
    if (!on) return undefined
    const table = { schema: 'public', table: 'live_prayer_messages' }
    return subscribeShared('live-prayer', [{ event: 'INSERT', ...table }, { event: 'UPDATE', ...table }], async ({ eventType, new: row }) => {
      if (!row?.id) return
      if (eventType === 'UPDATE') { if (row.removed_at) setLines(prev => prev.filter(l => l.id !== row.id)); return }
      if (row.user_id === uid) return // eigene sind schon da
      let u = known.current.get(row.user_id)
      if (!u) {
        const { data: p } = await supabase.from('profiles').select('id, username, full_name, avatar_url').eq('id', row.user_id).maybeSingle()
        if (!p) return
        u = p; known.current.set(p.id, p)
      }
      if (row.kind === 'text') addLine({ id: row.id, kind: 'text', user: u, body: row.body, own: false, at: +new Date(row.created_at) })
      else { if (row.slot === slotRef.current) setAmens(a => ({ ...a, n: a.n + 1 })); cb.current.onAmen?.(u) }
    })
  }, [on, uid, addLine])

  async function amen() {
    if (amens.mine) return
    setAmens(a => ({ n: a.n + 1, mine: true })); setPrayed(n => n + 1)
    const { error } = await supabase.rpc('send_live_prayer', { p_kind: 'amen', p_slot: slot })
    if (error) { setAmens(a => ({ n: Math.max(0, a.n - 1), mine: false })); setPrayed(n => n - 1); if (/not_in_live/.test(error.message)) { lastBeat.current = 0; tick() } throw error }
    prayedNow()
  }

  async function say(text) {
    const body = text.trim().slice(0, 300)
    if (!body) return
    const temp = `temp-${Date.now()}`
    addLine({ id: temp, kind: 'text', user: known.current.get(uid) || mini(user), body, own: true, at: Date.now(), pending: true })
    let { data: m, error } = await supabase.rpc('send_live_prayer', { p_kind: 'text', p_body: body, p_slot: slot })
    if (error && /not_in_live/.test(error.message)) { // nach einer Pause: neu beitreten und noch einmal
      lastBeat.current = 0; await tick()
      ;({ data: m, error } = await supabase.rpc('send_live_prayer', { p_kind: 'text', p_body: body, p_slot: slot }))
    }
    setLines(prev => (error || prev.some(l => l.id === m.id) ? prev.filter(l => l.id !== temp) : prev.map(l => (l.id === temp ? { ...l, id: m.id, pending: false } : l))))
    if (error) throw error
  }

  async function remove(id) {
    setLines(prev => prev.filter(l => l.id !== id))
    await supabase.rpc('remove_live_message', { p_id: id })
  }

  const invite = async () => {
    const { data: n, error } = await supabase.rpc('invite_to_live_prayer')
    if (error) throw error
    return n
  }

  const people = data.people
  const now = () => Date.now() + offset.current // Serverzeit in ms
  const elapsed = () => ((Date.now() + offset.current) % 60000) / 1000
  return useMemo(() => ({ state, slot, cur, next, amens, people, count: Math.max(data.count, people.length), room: data.room, lines, prayed, now, elapsed, amen, say, remove, invite, retry: tick }),
    [state, slot, cur, next, amens, people, data.count, data.room, lines, prayed, tick]) // eslint-disable-line react-hooks/exhaustive-deps
}
