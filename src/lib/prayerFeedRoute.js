// Der gemeinsame Feed (pages/ForYou) hat vier Adressen. Die Adresse bestimmt, was er zeigt:
//   /friends?tab=feed (oder /friends)  alles gemischt („Alles“)
//   /prayers                           nur Gebete, mit Filtern
//   /friends?tab=feed&show=beitraege   nur Beiträge
//   /friends?tab=feed&show=zeugnis     nur eine Art (lib/feedKinds)
export const POSTS_VIEW = 'beitraege'

export function isPrayerFeedRoute(pathname, search) {
  if (pathname === '/prayers') return true
  if (pathname !== '/friends') return false
  const tab = new URLSearchParams(search).get('tab')
  return !['chats', 'friends', 'communities'].includes(tab)
}

export const feedPath = view =>
  view === 'gebet' ? '/prayers' : view === 'all' ? '/friends?tab=feed' : `/friends?tab=feed&show=${view}`
