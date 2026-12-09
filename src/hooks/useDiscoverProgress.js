import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../lib/supabase'
import { readCache, writeCache } from '../lib/swrCache'
import { useAuth } from './useAuth'

// Fortschritt, private Notizen und Entscheidung im Bereich „Entdecke Jesus“.
// `progress` = { [unitId]: { note, decision, completed_at } } für einen Weg.
export function useDiscoverProgress(path) {
  const { user } = useAuth()
  const cacheKey = `discover:${path}`
  const [progress, setProgress] = useState(() => readCache(user?.id, cacheKey) ?? {})
  const [loading, setLoading] = useState(() => readCache(user?.id, cacheKey) === undefined)

  const load = useCallback(async () => {
    if (!user) return
    const { data, error } = await supabase
      .from('discover_progress')
      .select('unit, note, decision, completed_at')
      .eq('user_id', user.id)
      .eq('path', path)
    if (error) { setLoading(false); return } // alten Stand behalten
    const map = {}
    for (const r of data || []) map[r.unit] = { note: r.note, decision: r.decision, completed_at: r.completed_at }
    setProgress(map)
    writeCache(user.id, cacheKey, map)
    setLoading(false)
  }, [user?.id, path, cacheKey])

  useEffect(() => { load() }, [load])

  // Einheit abschließen bzw. Notiz/Entscheidung aktualisieren (Upsert über den Primärschlüssel).
  const saveUnit = useCallback(async (unit, { note, decision } = {}) => {
    if (!user) return false
    const row = {
      user_id: user.id,
      path,
      unit,
      note: note?.trim() ? note.trim().slice(0, 4000) : null,
      decision: decision ?? null,
      updated_at: new Date().toISOString(),
    }
    const { error } = await supabase
      .from('discover_progress')
      .upsert(row, { onConflict: 'user_id,path,unit' })
    if (error) return false
    setProgress(prev => {
      const next = { ...prev, [unit]: { note: row.note, decision: row.decision, completed_at: prev[unit]?.completed_at ?? row.updated_at } }
      writeCache(user.id, cacheKey, next)
      return next
    })
    return true
  }, [user?.id, path, cacheKey])

  return { progress, loading, saveUnit, reload: load }
}
