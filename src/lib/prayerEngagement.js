import { supabase } from './supabase'
import { noteColumn } from './prayerModel'

// ─── Herz, Repost und Merken bei Gebeten und ihren Kommentaren (phase163) ───
// Eine Tabelle für alles: `action` = 'like' | 'repost' | 'bookmark', dazu genau
// ein Ziel. Likes und Reposts sieht, wer das Ziel sieht, Gemerktes nur man selbst.

export const prayerTarget = prayer => ({ [noteColumn(prayer.kind)]: prayer.id })
export const noteTarget = id => ({ note_id: id })

export const NO_ENGAGEMENT = { likes: [], reposts: [], bookmarked: false }

/** Zeilen der Tabelle → { [key]: { likes, reposts, bookmarked } }, keyOf(row) nennt das Ziel. */
export function groupEngagements(rows, keyOf) {
  const map = {}
  for (const row of rows || []) {
    const entry = (map[keyOf(row)] ||= { likes: [], reposts: [], bookmarked: false })
    if (row.action === 'like') entry.likes.push({ user_id: row.user_id })
    else if (row.action === 'repost') entry.reposts.push({ user_id: row.user_id })
    else entry.bookmarked = true
  }
  return map
}

export function hasEngaged(entry, action, userId) {
  if (action === 'bookmark') return !!entry?.bookmarked
  return (entry?.[action === 'like' ? 'likes' : 'reposts'] || []).some(x => x.user_id === userId)
}

/** Stand nach dem Antippen (für die sofortige Anzeige). */
export function withEngagement(entry, action, userId, on) {
  const now = entry || NO_ENGAGEMENT
  if (action === 'bookmark') return { ...now, bookmarked: on }
  const list = action === 'like' ? 'likes' : 'reposts'
  const rest = now[list].filter(x => x.user_id !== userId)
  return { ...now, [list]: on ? [...rest, { user_id: userId }] : rest }
}

/** Speichern. Rückgabe: Fehler oder null. */
export async function saveEngagement(target, action, userId, on) {
  const { error } = on
    ? await supabase.from('prayer_engagements').insert({ ...target, action, user_id: userId })
    : await supabase.from('prayer_engagements').delete().match({ ...target, action, user_id: userId })
  return error && error.code !== '23505' ? error : null // 23505 = steht schon da (zweites Gerät)
}
