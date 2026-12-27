import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { readCache, writeCache } from '../lib/swrCache'
import { userTimeZone } from '../lib/prayerDays'
import { useAuth } from './useAuth'

// Alles für „Mein Gebet“ in einem Aufruf (RPC get_my_prayer_overview, phase155).
export function usePrayerOverview() {
  const { user } = useAuth()
  const [data, setData] = useState(() => readCache(user?.id, 'prayerOverview') || null)
  const [error, setError] = useState(false)

  const reload = useCallback(async () => {
    if (!user?.id) return
    const { data: next, error: err } = await supabase.rpc('get_my_prayer_overview', { p_tz: userTimeZone() })
    if (err || !next || Array.isArray(next)) { setError(true); return } // letzten Stand behalten
    setError(false)
    setData(next)
    writeCache(user.id, 'prayerOverview', next)
  }, [user?.id])

  // Eigene Aktion sofort zeigen; der nächste Abruf gleicht ab
  const patch = useCallback(fn => setData(d => (d ? { ...d, ...fn(d) } : d)), [])

  useEffect(() => {
    reload()
    const onVisible = () => { if (!document.hidden) reload() }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [reload])
  return { data, error, reload, patch }
}
