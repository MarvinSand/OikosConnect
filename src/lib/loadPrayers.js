import { supabase } from './supabase'
import { normalizePrayer, KIND_OIKOS, KIND_PERSONAL } from './prayerModel'
import { attachPrayerContext } from '../hooks/usePrayerFeed'

/**
 * Gebete zu Zeilen mit `request_id` (persönlich) oder `prayer_request_id` (Oikos) laden,
 * in derselben Reihenfolge und mit Herkunft. Was man nicht (mehr) sehen darf, fehlt.
 */
export async function loadPrayers(rows, userId) {
  const personal = rows.map(r => r.request_id).filter(Boolean)
  const oikos = rows.map(r => r.prayer_request_id).filter(Boolean)
  const [p, o] = await Promise.all([
    personal.length ? supabase.from('personal_prayer_requests').select('*, profiles!owner_id(id, username, full_name, gender, is_christian, avatar_url)').in('id', personal) : { data: [] },
    // Ohne Profil-Embed: owner_id verweist hier auf auth.users, den Autor ergänzt attachPrayerContext
    oikos.length ? supabase.from('prayer_requests').select('*').in('id', oikos) : { data: [] },
  ])
  const byId = new Map([
    ...(p.data || []).map(row => [row.id, normalizePrayer(row, { kind: KIND_PERSONAL })]),
    ...(o.data || []).map(row => [row.id, normalizePrayer(row, { kind: KIND_OIKOS })]),
  ])
  return attachPrayerContext(rows.map(r => byId.get(r.request_id || r.prayer_request_id)).filter(Boolean), userId)
}
