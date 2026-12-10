import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from './useAuth'

export function useCommunityDetail(communityId) {
  const { user } = useAuth()
  const [community, setCommunity] = useState(null)
  const [members, setMembers] = useState([])
  const [conversationId, setConversationId] = useState(null)
  const [posts, setPosts] = useState([])
  const [events, setEvents] = useState([])
  const [myRsvps, setMyRsvps] = useState({})
  const [joinRequests, setJoinRequests] = useState([])
  const [questions, setQuestions] = useState([])
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    if (!communityId || !user) return
    setLoading(true)

    const [
      { data: communityData },
      { data: membersData },
      { data: convData },
      postsResult,
      eventsResult,
      joinRequestsResult,
      questionsResult,
    ] = await Promise.all([
      supabase.from('communities').select('*').eq('id', communityId).single(),
      supabase
        .from('community_members')
        .select('*')
        .eq('community_id', communityId)
        .order('joined_at'),
      supabase
        .from('conversations')
        .select('id')
        .eq('community_id', communityId)
        .eq('type', 'community')
        .maybeSingle(),
      supabase
        .from('community_posts')
        .select('id, title, content, is_pinned, created_at, author_id, moderation_hidden_at, profiles:author_id(id, username, full_name, is_christian)')
        .eq('community_id', communityId)
        .order('is_pinned', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(50),
      supabase
        .from('community_events')
        .select('id, title, description, starts_at, ends_at, location, created_by, created_at, recurrence_freq, recurrence_interval, recurrence_weekdays, recurrence_end_date, recurrence_dates')
        .eq('community_id', communityId)
        .or(`recurrence_freq.not.is.null,starts_at.gte.${new Date(Date.now() - 86400000 * 7).toISOString()}`)
        .order('starts_at')
        .limit(40),
      // RLS lässt Nicht-Admins nur ihre eigene Anfrage sehen – für sie kommt
      // hier höchstens 1 Zeile zurück, ungefährlich mitzuladen.
      supabase
        .from('community_join_requests')
        .select('id, user_id, status, message, created_at')
        .eq('community_id', communityId)
        .eq('status', 'pending')
        .order('created_at'),
      // RLS lässt nur Fragesteller + Mitglieder sehen.
      supabase
        .from('community_questions')
        .select('id, question, answer, status, asked_by, answered_by, answered_at, created_at')
        .eq('community_id', communityId)
        .order('created_at', { ascending: false }),
    ])

    setCommunity(communityData)
    setPosts(postsResult.data || [])

    // Mitglied? Die eigene Zeile ist per RLS immer lesbar; Nicht-Mitglieder
    // (öffentliche Community per QR/Entdecken) sehen nur Bio + Mitglieder.
    const isMember = (membersData || []).some(m => m.user_id === user.id)

    let finalMembers = []
    if (!isMember) {
      const { data: pub } = await supabase.rpc('get_community_members_public', { p_community_id: communityId })
      finalMembers = (pub || []).map(r => ({
        id: r.id, community_id: communityId, user_id: r.user_id, role: r.role, joined_at: r.joined_at,
        profile: { id: r.user_id, username: r.username, full_name: r.full_name, avatar_url: r.avatar_url, is_christian: r.is_christian, bio: r.bio },
      }))
      // Geschlecht (Bruder/Schwester) ergänzen – die RPC liefert es nicht mit
      if (finalMembers.length) {
        const { data: g } = await supabase.from('profiles').select('id, gender').in('id', finalMembers.map(m => m.user_id))
        const gm = Object.fromEntries((g || []).map(x => [x.id, x.gender]))
        finalMembers = finalMembers.map(m => ({ ...m, profile: { ...m.profile, gender: gm[m.user_id] } }))
      }
    } else if (membersData && membersData.length > 0) {
      const userIds = membersData.map(m => m.user_id)
      const { data: profs, error: profErr } = await supabase
        .from('profiles')
        .select('id, username, full_name, avatar_url, is_christian, gender, bio')
        .in('id', userIds)

      if (profErr) console.error('Error fetching profiles for members:', profErr)

      const profMap = {}
      if (profs) profs.forEach(p => { profMap[p.id] = p })
      finalMembers = membersData.map(m => ({ ...m, profile: profMap[m.user_id] }))
    }

    setMembers(finalMembers)

    const requests = joinRequestsResult.data || []
    if (requests.length > 0) {
      const { data: reqProfiles } = await supabase
        .from('profiles')
        .select('id, username, full_name, avatar_url, is_christian')
        .in('id', requests.map(r => r.user_id))
      const reqProfMap = Object.fromEntries((reqProfiles || []).map(p => [p.id, p]))
      setJoinRequests(requests.map(r => ({ ...r, profile: reqProfMap[r.user_id] || null })))
    } else {
      setJoinRequests([])
    }

    const questionRows = questionsResult.data || []
    if (questionRows.length > 0) {
      const askerIds = [...new Set(questionRows.map(q => q.asked_by))]
      const { data: askerProfiles } = await supabase
        .from('profiles')
        .select('id, username, full_name, avatar_url')
        .in('id', askerIds)
      const askerMap = Object.fromEntries((askerProfiles || []).map(p => [p.id, p]))
      setQuestions(questionRows.map(q => ({ ...q, asker: askerMap[q.asked_by] || null })))
    } else {
      setQuestions([])
    }

    const ev = eventsResult.data || []
    setEvents(ev)

    if (ev.length > 0) {
      const { data: rsvpData } = await supabase
        .from('event_participants')
        .select('event_id, status')
        .in('event_id', ev.map(e => e.id))
        .eq('user_id', user.id)
      const rsvpMap = {}
      for (const r of (rsvpData || [])) rsvpMap[r.event_id] = r.status
      setMyRsvps(rsvpMap)
    }

    if (!isMember) {
      setConversationId(null)
      setLoading(false)
      return
    }

    let resolvedConvId = convData?.id || null
    if (!resolvedConvId) {
      const { data: newConv } = await supabase
        .from('conversations')
        .insert({ type: 'community', community_id: communityId })
        .select('id')
        .single()
      resolvedConvId = newConv?.id || null
    }
    if (resolvedConvId && user?.id) {
      // Ensure user is in conversation_members so Beten-Tab can read community prayers
      supabase.from('conversation_members').upsert(
        { conversation_id: resolvedConvId, user_id: user.id, last_read_at: new Date().toISOString() },
        { onConflict: 'conversation_id,user_id' }
      )
    }
    setConversationId(resolvedConvId)

    setLoading(false)
  }, [communityId, user?.id])

  useEffect(() => {
    if (!communityId || !user) return
    load()
  }, [communityId, user?.id])

  const myMembership = members.find(m => m.user_id === user?.id)
  const isAdmin = myMembership?.role === 'admin'
  const isOwner = !!community && community.created_by === user?.id
  const adminCount = members.filter(m => m.role === 'admin').length

  async function changeRole(userId, role) {
    const member = members.find(m => m.user_id === userId)
    if (!member) return
    setMembers(prev => prev.map(m => m.user_id === userId ? { ...m, role } : m))
    const { error } = await supabase.from('community_members').update({ role }).eq('id', member.id)
    if (error) {
      setMembers(prev => prev.map(m => m.user_id === userId ? { ...m, role: member.role } : m))
      throw error
    }
  }

  async function removeMember(userId) {
    setMembers(prev => prev.filter(m => m.user_id !== userId))
    await supabase
      .from('community_members')
      .delete()
      .eq('community_id', communityId)
      .eq('user_id', userId)
  }

  // Beitrittsanfrage annehmen/ablehnen – läuft über die Security-Definer-RPC
  // (decide_join_request, optional mit Text), da direktes Einfügen in community_members für
  // request-Communities per RLS gesperrt ist.
  async function respondToJoinRequest(requestId, approve, note = null, history = 'all') {
    setJoinRequests(prev => prev.filter(r => r.id !== requestId))
    const { error } = await supabase.rpc('decide_join_request', {
      p_request_id: requestId, p_approve: approve, p_note: note || null, p_history: history,
    })
    if (error) { await load(); throw error }
    if (approve) await load()
  }

  // Frage an eine Gemeinde stellen – auch für Nicht-Mitglieder aufrufbar
  // (z.B. aus dem Karten-Pin-Sheet), daher kein Zugriff auf `members`.
  async function askQuestion(question) {
    const { data, error } = await supabase
      .from('community_questions')
      .insert({ community_id: communityId, asked_by: user.id, question })
      .select('id, question, answer, status, asked_by, answered_by, answered_at, created_at')
      .single()
    if (!error && data) {
      setQuestions(prev => [{ ...data, asker: null }, ...prev])
    }
    return { error }
  }

  async function answerQuestion(questionId, answer) {
    setQuestions(prev => prev.map(q => q.id === questionId
      ? { ...q, answer, status: 'answered', answered_by: user.id, answered_at: new Date().toISOString() }
      : q))
    const { error } = await supabase
      .from('community_questions')
      .update({ answer, status: 'answered', answered_by: user.id, answered_at: new Date().toISOString() })
      .eq('id', questionId)
    if (error) await load()
    return { error }
  }

  async function updateCommunity(updates) {
    const { data, error } = await supabase
      .from('communities')
      .update(updates)
      .eq('id', communityId)
      .select('*')
      .single()
    if (!error && data) {
      setCommunity(data)
    }
    return { error, data }
  }

  async function createPost({ title, content, is_pinned = false }) {
    const tempId = `temp-${Date.now()}`
    const myProfile = members.find(m => m.user_id === user.id)?.profile
    const optimistic = {
      id: tempId, title: title || null, content, is_pinned,
      author_id: user.id, created_at: new Date().toISOString(), profiles: myProfile || null,
    }
    setPosts(prev => is_pinned ? [optimistic, ...prev] : [optimistic, ...prev])

    const { data, error } = await supabase
      .from('community_posts')
      .insert({ community_id: communityId, author_id: user.id, title: title || null, content, is_pinned })
      .select('id, title, content, is_pinned, created_at, author_id, moderation_hidden_at, profiles:author_id(id, username, full_name, is_christian)')
      .single()

    if (!error && data) {
      setPosts(prev => prev.map(p => p.id === tempId ? data : p))
    } else {
      setPosts(prev => prev.filter(p => p.id !== tempId))
    }
    return { error }
  }

  async function deletePost(postId) {
    setPosts(prev => prev.filter(p => p.id !== postId))
    await supabase.from('community_posts').delete().eq('id', postId)
  }

  async function togglePinPost(postId, isPinned) {
    setPosts(prev => prev.map(p => p.id === postId ? { ...p, is_pinned: isPinned } : p))
    await supabase.from('community_posts').update({ is_pinned: isPinned }).eq('id', postId)
  }

  async function createEvent(eventData) {
    const { data, error } = await supabase
      .from('community_events')
      .insert({ ...eventData, community_id: communityId, created_by: user.id })
      .select('id, title, description, starts_at, ends_at, location, created_by, created_at, recurrence_freq, recurrence_interval, recurrence_weekdays, recurrence_end_date, recurrence_dates')
      .single()
    if (!error && data) {
      setEvents(prev => [...prev, data].sort((a, b) => new Date(a.starts_at) - new Date(b.starts_at)))
    }
    return { error }
  }

  async function deleteEvent(eventId) {
    setEvents(prev => prev.filter(e => e.id !== eventId))
    await supabase.from('community_events').delete().eq('id', eventId)
  }

  async function rsvpEvent(eventId, status) {
    const prevStatus = myRsvps[eventId]
    if (status === null) {
      setMyRsvps(r => { const n = { ...r }; delete n[eventId]; return n })
      await supabase.from('event_participants').delete().eq('event_id', eventId).eq('user_id', user.id)
    } else {
      setMyRsvps(r => ({ ...r, [eventId]: status }))
      const { error } = await supabase
        .from('event_participants')
        .upsert({ event_id: eventId, user_id: user.id, status }, { onConflict: 'event_id,user_id' })
      if (error) {
        if (prevStatus !== undefined) {
          setMyRsvps(r => ({ ...r, [eventId]: prevStatus }))
        } else {
          setMyRsvps(r => { const n = { ...r }; delete n[eventId]; return n })
        }
      }
    }
  }

  return {
    community, members, myMembership, isAdmin, isOwner, adminCount,
    loading, conversationId, reload: load, changeRole, removeMember,
    posts, createPost, deletePost, togglePinPost,
    events, myRsvps, createEvent, deleteEvent, rsvpEvent,
    updateCommunity, joinRequests, respondToJoinRequest,
    questions, askQuestion, answerQuestion,
  }
}
