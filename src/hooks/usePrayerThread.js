import { useState, useEffect, useMemo } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from './useAuth'
import { groupEngagements, hasEngaged, withEngagement, saveEngagement, noteTarget } from '../lib/prayerEngagement'
import { useRefreshTick } from '../lib/pullRefresh'

// Kommentare eines Gebets (prayer_notes) in der Form der Feed-Kommentare, älteste zuerst,
// samt Herz, Repost und Gemerkt. `note` trägt das Original mit Foto, Ton, Versen usw.
export function usePrayerThread(notes) {
  const { user } = useAuth()
  const [marks, setMarks] = useState({})
  const ids = (notes || []).map(n => n.id).sort().join(',')

  const tick = useRefreshTick()
  useEffect(() => {
    if (!ids) return
    let gone = false
    supabase.from('prayer_engagements').select('note_id, user_id, action').in('note_id', ids.split(','))
      .then(({ data }) => { if (!gone && data) setMarks(groupEngagements(data, r => r.note_id)) })
    return () => { gone = true }
  }, [ids, tick])

  const comments = useMemo(() => [...(notes || [])]
    .sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
    .map(n => ({
      id: n.id, author_id: n.author_id, parent_id: n.reply_to_id, body: n.text, created_at: n.created_at, profiles: n.profiles,
      replyCount: notes.filter(x => x.reply_to_id === n.id).length,
      ...marks[n.id],
      note: n,
    })), [notes, marks])

  const set = (id, action, on) => setMarks(prev => ({ ...prev, [id]: withEngagement(prev[id], action, user.id, on) }))
  // Herz, Repost oder Merken umschalten; nicht gespeichert = Anzeige zurücknehmen
  async function toggle(id, action) {
    const on = !hasEngaged(marks[id], action, user.id)
    set(id, action, on)
    if (await saveEngagement(noteTarget(id), action, user.id, on)) set(id, action, !on)
  }

  return { comments, toggle, markBookmarked: id => set(id, 'bookmark', true) }
}
