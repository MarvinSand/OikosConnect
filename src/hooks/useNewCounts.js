import { useEffect, useState, useCallback } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from './useAuth'

// Zählt neue Feed-Beiträge / Gebete anderer seit dem letzten Besuch des jeweiligen Tabs.
// „Zuletzt gesehen“ liegt pro Nutzer in localStorage; beim ersten Mal = jetzt (kein Zähler).
const CONFIG = {
  feed: { table: 'feed_posts', owner: 'author_id', extra: q => q.is('moderation_hidden_at', null) },
  prayers: { table: 'personal_prayer_requests', owner: 'owner_id', extra: q => q.eq('visibility', 'public') },
}

const key = (uid, k) => `oikos_seen:${uid}:${k}`
function readSeen(uid, k) {
  try {
    const v = localStorage.getItem(key(uid, k))
    if (v) return v
    const now = new Date().toISOString()
    localStorage.setItem(key(uid, k), now)
    return now
  } catch { return new Date().toISOString() }
}

export function useNewCounts(activeKey) {
  const { user } = useAuth()
  const uid = user?.id
  const [counts, setCounts] = useState({ feed: 0, prayers: 0 })

  const load = useCallback(async () => {
    if (!uid) return
    const next = {}
    await Promise.all(Object.entries(CONFIG).map(async ([k, c]) => {
      const since = readSeen(uid, k)
      const { count, error } = await c.extra(
        supabase.from(c.table).select('id', { count: 'exact', head: true })
          .gt('created_at', since).neq(c.owner, uid),
      )
      next[k] = error ? 0 : (count || 0)
    }))
    setCounts(prev => ({ ...prev, ...next }))
  }, [uid])

  // Aktiver Tab gilt als gesehen.
  const markSeen = useCallback(k => {
    if (!uid) return
    try { localStorage.setItem(key(uid, k), new Date().toISOString()) } catch { /* ignore */ }
    setCounts(prev => (prev[k] ? { ...prev, [k]: 0 } : prev))
  }, [uid])

  useEffect(() => { load() }, [load])
  useEffect(() => {
    if (!uid) return undefined
    const t = setInterval(() => { if (!document.hidden) load().then(() => markSeen(activeKey)) }, 60000)
    const onVis = () => { if (!document.hidden) load().then(() => markSeen(activeKey)) }
    document.addEventListener('visibilitychange', onVis)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', onVis) }
  }, [uid, load, markSeen, activeKey])
  useEffect(() => { markSeen(activeKey) }, [activeKey, markSeen])

  return counts
}
