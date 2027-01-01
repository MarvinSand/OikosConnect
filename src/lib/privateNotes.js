import { supabase } from './supabase'
import { listColumn } from './prayerModel'

// Private Notizen zu Gebeten (phase164): eine je Nutzer und Gebet, nur selbst sichtbar.
// Kein upsert: die Eindeutigkeit sind partielle Indizes.
export const NOTE_MAX = 4000
const TABLE = 'prayer_private_notes'

// ids: kommagetrennte Gebets-IDs → { [Gebets-ID]: { id, text } }
export async function loadNotesFor(userId, ids) {
  const { data } = await supabase.from(TABLE).select('id, text, prayer_request_id, personal_prayer_request_id')
    .eq('user_id', userId).or(`prayer_request_id.in.(${ids}),personal_prayer_request_id.in.(${ids})`)
  return Object.fromEntries((data || []).map(r => [r.personal_prayer_request_id || r.prayer_request_id, { id: r.id, text: r.text }]))
}

export async function saveNote({ kind, prayerId, text, noteId }) {
  const value = text.trim().slice(0, NOTE_MAX)
  const change = id => supabase.from(TABLE).update({ text: value, updated_at: new Date().toISOString() }).eq('id', id).select('id, text').single()
  let res = noteId ? await change(noteId) : await supabase.from(TABLE).insert({ [listColumn(kind)]: prayerId, text: value }).select('id, text').single()
  if (res.error?.code === '23505') { // auf einem anderen Gerät schon angelegt
    const { data } = await supabase.from(TABLE).select('id').eq(listColumn(kind), prayerId).single()
    if (data) res = await change(data.id)
  }
  if (res.error) throw res.error
  return res.data
}

export async function deleteNote(id) {
  const { error } = await supabase.from(TABLE).delete().eq('id', id)
  if (error) throw error
}

// Alle eigenen Notizen für „Mein Gebet“. Ist das Gebet weg oder nicht mehr sichtbar, bleibt nur der Text.
export async function loadMyNotes(userId) {
  const { data, error } = await supabase.from(TABLE)
    .select('id, text, updated_at, prayer_requests(id, title, person_id, oikos_people!person_id(name, map_id)), personal_prayer_requests(id, title)')
    .eq('user_id', userId).order('updated_at', { ascending: false }).limit(100)
  if (error) throw error
  return data || []
}
