import { Home, HandHeart, Globe, BookOpen, User } from 'lucide-react'

// Haupt-Tabs für Handy (BottomNav) und PC (SideNav).
// news: welche Zahlen aus useNavCounts() am Tab erscheinen.
export const NAV_TABS = [
  { path: '/',         icon: Home,      label: 'Home',      match: ['/'],                               news: ['highlights'] },
  { path: '/friends',  icon: HandHeart, label: 'For You',   match: ['/friends', '/prayer', '/prayers'], news: ['feed', 'prayers'] },
  { path: '/worldmap', icon: Globe,     label: 'Weltkarte', match: ['/worldmap'],                       news: ['events'] },
  { path: '/bible',    icon: BookOpen,  label: 'Bibel',     match: ['/bible'],                          news: ['studies'] },
  { path: '/profile',  icon: User,      label: 'Profil',    match: ['/profile'],                        news: ['requests'] },
]

export function isTabActive(pathname, match) {
  return match.some(m => (m === '/' ? pathname === '/' : pathname === m || pathname.startsWith(m + '/')))
}

export const newsCount = (tab, counts) => tab.news.reduce((sum, k) => sum + (counts[k] || 0), 0)
