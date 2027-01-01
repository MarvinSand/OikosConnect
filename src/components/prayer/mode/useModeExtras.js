import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../../../lib/supabase'
import { rememberPrayer } from '../../../lib/laterList'
import { deleteNote, loadNotesFor, saveNote } from '../../../lib/privateNotes'

const inList = (query, ids) => query.or(`prayer_request_id.in.(${ids}),personal_prayer_request_id.in.(${ids})`)
const idOf = row => row.personal_prayer_request_id || row.prayer_request_id

// Gemerkte Gebete und private Notizen zu den Anliegen `ids` (Ergebnis je Gebets-ID)
export function useModeExtras(userId, ids) {
  const [saved, setSaved] = useState({}) // Gebet → Listen-IDs
  const [notes, setNotes] = useState({}) // Gebet → { id, text }
  const key = ids.join(',')

  useEffect(() => {
    if (!userId || !key) return undefined
    let stop = false
    inList(supabase.from('prayer_list_items').select('list_id, prayer_request_id, personal_prayer_request_id, prayer_lists!inner(user_id)').eq('prayer_lists.user_id', userId), key)
      .then(({ data }) => {
        if (stop || !data) return
        const map = {}
        data.forEach(r => { (map[idOf(r)] ||= []).push(r.list_id) })
        setSaved(s => ({ ...map, ...s }))
      })
    loadNotesFor(userId, key).then(map => { if (!stop) setNotes(n => ({ ...map, ...n })) })
    return () => { stop = true }
  }, [userId, key])

  const markSaved = useCallback((id, listId) => setSaved(s => ({ ...s, [id]: [...new Set([...(s[id] || []), listId])] })), [])

  const remember = useCallback(async (kind, id) => markSaved(id, await rememberPrayer(userId, kind, id)), [userId, markSaved])

  const writeNote = useCallback(async (kind, id, text) => {
    const old = notes[id]
    if (!text.trim()) {
      if (old) await deleteNote(old.id)
      setNotes(n => ({ ...n, [id]: null }))
      return
    }
    const row = await saveNote({ kind, prayerId: id, text, noteId: old?.id })
    setNotes(n => ({ ...n, [id]: row }))
  }, [notes])

  return { saved, notes, remember, markSaved, writeNote }
}
