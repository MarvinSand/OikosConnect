import { supabase } from './supabase'
import { readCache, writeCache } from './swrCache'

// Empfänger im Teilen-Fenster: Geschwister (Direktchat) und Communities (Community-Chat).
// → [{ key, name, avatar_url, community }] · key = Nutzer-ID bzw. `c:<Unterhaltung>`
const NAME = 'share-targets'
const RECENT = 'share-recent'

export const cachedShareTargets = userId => readCache(userId, NAME)

export async function loadShareTargets(userId) {
  const [friendships, memberships] = await Promise.all([
    supabase.from('friendships').select('requester_id, addressee_id').or(`requester_id.eq.${userId},addressee_id.eq.${userId}`).eq('status', 'accepted'),
    supabase.from('community_members').select('community_id, communities(id, name, avatar_url, region_key)').eq('user_id', userId),
  ])
  if (friendships.error) throw friendships.error
  if (memberships.error) throw memberships.error
  const ids = (friendships.data || []).map(f => (f.requester_id === userId ? f.addressee_id : f.requester_id))
  const communities = (memberships.data || []).map(m => m.communities).filter(Boolean)
  const [profiles, chats] = await Promise.all([
    ids.length ? supabase.from('profiles').select('id, username, full_name, avatar_url').in('id', ids) : { data: [] },
    communities.length ? supabase.from('conversations').select('id, community_id').eq('type', 'community').in('community_id', communities.map(c => c.id)) : { data: [] },
  ])
  if (profiles.error) throw profiles.error
  const chatOf = Object.fromEntries((chats.data || []).map(c => [c.community_id, c.id]))
  const byName = (a, b) => a.name.localeCompare(b.name)
  const list = [
    ...(profiles.data || []).map(p => ({ key: p.id, name: p.full_name || p.username || '?', avatar_url: p.avatar_url })).sort(byName),
    // automatische Regions-Gruppen (Deutschland, NRW …) ganz hinten
    ...communities.filter(c => chatOf[c.id]).sort((a, b) => !!a.region_key - !!b.region_key || byName(a, b))
      .map(c => ({ key: `c:${chatOf[c.id]}`, name: c.name, avatar_url: c.avatar_url, community: true })),
  ]
  writeCache(userId, NAME, list)
  return list
}

// Zuletzt genutzte Empfänger zuerst, sonst Geschwister A–Z, dann Communities
export function sortByRecent(userId, list) {
  const recent = readCache(userId, RECENT) || []
  const at = t => { const i = recent.indexOf(t.key); return i < 0 ? 999 : i }
  return [...list].sort((a, b) => at(a) - at(b))
}
export function rememberTargets(userId, keys) {
  const old = readCache(userId, RECENT) || []
  writeCache(userId, RECENT, [...new Set([...keys, ...old])].slice(0, 12))
}

// An alle ausgewählten Chats senden. build(convId) → Nachrichten-Felder; note = eigener Satz danach.
// → Zahl der erreichten Chats
export async function sendToTargets(userId, keys, build, note) {
  let ok = 0
  for (const key of keys) {
    try {
      let conv = key.startsWith('c:') ? key.slice(2) : null
      if (!conv) {
        const { data, error } = await supabase.rpc('start_direct_chat', { other_user_id: key })
        if (error || !data) continue
        conv = data
      }
      const fields = await build(conv)
      const { error } = await supabase.from('messages').insert({ conversation_id: conv, sender_id: userId, ...fields })
      if (error) continue
      ok++
      if (note) await supabase.from('messages').insert({ conversation_id: conv, sender_id: userId, type: 'text', text: note })
    } catch { /* nächster Empfänger */ }
  }
  if (ok) rememberTargets(userId, keys)
  return ok
}
