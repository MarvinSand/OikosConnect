import { supabase } from './supabase'
import { mediaUrl, uploadMedia } from './media'

// Eingesprochene Gebete für Personen der eigenen Oikos Map (phase165). Nur selbst lesbar,
// bleiben bei der Person, auch wenn das Anliegen später gelöscht wird (title = Anliegen von damals).
const TABLE = 'oikos_voice_prayers'
const FIELDS = 'id, title, audio_path, duration, created_at'
const toRecording = r => ({ id: r.id, title: r.title, path: r.audio_path, url: mediaUrl(r.audio_path), duration: r.duration, at: r.created_at })

// recording: { blob, duration } aus useVoiceRecorder, prayer: { id, title } oder nichts
export async function saveVoicePrayer({ userId, personId, prayer, recording }) {
  const { path } = await uploadMedia(recording.blob, userId, 'oikos-prayers', 'audio')
  const { data, error } = await supabase.from(TABLE).insert({
    person_id: personId, prayer_request_id: prayer?.id || null, title: prayer?.title?.slice(0, 500) || null,
    audio_path: path, duration: Math.max(1, Math.round(recording.duration)),
  }).select(FIELDS).single()
  if (error) { supabase.storage.from('media').remove([path]).catch(() => {}); throw error }
  return toRecording(data)
}

// Neueste zuerst
export async function loadVoicePrayers(personId) {
  const { data, error } = await supabase.from(TABLE).select(FIELDS).eq('person_id', personId).order('created_at', { ascending: false }).limit(500)
  if (error) throw error
  return (data || []).map(toRecording)
}

export async function deleteVoicePrayer({ id, path }) {
  const { error } = await supabase.from(TABLE).delete().eq('id', id)
  if (error) throw error
  await supabase.storage.from('media').remove([path]).catch(() => {})
}
