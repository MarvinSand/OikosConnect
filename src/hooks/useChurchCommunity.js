import { useEffect, useReducer } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from './useAuth'
import { readCache, writeCache } from '../lib/swrCache'

// Gemeinde im Profil ↔ eigene Community (phase162). Der Text bleibt `profiles.church_name`, die Verknüpfung
// liefert der Server nur, wenn man Text und Community sehen darf und die Person noch Mitglied ist.
const cacheKey = userId => `church-community:${userId}`

// { id, name } | null (keine) | undefined (noch nicht geladen)
export function useChurchCommunity(userId, churchName) {
  const { user } = useAuth()
  const me = user?.id
  const active = !!(me && userId && churchName)
  const [, rerender] = useReducer(n => n + 1, 0)

  useEffect(() => {
    if (!active) return
    let alive = true
    supabase.rpc('get_church_community', { p_user: userId }).then(({ data, error }) => {
      if (error) return // letzten Stand behalten
      writeCache(me, cacheKey(userId), data?.[0] ?? null, { persist: userId === me })
      if (alive) rerender()
    })
    return () => { alive = false }
  }, [active, me, userId, churchName])

  return active ? readCache(me, cacheKey(userId)) : null
}

// Erst nach dem Speichern des Profils aufrufen: Der Server merkt sich den Text dazu. `null` löst die Verknüpfung.
export async function saveChurchCommunity(userId, community) {
  const { error } = await supabase.rpc('set_my_church_community', { p_community: community?.id ?? null })
  if (error) throw error
  writeCache(userId, cacheKey(userId), community ? { id: community.id, name: community.name } : null)
}
