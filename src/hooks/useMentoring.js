import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../lib/supabase'
import { readCache, writeCache } from '../lib/swrCache'
import { useAuth } from './useAuth'

const CACHE_KEY = 'learn:mentoring'
const MS_COLS = 'id, mentee_id, mentor_id, status, course, topics, message, shared_notes, room_id, conversation_id, decline_note, created_at, decided_at, offered_at'

// Mentoring im Lernbereich (phase129): eigene Mentor-Bewerbung + Mentorings
// (als Mentee und als Mentor). Schreiben nur über RPCs.
export function useMentoring() {
  const { user } = useAuth()
  const cached = readCache(user?.id, CACHE_KEY)
  const [state, setState] = useState(() => cached ?? { mentor: null, mentorships: [], people: {} })
  const [loading, setLoading] = useState(cached === undefined)

  const load = useCallback(async () => {
    if (!user) { setLoading(false); return }
    const [mp, ms] = await Promise.all([
      supabase.from('mentor_profiles').select('status, topics, bio, motivation, capacity, review_note, screening_room_id, created_at').eq('user_id', user.id).maybeSingle(),
      supabase.from('mentorships').select(MS_COLS).or(`mentee_id.eq.${user.id},mentor_id.eq.${user.id}`).order('created_at', { ascending: false }),
    ])
    if (mp.error || ms.error) { setLoading(false); return }
    const ids = [...new Set((ms.data || []).map(m => (m.mentee_id === user.id ? m.mentor_id : m.mentee_id)).filter(Boolean))]
    let people = {}
    if (ids.length) {
      const { data } = await supabase.from('profiles').select('id, full_name, username, avatar_url').in('id', ids)
      for (const p of data || []) people[p.id] = p
    }
    const next = { mentor: mp.data || null, mentorships: ms.data || [], people }
    setState(next)
    writeCache(user.id, CACHE_KEY, next)
    setLoading(false)
  }, [user?.id])

  useEffect(() => { load() }, [load])

  const rpc = useCallback(async (fn, args) => {
    const { data, error } = await supabase.rpc(fn, args)
    if (error) return { error: error.message || 'error' }
    return { data }
  }, [])

  const after = useCallback(async res => { if (!res.error) await load(); return res }, [load])

  return {
    ...state,
    loading,
    reload: load,
    apply: (topics, bio, motivation, capacity) =>
      rpc('apply_as_mentor', { p_topics: topics, p_bio: bio, p_motivation: motivation, p_capacity: capacity }).then(after),
    setPaused: paused => rpc('set_mentor_paused', { p_paused: paused }).then(after),
    suggest: (topics, limit = 6) => rpc('suggest_mentors', { p_topics: topics, p_limit: limit }),
    request: ({ mentorId, course, topics, message, notes }) =>
      rpc('request_mentor', { p_mentor: mentorId || null, p_course: course, p_topics: topics, p_message: message || null, p_notes: notes || null }).then(after),
    // Anfragenpool (phase133): Anfrage stellen → Mentoren übernehmen → Mentee entscheidet
    requestPool: ({ course, topics, message, notes }) =>
      rpc('request_mentor_pool', { p_course: course || null, p_topics: topics, p_message: message || null, p_notes: notes || null }).then(after),
    pool: () => rpc('mentor_request_pool', {}),
    claim: id => rpc('claim_mentee', { p_id: id }).then(after),
    respond: (id, accept) => rpc('respond_mentor_offer', { p_id: id, p_accept: accept }).then(after),
    decide: (id, accept, note) => rpc('decide_mentorship', { p_id: id, p_accept: accept, p_note: note || null }).then(after),
    end: id => rpc('end_mentorship', { p_id: id }).then(after),
    callRoom: id => rpc('mentorship_call_room', { p_id: id }),
  }
}

// Fehlercodes der RPCs → Text
export function mentoringError(t, code = '') {
  if (code.includes('no_mentor_available')) return t('Gerade ist kein passender Mentor frei. Versuch es bald wieder.')
  if (code.includes('already_requested')) return t('Du hast dazu schon eine offene Anfrage.')
  if (code.includes('no_capacity')) return t('Deine Plätze als Mentor sind gerade voll.')
  if (code.includes('not_open')) return t('Diese Anfrage ist nicht mehr offen.')
  if (code.includes('mentor_unavailable')) return t('Dieser Mentor nimmt gerade niemanden neu an.')
  if (code.includes('self')) return t('Du kannst nicht dein eigener Mentor sein.')
  return t('Das hat leider nicht geklappt. Bitte versuche es erneut.')
}
