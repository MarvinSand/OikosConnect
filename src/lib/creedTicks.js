import { useCallback, useMemo, useRef, useSyncExternalStore } from 'react'
import { isTitle } from './speech/creedMatch'

// Haken je Zeile eines Bekenntnisses: nur für heute und nur auf diesem Gerät. Ist alles abgehakt,
// zählt das Bekenntnis als einmal bekannt (creed_confessions), und das sehen auf Wunsch auch andere.
const cache = new Map()
const subs = new Set()
const EMPTY = { ids: [], counted: false }
const keyOf = (userId, creedId) => `oikos_creed_lines:${userId}:${creedId}`
const today = () => new Date().toDateString()

function read(key) {
  const hit = cache.get(key)
  if (hit && (hit === EMPTY || hit.day === today())) return hit
  let value = EMPTY
  try { const v = JSON.parse(localStorage.getItem(key)); if (v?.day === today() && Array.isArray(v.ids)) value = v } catch { /* dann ohne Haken */ }
  cache.set(key, value)
  return value
}
function write(key, value) {
  cache.set(key, value)
  try { if (value === EMPTY) localStorage.removeItem(key); else localStorage.setItem(key, JSON.stringify(value)) } catch { /* gilt dann nur jetzt */ }
  subs.forEach(f => f())
}
export const forgetCreedTicks = (userId, creedId) => write(keyOf(userId, creedId), EMPTY)
const subscribe = f => { subs.add(f); return () => subs.delete(f) }

export function useCreedTicks(userId, creedId, lines, onComplete) {
  const key = keyOf(userId, creedId)
  const state = useSyncExternalStore(subscribe, () => read(key))
  const finished = useRef(onComplete); finished.current = onComplete
  const ids = useMemo(() => (lines || []).filter(l => !isTitle(l)).map(l => l.id), [lines])
  const ticked = useMemo(() => new Set(state.ids.filter(id => ids.includes(id))), [state, ids])

  const tick = useCallback(list => {
    const now = read(key)
    const next = new Set(now.ids.filter(id => ids.includes(id)))
    for (const id of list) if (ids.includes(id)) next.add(id)
    const full = ids.length > 0 && next.size === ids.length
    write(key, { day: today(), ids: [...next], counted: now.counted || full })
    if (full && !now.counted) finished.current?.()
  }, [key, ids])
  const untick = useCallback(id => { const now = read(key); write(key, { ...now, day: today(), ids: now.ids.filter(x => x !== id) }) }, [key])
  const reset = useCallback(() => write(key, EMPTY), [key])

  return { ticked, have: ticked.size, need: ids.length, tick, untick, reset }
}
