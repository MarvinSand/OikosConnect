import { useState, useEffect, useCallback, useRef } from 'react'
import { supabase } from '../lib/supabase'
import { subscribeShared } from '../lib/realtime'
import { useAuth } from './useAuth'
import { readCache, writeCache } from '../lib/swrCache'
import { useRefresh } from '../lib/pullRefresh'

// Kleiner Modul-Cache: `useNotifications` wird gleichzeitig von Home,
// FriendsView und der NotificationsPage genutzt. Ohne Cache lädt jede
// Instanz dieselben 50 Zeilen erneut. Der Cache liefert sofort einen
// Startwert (kein Spinner beim Tab-Wechsel) und bündelt parallele Ladungen.
let cache = { userId: null, rows: null }

function updateCache(userId, rows) {
  cache = { userId, rows }
  writeCache(userId, 'notifications', rows)
}
let inFlight = null

// „Gelesen“ von außerhalb des Hooks (Tipp auf ein In-App-Pop-up): Datenbank,
// Cache und alle gerade gemounteten Instanzen (Glocken-Zähler) aktualisieren.
const readListeners = new Set()
export async function markNotificationRead(userId, id) {
  if (!userId || !id) return
  if (cache.userId === userId && cache.rows) {
    updateCache(userId, cache.rows.map(n => n.id === id ? { ...n, is_read: true } : n))
  }
  readListeners.forEach(f => f(id))
  await supabase.from('notifications').update({ is_read: true }).eq('id', id)
}

// Aufräumen alter gelesener Benachrichtigungen: höchstens einmal pro Session
// und im Leerlauf, damit es nie mit dem ersten Bildschirmaufbau konkurriert.
let pruned = false
function pruneOldNotifications(userId) {
  if (pruned) return
  pruned = true
  const run = () => {
    const oneMonthAgo = new Date()
    oneMonthAgo.setMonth(oneMonthAgo.getMonth() - 1)
    supabase
      .from('notifications')
      .delete()
      .eq('user_id', userId)
      .eq('is_read', true)
      .lt('created_at', oneMonthAgo.toISOString())
      .then(() => {}, () => { /* non-critical */ })
  }
  if (typeof requestIdleCallback === 'function') requestIdleCallback(run, { timeout: 10000 })
  else setTimeout(run, 3000)
}

export function useNotifications() {
  const { user } = useAuth()
  const userId = user?.id ?? null

  // Beim ersten Mount nach App-Start aus dem persistenten Cache vorbefüllen
  if (userId && cache.userId !== userId) {
    const persisted = readCache(userId, 'notifications')
    if (Array.isArray(persisted)) cache = { userId, rows: persisted }
  }
  const initial = cache.userId === userId && cache.rows ? cache.rows : []
  const [notifications, setNotifications] = useState(initial)
  const [unreadCount, setUnreadCount] = useState(initial.filter(n => !n.is_read).length)
  const [loading, setLoading] = useState(!(cache.userId === userId && cache.rows))
  const mounted = useRef(true)
  const seenIds = useRef(new Set())

  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])

  const load = useCallback(async () => {
    if (!userId) {
      setNotifications([])
      setUnreadCount(0)
      setLoading(false)
      return
    }

    if (!inFlight || cache.userId !== userId) {
      cache = { userId, rows: cache.userId === userId ? cache.rows : null }
      // Gelesene Benachrichtigungen älter als 1 Monat aufräumen – bewusst
      // *nicht* awaited: das Aufräumen ist reine Hygiene und hing sonst als
      // zusätzlicher Round-Trip vor der Abfrage, die die Liste füllt.
      pruneOldNotifications(userId)

      inFlight = (async () => {
        const { data, error } = await supabase
          .from('notifications')
          .select('*')
          .eq('user_id', userId)
          .order('created_at', { ascending: false })
          .limit(50)

        // Bei einem Fehler (z. B. offline) den bisherigen Stand behalten
        // statt die Liste zu leeren
        if (error) return cache.userId === userId && cache.rows ? cache.rows : []
        const rows = data || []
        cache = { userId, rows }
        writeCache(userId, 'notifications', rows)
        return rows
      })().catch(() => (cache.userId === userId && cache.rows ? cache.rows : []))
        .finally(() => { inFlight = null })
    }

    // Vorhandene (gecachte) Einträge stehen lassen und still aktualisieren
    if (!(cache.userId === userId && cache.rows)) setLoading(true)
    const rows = await inFlight
    if (!mounted.current) return
    setNotifications(rows)
    setUnreadCount(rows.filter(n => !n.is_read).length)
    setLoading(false)
  }, [userId])

  useEffect(() => {
    if (!userId) {
      setNotifications([])
      setUnreadCount(0)
      setLoading(false)
      return
    }

    load()

    // Geteilter Kanal: Home, FriendsView und die NotificationsPage hängen
    // am selben Abo, statt jeweils ein eigenes aufzumachen.
    return subscribeShared(
      `notifications-${userId}`,
      [{ event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}` }],
      (payload) => {
        // Dedupe über eine Ref statt im State-Updater – Updater müssen frei
        // von Seiteneffekten bleiben (React ruft sie ggf. mehrfach auf).
        if (seenIds.current.has(payload.new.id)) return
        seenIds.current.add(payload.new.id)

        if (cache.userId === userId && cache.rows) {
          updateCache(userId, [payload.new, ...cache.rows])
        }
        setNotifications(prev => [payload.new, ...prev])
        if (!payload.new.is_read) setUnreadCount(c => c + 1)
      }
    )
  }, [userId, load])

  useRefresh(load)

  const rowsRef = useRef(notifications)
  rowsRef.current = notifications
  useEffect(() => {
    const onRead = (id) => {
      if (!rowsRef.current.some(n => n.id === id && !n.is_read)) return
      setNotifications(prev => prev.map(n => n.id === id ? { ...n, is_read: true } : n))
      setUnreadCount(c => Math.max(0, c - 1))
    }
    readListeners.add(onRead)
    return () => { readListeners.delete(onRead) }
  }, [])

  const markAllRead = useCallback(async () => {
    // Ohne diese Prüfung warf der Aufruf beim Mount der NotificationsPage
    // "Cannot read properties of null (reading 'id')", weil die Session
    // beim ersten Render noch nicht geladen war.
    if (!userId) return
    setNotifications(prev => prev.map(n => ({ ...n, is_read: true })))
    setUnreadCount(0)
    if (cache.userId === userId && cache.rows) {
      updateCache(userId, cache.rows.map(n => ({ ...n, is_read: true })))
    }
    await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('user_id', userId)
      .eq('is_read', false)
  }, [userId])

  const markRead = useCallback(async (id) => {
    if (!id) return
    setNotifications(prev => prev.map(n => n.id === id ? { ...n, is_read: true } : n))
    setUnreadCount(prev => Math.max(0, prev - 1))
    if (cache.userId === userId && cache.rows) {
      updateCache(userId, cache.rows.map(n => n.id === id ? { ...n, is_read: true } : n))
    }
    await supabase.from('notifications').update({ is_read: true }).eq('id', id)
  }, [userId])

  const deleteNotification = useCallback(async (id) => {
    if (!id) return
    const wasUnread = notifications.find(n => n.id === id)?.is_read === false
    setNotifications(prev => prev.filter(n => n.id !== id))
    if (wasUnread) setUnreadCount(prev => Math.max(0, prev - 1))
    if (cache.userId === userId && cache.rows) {
      updateCache(userId, cache.rows.filter(n => n.id !== id))
    }
    await supabase.from('notifications').delete().eq('id', id)
  }, [userId, notifications])

  return { notifications, unreadCount, loading, markAllRead, markRead, deleteNotification, reload: load }
}
