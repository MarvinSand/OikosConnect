import { BookOpen, Flag, Globe, HandHeart, Heart, HelpCircle, Home, Map, MessageCircle, Sparkles, UserCheck, User } from 'lucide-react'
import { tr } from '../i18n'

// ════════════════════════════════════════════════════════════════════════
// Alles, was im gemeinsamen Feed („Für dich“) vorkommt: Farbe, Symbol, Name
// ════════════════════════════════════════════════════════════════════════
// Eine Stelle für Pillen, Karten, Filter und „Feed anpassen“. Farben kommen als
// CSS-Variable --k an die Elemente (Klassen .fy-… in foryou.css), damit Hell und
// Dunkel dieselbe Quelle nutzen.

export const PRAYER_KIND = 'gebet'

// key = Kategorie des Beitrags; 'gebet' = Gebetsanliegen
export const FEED_KINDS = [
  { key: 'gebet',       icon: HandHeart,     color: '#0A9BE8', get label() { return tr('Gebete') },       get one() { return tr('Gebet') } },
  { key: 'zeugnis',     icon: Sparkles,      color: '#FF9F0A', get label() { return tr('Zeugnisse') },    get one() { return tr('Zeugnis') } },
  { key: 'ermutigung',  icon: Heart,         color: '#FF5C8A', get label() { return tr('Ermutigung') },   get one() { return tr('Ermutigung') } },
  { key: 'bibelstelle', icon: BookOpen,      color: '#30B158', get label() { return tr('Bibelstellen') }, get one() { return tr('Bibelstelle') } },
  { key: 'frage',       icon: HelpCircle,    color: '#AF7BFF', get label() { return tr('Fragen') },       get one() { return tr('Frage') } },
  { key: 'meilenstein', icon: Flag,          color: '#5E7BFF', get label() { return tr('Meilensteine') }, get one() { return tr('Meilenstein') } },
  { key: 'sonstiges',   icon: MessageCircle, color: '#8E8E93', get label() { return tr('Sonstiges') },    get one() { return tr('Sonstiges') } },
]
const KIND_BY_KEY = Object.fromEntries(FEED_KINDS.map(k => [k.key, k]))
export const kindInfo = key => KIND_BY_KEY[key] || KIND_BY_KEY.sonstiges

// Art eines Beitrags. Antworten auf die Frage des Tages liegen in der DB unter „sonstiges“.
export function postKind(post) {
  if (post.question_id) return 'frage'
  return KIND_BY_KEY[post.category] ? post.category : 'sonstiges'
}

// Themen der Gebete (Spalte category), dieselben beim Erstellen, auf der Karte und im Filter
export const PRAYER_TOPICS = [
  { key: 'heilung',   emoji: '🌿', color: '#30B158', get label() { return tr('Heilung') } },
  { key: 'weisheit',  emoji: '🕊️', color: '#5E9BFF', get label() { return tr('Weisheit') } },
  { key: 'erweckung', emoji: '🔥', color: '#FF7A1A', get label() { return tr('Erweckung') } },
  { key: 'wahrheit',  emoji: '📖', color: '#AF7BFF', get label() { return tr('Wahrheit') } },
  { key: 'liebe',     emoji: '❤️', color: '#FF4D6A', get label() { return tr('Liebe') } },
  { key: 'sonstiges', emoji: '🙏', color: '#C99A2E', get label() { return tr('Sonstiges') } },
]
export const topicInfo = key => PRAYER_TOPICS.find(x => x.key === key) || null

// ── Gebete: von wem? ─────────────────────────────────────────────────────
// Filter in der Ansicht „Gebete“: ein Gebet kann in mehrere Kreise passen
// (Oikos-Anliegen eines Geschwisters steht unter „Geschwister“ und „Oikos“).
const inSource = (p, s) => (p.sources || [p.source]).includes(s)
export const PRAYER_CIRCLES = [
  { key: 'all',         icon: Globe,         color: '#0A9BE8', get label() { return tr('Alle') },        match: () => true },
  { key: 'own',         icon: User,          color: '#0A9BE8', get label() { return tr('Du') },          match: (p, uid) => p.ownerId === uid },
  { key: 'siblings',    icon: UserCheck,     color: '#30B158', get label() { return tr('Geschwister') }, match: p => inSource(p, 'sibling') },
  { key: 'oikos',       icon: Map,           color: '#FF9F0A', get label() { return tr('Oikos') },       match: p => inSource(p, 'oikos') || (p.kind === 'oikos' && p.isOwnMap) },
  { key: 'communities', icon: Home,          color: '#AF7BFF', get label() { return tr('Communities') }, match: p => inSource(p, 'community') || !!p.communityId },
  { key: 'shared',      icon: MessageCircle, color: '#FF5C8A', get label() { return tr('Geteilt') },     match: p => inSource(p, 'shared') },
]

// „Feed anpassen“: jedes Gebet gehört zu genau einer Gruppe, damit ein Schalter
// auch wirklich nur das ausblendet, was darauf steht.
export const PRAYER_GROUPS = [
  { key: 'own',         icon: User,      color: '#0A9BE8', get label() { return tr('Von dir') } },
  { key: 'siblings',    icon: UserCheck, color: '#30B158', get label() { return tr('Geschwister') } },
  { key: 'oikos',       icon: Map,       color: '#FF9F0A', get label() { return tr('Oikos Maps') } },
  { key: 'communities', icon: Home,      color: '#AF7BFF', get label() { return tr('Communities') } },
  { key: 'others',      icon: Globe,     color: '#8E8E93', get label() { return tr('Alle anderen') } },
]
export function prayerGroup(p, uid) {
  if (p.kind === 'oikos') return 'oikos'
  if (p.ownerId === uid) return 'own'
  if (p.communityId) return 'communities'
  return inSource(p, 'sibling') ? 'siblings' : 'others'
}
