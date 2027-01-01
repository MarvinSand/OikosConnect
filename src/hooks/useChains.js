import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { readCache, writeCache } from '../lib/swrCache'
import { useAuth } from './useAuth'
import { useRefresh } from '../lib/pullRefresh'

// Laufende (und in den letzten 7 Tagen geschaffte) Gebetsketten einer Community.
export function useChains(communityId) {
  const { user } = useAuth()
  const key = `chains:${communityId}`
  const [chains, setChains] = useState(() => readCache(user?.id, key) || null)

  const reload = useCallback(async () => {
    const { data, error } = await supabase.rpc('get_prayer_chains', { p_community: communityId })
    if (error || !Array.isArray(data)) return // letzten Stand behalten
    setChains(data)
    writeCache(user?.id, key, data)
  }, [communityId, user?.id, key])

  useEffect(() => { if (communityId) reload() }, [communityId, reload])
  useRefresh(() => communityId && reload())

  const put = c => setChains(prev => (prev?.some(x => x.id === c.id) ? prev.map(x => (x.id === c.id ? { ...x, ...c } : x)) : [c, ...(prev || [])]))
  const drop = id => setChains(prev => (prev || []).filter(x => x.id !== id))
  return { chains, reload, put, drop }
}
