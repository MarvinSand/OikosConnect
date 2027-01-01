import { supabase } from './supabase'

// ─── Das Herz an Beiträgen ───────────────────────────────────
// In `feed_reactions` stehen aus früheren Versionen auch 🙏 und „Amen“. Sie
// zählen als Herz mit, je Person höchstens eins. Wer sein Herz zurücknimmt,
// löscht alle eigenen Zeilen zu diesem Beitrag.

export function likeState(reactions, userId) {
  const people = new Set((reactions || []).map(r => r.user_id))
  return { liked: !!userId && people.has(userId), likeCount: people.size }
}

/** Liste nach dem Antippen des Herzens (für die sofortige Anzeige). */
export function toggledLike(reactions, postId, userId) {
  const rest = (reactions || []).filter(r => r.user_id !== userId)
  return likeState(reactions, userId).liked ? rest : [...rest, { post_id: postId, user_id: userId, type: 'heart' }]
}

/** Speichert den neuen Zustand. Rückgabe: Fehler oder null. */
export async function saveLike(postId, userId, like) {
  const { error } = like
    ? await supabase.from('feed_reactions').insert({ post_id: postId, user_id: userId, type: 'heart' })
    : await supabase.from('feed_reactions').delete().eq('post_id', postId).eq('user_id', userId)
  return error
}
