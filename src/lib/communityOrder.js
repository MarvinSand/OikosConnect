// Reihenfolge der Communities auf der Startseite. Reine Funktionen.

const byName = (a, b) => String(a.name).localeCompare(String(b.name))
const bySize = (a, b) => (b.memberCount || 0) - (a.memberCount || 0) || byName(a, b)

// Letzte Bewegung: neueste Nachricht, sonst der eigene Beitritt (frisch Beigetretenes steht oben)
function lastActive(community, chats) {
  const times = [chats.get(community.id)?.lastMessage?.created_at, community.joinedAt].filter(Boolean).map(x => Date.parse(x) || 0)
  return Math.max(0, ...times)
}

// Eigene Communities: zuletzt aktive zuerst. Untergruppen stehen unter ihrer Obergruppe und
// ziehen sie mit nach oben; `mine` = selbst dabei, `others` = übrige Untergruppen.
// Mit `flat` (Suche) steht jede für sich.
export function orderMine(communities, { chats, childrenByParent, parentOf, flat = false }) {
  const byId = new Map(communities.map(c => [c.id, c]))
  return communities
    .filter(c => flat || !byId.has(parentOf.get(c.id)?.id))
    .map(community => {
      const children = flat ? [] : childrenByParent.get(community.id) || []
      const mine = children.filter(c => byId.has(c.id)).map(c => byId.get(c.id)).sort((a, b) => lastActive(b, chats) - lastActive(a, chats) || byName(a, b))
      return {
        community, mine,
        others: children.filter(c => !byId.has(c.id)),
        parentName: parentOf.get(community.id)?.name,
        at: Math.max(...[community, ...mine].map(c => lastActive(c, chats))),
      }
    })
    .sort((a, b) => b.at - a.at || byName(a.community, b.community))
}

// Eigene Regions-Gruppen: erst das Bundesland, dann das Land
export const orderMyRegions = list => [...list].sort((a, b) => b.region_key.startsWith('state:') - a.region_key.startsWith('state:') || byName(a, b))

// Entdecken: größte zuerst
export const orderDiscover = list => [...list].sort(bySize)

// Bundesländer nach Land gruppiert, das eigene Land zuerst
export function groupStates(states, countries, myCountryCodes) {
  const byCode = new Map()
  for (const c of states) {
    const code = c.region_key.split(':')[1]
    byCode.set(code, [...(byCode.get(code) || []), c])
  }
  return [...byCode.entries()]
    .map(([code, items]) => ({ code, label: countries.find(x => x.region_key === `country:${code}`)?.name || code, items: orderDiscover(items) }))
    .sort((a, b) => myCountryCodes.has(b.code) - myCountryCodes.has(a.code) || a.label.localeCompare(b.label))
}
