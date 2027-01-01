import { useState, useEffect, useMemo } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from './useAuth'
import { readCache, writeCache } from '../lib/swrCache'
import { useRefreshTick } from '../lib/pullRefresh'

// Untergruppen-Hierarchie für Listen: childrenByParent (parentId → Kinder),
// parentOf (childId → { id, name }), childIds (alle Untergruppen).
export function useCommunityHierarchy() {
  const { user } = useAuth()
  const [rows, setRows] = useState(() => readCache(user?.id, 'communityHierarchy') ?? [])

  const tick = useRefreshTick()
  useEffect(() => {
    if (!user) return
    let cancelled = false
    supabase.rpc('get_community_hierarchy').then(({ data, error }) => {
      if (cancelled || error || !Array.isArray(data)) return
      setRows(data)
      writeCache(user.id, 'communityHierarchy', data)
    })
    return () => { cancelled = true }
  }, [user?.id, tick])

  return useMemo(() => {
    const childrenByParent = new Map()
    const parentOf = new Map()
    for (const r of rows) {
      const child = { ...r, memberCount: Number(r.member_count) }
      if (!childrenByParent.has(r.parent_id)) childrenByParent.set(r.parent_id, [])
      childrenByParent.get(r.parent_id).push(child)
      parentOf.set(r.id, { id: r.parent_id, name: r.parent_name })
    }
    for (const list of childrenByParent.values()) list.sort((a, b) => b.memberCount - a.memberCount || String(a.name).localeCompare(String(b.name)))
    return { childrenByParent, parentOf, childIds: new Set(parentOf.keys()) }
  }, [rows])
}
