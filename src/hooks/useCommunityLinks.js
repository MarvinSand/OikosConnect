import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../lib/supabase'
import { useRefresh } from '../lib/pullRefresh'

// Untergruppen: obere Community, Untergruppen, offene Anfragen (nur Admins sehen pending)
export function useCommunityLinks(communityId) {
  const [data, setData] = useState({ parent: null, children: [], pending: [] })
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    if (!communityId) return
    const { data: d, error } = await supabase.rpc('get_community_links', { p_community: communityId })
    if (!error && d) setData({ parent: d.parent || null, children: d.children || [], pending: d.pending || [] })
    setLoading(false)
  }, [communityId])

  useEffect(() => { load() }, [load])
  useRefresh(load)

  const request = async (childId, parentId) => {
    const { error } = await supabase.rpc('request_community_link', { p_child: childId, p_parent: parentId })
    if (!error) await load()
    return { error }
  }
  const invite = async (parentId, childId) => {
    const { error } = await supabase.rpc('invite_community_link', { p_parent: parentId, p_child: childId })
    if (!error) await load()
    return { error }
  }
  const addSub = async (parentId, childId) => {
    const { error } = await supabase.rpc('add_subcommunity', { p_parent: parentId, p_child: childId })
    if (!error) await load()
    return { error }
  }
  const decide = async (linkId, approve, mergeMembers = false) => {
    const { error } = await supabase.rpc('decide_community_link', { p_id: linkId, p_approve: approve, p_merge_members: mergeMembers })
    if (!error) await load()
    return { error }
  }
  const remove = async linkId => {
    const { error } = await supabase.rpc('remove_community_link', { p_id: linkId })
    if (!error) await load()
    return { error }
  }

  return { ...data, loading, reload: load, request, invite, addSub, decide, remove }
}
