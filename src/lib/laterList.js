import { supabase } from './supabase'
import { listColumn } from './prayerModel'
import { LATER_LIST_NAME } from '../hooks/usePrayerLists'

// Ein Gebet merken: in die eigene Liste „Später beten“ legen (wird bei Bedarf angelegt).
// Ergebnis: ID der Liste. Doppelt eingetragen wird nichts.
export async function rememberPrayer(userId, kind, prayerId) {
  const { data: lists } = await supabase.from('prayer_lists').select('id, name').eq('user_id', userId)
  let listId = lists?.find(l => (l.name || '').toLowerCase() === LATER_LIST_NAME.toLowerCase())?.id
  if (!listId) {
    const { data, error } = await supabase.from('prayer_lists').insert({ user_id: userId, name: LATER_LIST_NAME, icon: '⏰', color: '#7A9E7E', sort_order: 0 }).select('id').single()
    if (error) throw error
    listId = data.id
  }
  const column = listColumn(kind)
  const { data: there } = await supabase.from('prayer_list_items').select('id').eq('list_id', listId).eq(column, prayerId).limit(1)
  if (!there?.length) {
    const { error } = await supabase.from('prayer_list_items').insert({ list_id: listId, [column]: prayerId })
    if (error) throw error
  }
  return listId
}
