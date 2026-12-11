import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../lib/supabase'
import { readCache, writeCache } from '../lib/swrCache'
import { progressKey } from '../lib/learn/courses'
import { useAuth } from './useAuth'

const CACHE_KEY = 'learn:progress'
const COLS = 'path, unit, answers, action, action_done_at, actions, decision, completed_at, updated_at'

// Schritte einer Lektion: neues Feld `actions` [{text, done_at, note}], Fallback alte Einzelspalte.
export function actionsOf(row) {
  if (!row) return []
  if (Array.isArray(row.actions) && row.actions.length) return row.actions
  if (row.action) return [{ text: row.action, done_at: row.action_done_at ?? null, note: '' }]
  return []
}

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

  const writeRow = useCallback(async (key, row) => {
    const { data, error } = await supabase
      .from('discover_progress')
      .upsert(row, { onConflict: 'user_id,path,unit' })
      .select(COLS)
      .single()
    if (error) return false
    setProgress(cur => {
      const next = { ...cur, [key]: data }
      writeCache(user.id, CACHE_KEY, next)
      return next
    })
    return true
  }, [user?.id])

  // actions: Liste von Texten; bestehende Häkchen/Notizen (gleicher Text) bleiben erhalten.
  const saveLesson = useCallback(async (path, unit, { answers, actions, decision }) => {
    if (!user) return false
    const cleanAnswers = Object.fromEntries(
      Object.entries(answers || {}).map(([k, val]) => [k, String(val).trim().slice(0, 2000)]).filter(([, val]) => val),
    )
    const key = progressKey(path, unit)
    const prevActs = actionsOf(progress[key])
    const texts = [...new Set((actions || []).map(a => String(a || '').trim().slice(0, 500)).filter(Boolean))].slice(0, 8)
    const acts = texts.map(text => {
      const old = prevActs.find(p => p.text === text)
      return { text, done_at: old?.done_at ?? null, note: old?.note ?? '' }
    })
    return writeRow(key, {
      user_id: user.id,
      path,
      unit,
      answers: Object.keys(cleanAnswers).length ? cleanAnswers : null,
      actions: acts,
      action: acts[0]?.text ?? null,
      action_done_at: acts[0]?.done_at ?? null,
      decision: decision ?? null,
      updated_at: new Date().toISOString(),
    })
  }, [user?.id, progress, writeRow])

  // Einen Schritt abhaken / Notiz ändern: patch = { done?: bool, note?: string }
  const updateAction = useCallback(async (path, unit, idx, patch) => {
    if (!user) return false
    const key = progressKey(path, unit)
    const row = progress[key]
    const acts = actionsOf(row).map(a => ({ ...a }))
    if (!acts[idx]) return false
    if ('done' in patch) acts[idx].done_at = patch.done ? new Date().toISOString() : null
    if ('note' in patch) acts[idx].note = String(patch.note || '').slice(0, 2000)
    // optimistisch
    setProgress(cur => ({ ...cur, [key]: { ...cur[key], actions: acts } }))
    const { error } = await supabase
      .from('discover_progress')
      .update({ actions: acts, action: acts[0]?.text ?? null, action_done_at: acts[0]?.done_at ?? null })
      .eq('user_id', user.id).eq('path', path).eq('unit', unit)
    if (error) { setProgress(cur => ({ ...cur, [key]: row })); return false }
    setProgress(cur => {
      const next = { ...cur, [key]: { ...cur[key], actions: acts, action: acts[0]?.text ?? null, action_done_at: acts[0]?.done_at ?? null } }
      writeCache(user.id, CACHE_KEY, next)
      return next
    })
    return true
  }, [user?.id, progress])

  return { progress, loading, saveLesson, updateAction, reload: load }
}
