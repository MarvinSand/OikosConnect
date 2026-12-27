import { supabase } from './supabase'
import { tr } from '../i18n'
import { userTimeZone } from './prayerDays'
import { prayedNow } from '../hooks/useStreak'

// Gebetsketten (phase152): Eine Community betet mehrere Tage am Stück. Ein Tag zählt,
// sobald eine Person dabei war; ein Tag ohne Gebet lässt die Kette neu beginnen.

export const CHAIN_IDEAS = [
  ['⛪', 'Für unsere Community'], ['🌆', 'Für unsere Stadt'], ['✝️', 'Für Menschen ohne Jesus'],
  ['🏥', 'Für unsere Kranken'], ['👨‍👩‍👧', 'Für unsere Familien'], ['🔥', 'Für Erweckung'],
  ['🙌', 'Danke sagen'], ['🌍', 'Für verfolgte Geschwister'],
]
export const CHAIN_GOALS = [7, 14, 21, 30]

// Welcher Tag ist heute? Hat heute noch niemand gebetet, ist es der nächste.
export const chainDay = c => Math.min(c.goal_days, c.run + (c.today_people > 0 ? 0 : 1))

const TEXT = {
  not_a_member: 'Nur Mitglieder der Community können mitmachen.',
  banned: 'Dein Konto ist gerade eingeschränkt.',
  too_many_chains: 'In dieser Community laufen schon drei Gebetsketten.',
  rate_limited: 'Du hast heute schon mehrere Gebetsketten gestartet.',
  chain_ended: 'Diese Gebetskette ist schon zu Ende.',
}
export const chainError = e => tr(Object.entries(TEXT).find(([k]) => e?.message?.includes(k))?.[1] || 'Das hat nicht geklappt. Versuche es noch einmal.')

async function call(name, args) {
  const { data, error } = await supabase.rpc(name, args)
  if (error) throw error
  return data
}

export const createChain = ({ communityId, title, description, emoji, goal }) => call('create_prayer_chain', {
  p_community: communityId, p_title: title, p_description: description || null, p_emoji: emoji, p_goal: goal, p_tz: userTimeZone(),
})

export async function prayInChain(id) {
  const chain = await call('pray_in_chain', { p_chain: id })
  prayedNow()
  return chain
}

export const endChain = id => call('end_prayer_chain', { p_chain: id })
