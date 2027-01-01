import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../lib/supabase'
import { loadPrayers } from '../lib/loadPrayers'
import { useAuth } from './useAuth'
import { useRefresh } from '../lib/pullRefresh'

// Gebete, die jemand gerepostet ('repost') oder man selbst gemerkt hat ('bookmark'),
// neueste zuerst. Jedes trägt `markedAt` und `collectionId` (Sammlung beim Merken).
export function usePrayerMarks(action, ownerId) {
  const { user } = useAuth()
  const [prayers, setPrayers] = useState([])
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    if (!user || !ownerId) return
    const { data, error } = await supabase.from('prayer_engagements')
      .select('request_id, prayer_request_id, collection_id, created_at')
      .eq('user_id', ownerId).eq('action', action).is('note_id', null)
      .order('created_at', { ascending: false })
    if (error) { setLoading(false); return }
    const rows = data || []
    const byId = new Map(rows.map(r => [r.request_id || r.prayer_request_id, r]))
    let found = []
    try { if (rows.length) found = await loadPrayers(rows, user.id) } catch { setLoading(false); return }
    setPrayers(found.map(p => ({ ...p, markedAt: byId.get(p.id).created_at, collectionId: byId.get(p.id).collection_id })))
    setLoading(false)
  }, [action, ownerId, user?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { load() }, [load])
  useRefresh(load)

  return { prayers, loading, reload: load }
}
