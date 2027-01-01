import { useState, useEffect } from 'react'
import { supabase } from '../lib/supabase'
import { getLocale } from '../i18n'
import { normalizePrayer, KIND_OIKOS, KIND_PERSONAL } from '../lib/prayerModel'
import { attachPrayerContext } from './usePrayerFeed'
import { useAuth } from './useAuth'
import { isRefreshing, useRefresh } from '../lib/pullRefresh'

export function useAnsweredPrayers() {
  const { user } = useAuth()
  const [answeredRequests, setAnsweredRequests] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!user) return
    load()
  }, [user?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  useRefresh(() => user && load())

  async function load() {
    if (!isRefreshing()) setLoading(true)
    const [{ data: personal, error: personalError }, { data: oikos, error: oikosError }] = await Promise.all([
      supabase.from('personal_prayer_requests')
        .select('*')
        .eq('owner_id', user.id)
        .eq('is_answered', true)
        .order('answered_at', { ascending: false, nullsFirst: false })
        .order('created_at', { ascending: false })
        .limit(50),
      supabase.from('prayer_requests')
        .select('*')
        .eq('owner_id', user.id)
        .eq('is_answered', true)
        .order('answered_at', { ascending: false, nullsFirst: false })
        .order('created_at', { ascending: false })
        .limit(50),
    ])

    if (personalError || oikosError) { setLoading(false); return }

    const all = [
      ...(personal || []).map(r => ({ ...r, _type: 'personal' })),
      ...(oikos || []).map(r => ({ ...r, _type: 'oikos' })),
    ].sort((a, b) => new Date(b.answered_at || b.created_at) - new Date(a.answered_at || a.created_at))

    // Autor, Person aus der Map und Community dazu, sonst steht nicht da, für wen es war
    const prayers = await attachPrayerContext(all.map(r => normalizePrayer(r, { kind: r._type === 'oikos' ? KIND_OIKOS : KIND_PERSONAL })), user.id)
    setAnsweredRequests(all.map((r, i) => ({ ...r, prayer: prayers[i] })))
    setLoading(false)
  }

  const byMonth = answeredRequests.reduce((acc, req) => {
    const date = new Date(req.answered_at || req.created_at)
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
    const label = date.toLocaleDateString(getLocale(), { month: 'long', year: 'numeric' }).toUpperCase()
    if (!acc[key]) acc[key] = { label, requests: [] }
    acc[key].requests.push(req)
    return acc
  }, {})

  async function markAnswered(requestId, type, { note = '', answeredAt = null, shareAsTestimony = false } = {}) {
    const table = type === 'personal' ? 'personal_prayer_requests' : 'prayer_requests'
    await supabase.from(table).update({
      is_answered: true,
      answered_at: answeredAt || new Date().toISOString(),
      answered_note: note?.trim() || null,
      share_as_testimony: shareAsTestimony,
    }).eq('id', requestId)
    await load()
  }

  async function unmarkAnswered(requestId, type) {
    const table = type === 'personal' ? 'personal_prayer_requests' : 'prayer_requests'
    await supabase.from(table).update({
      is_answered: false, answered_at: null, answered_note: null, share_as_testimony: false,
    }).eq('id', requestId)
    await load()
  }

  return {
    answeredRequests, byMonth, totalCount: answeredRequests.length,
    loading, markAnswered, unmarkAnswered, reload: load,
  }
}
