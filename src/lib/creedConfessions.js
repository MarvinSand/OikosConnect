import { supabase } from './supabase'
import { loadCreedVoicePath, CREED_VOICE_BUCKET } from './creedVoice'
import { forgetCreedTicks } from './creedTicks'

// Beim Übernehmen wandert nur das mit der App gelieferte Audio (offizielle Bekenntnisse) mit.
// Die eigene Aufnahme einer anderen Person bleibt bei ihr.
export function adoptedAudio(creed) {
  return creed.audio_path?.startsWith('/audio/') ? { audio_path: creed.audio_path, audio_duration: creed.audio_duration } : {}
}

// Abhaken: Zähler +1 und Verlaufs-Eintrag (ID clientseitig, damit der
// Eintrag sofort gelöscht werden kann, auch vor der Server-Antwort).
export async function addConfession(userId, creedId, nextCount, nowIso, logId) {
  await Promise.all([
    supabase.from('creed_confessions').upsert({
      user_id: userId, creed_id: creedId, count: nextCount, last_confessed_at: nowIso,
    }, { onConflict: 'user_id,creed_id' }),
    supabase.from('creed_confession_logs').insert({ id: logId, user_id: userId, creed_id: creedId, confessed_at: nowIso }),
  ])
}

// Einen einzelnen Verlaufs-Eintrag entfernen (versehentlich abgehakt):
// Zähler -1, last_confessed_at auf den neuesten verbleibenden Eintrag.
// Liefert den neuen Zeitpunkt des letzten Bekennens (oder null).
export async function removeConfessionLog(userId, creedId, logId, nextCount) {
  await supabase.from('creed_confession_logs').delete().eq('id', logId).eq('user_id', userId)
  const { data } = await supabase
    .from('creed_confession_logs')
    .select('confessed_at')
    .eq('user_id', userId)
    .eq('creed_id', creedId)
    .order('confessed_at', { ascending: false })
    .limit(1)
  const last = data?.[0]?.confessed_at ?? null
  await supabase.from('creed_confessions').upsert({
    user_id: userId, creed_id: creedId, count: nextCount, last_confessed_at: last,
  }, { onConflict: 'user_id,creed_id' })
  return last
}


// Angepinnt = Verweis auf das Original (Übernehmen ohne Änderung), keine Kopie.
export function pinCreed(userId, creedId) {
  return supabase.from('creed_pins').upsert({ user_id: userId, creed_id: creedId }, { onConflict: 'user_id,creed_id', ignoreDuplicates: true })
}

export function unpinCreed(userId, creedId) {
  return supabase.from('creed_pins').delete().eq('user_id', userId).eq('creed_id', creedId)
}

// Eigenes Bekenntnis endgültig löschen. Zeilen, Kommentare, Verlauf und Pins nimmt die Datenbank
// mit (on delete cascade), Kopien anderer bleiben. Die eigenen Dateien entfernt der Client gleich,
// was liegen bleibt, räumt der tägliche storage-cleanup weg.
export async function deleteCreed(userId, creed) {
  const voicePath = await loadCreedVoicePath(userId, creed.id).catch(() => null)
  const { error } = await supabase.from('creeds').delete().eq('id', creed.id).eq('user_id', userId)
  if (error) throw error
  forgetCreedTicks(userId, creed.id)
  const drop = (bucket, path) => supabase.storage.from(bucket).remove([path]).catch(() => {})
  if (voicePath) drop(CREED_VOICE_BUCKET, voicePath)
  if (creed.audio_path && !creed.audio_path.startsWith('/')) drop('media', creed.audio_path)
}

// Freiwillig: andere sehen, dass ich das bekenne, wie oft und wann zuletzt (erst sichtbar, wenn mindestens einmal abgehakt).
export function setShowConfession(userId, creedId, show) {
  return supabase.from('creed_confessions').upsert({ user_id: userId, creed_id: creedId, show_public: show }, { onConflict: 'user_id,creed_id' })
}

// Wer bekennt mit? Nur Personen, die das selbst freigegeben haben: { creedId: [Profil + times, last] }.
export async function loadConfessors(userId, creedIds) {
  if (!creedIds.length) return {}
  const { data, error } = await supabase
    .from('creed_confessions')
    .select('creed_id, user_id, count, last_confessed_at')
    .eq('show_public', true).gt('count', 0).neq('user_id', userId).in('creed_id', creedIds)
    .order('last_confessed_at', { ascending: false })
  if (error) throw error
  if (!data?.length) return {}
  const { data: profiles, error: profileError } = await supabase
    .from('profiles').select('id, username, full_name, avatar_url').in('id', [...new Set(data.map(r => r.user_id))])
  if (profileError) throw profileError
  const byId = Object.fromEntries((profiles || []).map(p => [p.id, p]))
  const out = {}
  for (const r of data) if (byId[r.user_id]) (out[r.creed_id] ||= []).push({ ...byId[r.user_id], times: r.count, last: r.last_confessed_at })
  return out
}
