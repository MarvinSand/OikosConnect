import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from './useAuth'
import { readCache, writeCache } from '../lib/swrCache'

// Eigener Name + Bild für kleine Fenster (Beitrag teilen, Bild gestalten)
export function useProfileCard() {
  const { user } = useAuth()
  const [me, setMe] = useState(() => readCache(user?.id, 'me-card') ?? { id: user?.id, full_name: user?.user_metadata?.full_name || '' })
  useEffect(() => {
    if (!user) return
    let off = false
    supabase.from('profiles').select('id, full_name, username, avatar_url').eq('id', user.id).maybeSingle()
      .then(({ data }) => { if (data && !off) { setMe(data); writeCache(user.id, 'me-card', data) } }, () => {})
    return () => { off = true }
  }, [user?.id]) // eslint-disable-line react-hooks/exhaustive-deps
  return me
}
