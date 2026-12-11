import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../lib/supabase'
import { readCache, writeCache } from '../lib/swrCache'
import { progressKey } from '../lib/learn/courses'
import { useAuth } from './useAuth'

const CACHE_KEY = 'learn:progress'
const COLS = 'path, unit, answers, action, action_done_at, decision, completed_at, updated_at'

// Fortschritt im Lernbereich (alle Kurse, eine Abfrage). Tabelle `discover_progress`:
// eine Zeile pro abgeschlossener Lektion, nur für den Nutzer selbst lesbar.
// `progress` = { 'kurs/lektion': row }
export function useLearnProgress() {
  const { user } = useAuth()
  const [progress, setProgress] = useState(() => readCache(user?.id, CACHE_KEY) ?? {})
  const [loading, setLoading] = useState(() => readCache(user?.id, CACHE_KEY) === undefined)

  const commit = useCallback(next => {
    setProgress(next)
    if (user) writeCache(user.id, CACHE_KEY, next)
  }, [user?.id])

  const load = useCallback(async () => {
    if (!user) { setLoading(false); return }
    const { data, error } = await supabase.from('discover_progress').select(COLS).eq('user_id', user.id)
    setLoading(false)
    if (error) return // alten Stand behalten
    const map = {}
    for (const r of data || []) map[progressKey(r.path, r.unit)] = r
    commit(map)
  }, [user?.id, commit])

  useEffect(() => { load() }, [load])

  const saveLesson = useCallback(async (path, unit, { answers, action, decision }) => {
    if (!user) return false
    const cleanAnswers = Object.fromEntries(
      Object.entries(answers || {}).map(([k, val]) => [k, String(val).trim().slice(0, 2000)]).filter(([, val]) => val),
    )
    const prev = progress[progressKey(path, unit)]
    const act = action?.trim() ? action.trim().slice(0, 500) : null
    const row = {
      user_id: user.id,
      path,
      unit,
      answers: Object.keys(cleanAnswers).length ? cleanAnswers : null,
      action: act,
      action_done_at: act && act === prev?.action ? prev.action_done_at ?? null : null,
      decision: decision ?? null,
      updated_at: new Date().toISOString(),
    }
    const { data, error } = await supabase
      .from('discover_progress')
      .upsert(row, { onConflict: 'user_id,path,unit' })
      .select(COLS)
      .single()
    if (error) return false
    commit({ ...progress, [progressKey(path, unit)]: data })
    return true
  }, [user?.id, progress, commit])

  const setActionDone = useCallback(async (path, unit, done) => {
    if (!user) return false
    const key = progressKey(path, unit)
    const at = done ? new Date().toISOString() : null
    const { error } = await supabase
      .from('discover_progress')
      .update({ action_done_at: at })
      .eq('user_id', user.id).eq('path', path).eq('unit', unit)
    if (error) return false
    commit({ ...progress, [key]: { ...progress[key], action_done_at: at } })
    return true
  }, [user?.id, progress, commit])

  return { progress, loading, saveLesson, setActionDone, reload: load }
}
