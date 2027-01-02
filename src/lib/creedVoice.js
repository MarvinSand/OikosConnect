import { supabase } from './supabase'
import { extFor, MAX_MEDIA_BYTES } from './media'
import { buildCues } from './creedCues'
import { isTitle } from './speech/creedMatch'

// Eigene Aufnahme eines Bekenntnisses (phase166): je Person und Bekenntnis eine, nur für einen
// selbst. Datei im privaten Bucket, daneben die Startzeit jeder Zeile fürs Mitlesen.
export const CREED_VOICE_BUCKET = 'creed-voices'
const BUCKET = CREED_VOICE_BUCKET

// Beginn je Zeile → [[Sekunde, Text], …] in der Reihenfolge des Textes. Wer eine Zeile ausgelassen
// oder später nachgeholt hat, hört sie nicht an dieser Stelle; die Zeiten steigen deshalb immer.
export function cuesOf(lines, begun, duration) {
  const spoken = lines.map((l, i) => ({ i, title: isTitle(l), body: l.body, at: begun.get(i) ?? null }))
  // Längste aufsteigende Folge: einzelne Ausreißer fallen weg, nicht der ganze Rest
  const real = spoken.filter(s => !s.title && s.at != null && s.at < duration)
  const best = real.map(() => 1), from = real.map(() => -1)
  real.forEach((s, j) => { for (let k = 0; k < j; k++) if (real[k].at < s.at && best[k] + 1 > best[j]) { best[j] = best[k] + 1; from[j] = k } })
  const keep = new Set()
  for (let j = best.indexOf(Math.max(...best)); j >= 0; j = from[j]) keep.add(real[j].i)
  const out = []
  let title = null
  for (const s of spoken) {
    if (s.title) { title = s; continue }
    if (!keep.has(s.i)) continue
    const last = out.length ? out[out.length - 1][0] : -1
    if (title) {
      // Die Überschrift beginnt dort, wo sie vorgelesen wurde, sonst kurz vor ihrer ersten Zeile
      const at = title.at != null && title.at > last && title.at < s.at ? title.at : Math.max(last + 0.01, s.at - 0.3)
      out.push([+Math.min(at, s.at - 0.01).toFixed(2), title.body]); title = null
    }
    out.push([+s.at.toFixed(2), s.body])
  }
  return out
}

const sign = async path => (await supabase.storage.from(BUCKET).createSignedUrl(path, 6 * 3600)).data?.signedUrl || null

async function withUrl(row) {
  if (!row) return null
  const url = await sign(row.audio_path)
  return url ? { id: row.id, path: row.audio_path, url, duration: Number(row.duration), cues: row.cues?.length ? buildCues(row.cues, Number(row.duration)) : null } : null
}

export async function loadCreedVoice(userId, creedId) {
  const { data, error } = await supabase.from('creed_voice_recordings').select('id, audio_path, duration, cues').eq('user_id', userId).eq('creed_id', creedId).maybeSingle()
  if (error) throw error
  return withUrl(data)
}

export async function loadCreedVoicePath(userId, creedId) {
  const { data } = await supabase.from('creed_voice_recordings').select('audio_path').eq('user_id', userId).eq('creed_id', creedId).maybeSingle()
  return data?.audio_path || null
}

export async function saveCreedVoice(userId, creedId, lines, { blob, duration, begun }, old) {
  if (blob.size > MAX_MEDIA_BYTES) throw new Error('too_large')
  const type = (blob.type || 'audio/mp4').split(';')[0]
  const path = `${userId}/${creedId}/${Date.now()}.${extFor(type)}`
  const { error } = await supabase.storage.from(BUCKET).upload(path, new Blob([blob], { type }), { contentType: type, upsert: false }) // ohne „;codecs=…“, sonst lehnt der Bucket ab
  if (error) throw error
  const row = { audio_path: path, duration: +duration.toFixed(2), cues: cuesOf(lines, begun, duration) }
  const write = old
    ? supabase.from('creed_voice_recordings').update(row).eq('id', old.id)
    : supabase.from('creed_voice_recordings').insert({ ...row, user_id: userId, creed_id: creedId })
  const { data, error: failed } = await write.select('id, audio_path, duration, cues').single()
  if (failed) { supabase.storage.from(BUCKET).remove([path]); throw failed }
  if (old) supabase.storage.from(BUCKET).remove([old.path])
  return withUrl(data)
}

export async function deleteCreedVoice(voice) {
  const { error } = await supabase.from('creed_voice_recordings').delete().eq('id', voice.id)
  if (error) throw error
  await supabase.storage.from(BUCKET).remove([voice.path])
}
