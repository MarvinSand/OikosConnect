import { firstName } from '../components/common/Avatar'
import { formatStudyDate, nextStudyDate } from './studySchedule'
import { isAutoBody } from './sharedContent'
import { getLang, tr } from '../i18n'

// Inhalte für „Bild gestalten“ (components/share/ShareStudio.jsx), eine Funktion je Art.
// Fremde Gebete tragen nie einen Namen: Außerhalb der App weiß die Person nichts davon.

const plain = text => (text || '').replace(/\[([^\]]+)\]\((?:https?:)?[^)]*\)/g, '$1').replace(/\n{3,}/g, '\n\n').trim()
const person = p => (firstName(p) ? { name: firstName(p), avatar: p.avatar_url || null } : null)

export const prayerDesign = (prayer, mine, url) => ({
  kind: 'prayer', emoji: '🙏', label: tr('Gebetsanliegen'), ask: tr('Betest du mit?'), cta: tr('Bete mit in der App'), url,
  title: plain(prayer.title) || plain(prayer.description), text: prayer.title ? plain(prayer.description) : '',
  author: mine ? person(prayer.author) : null, foreign: !mine,
  hint: mine ? undefined : tr('Der Name bleibt weg. Achte darauf, dass auch der Text niemanden verrät.'),
})

const POST = { bibelstelle: ['📖', 'Bibelstelle'], zeugnis: ['🙌', 'Zeugnis'], frage: ['❓', 'Frage'], meilenstein: ['🏔', 'Meilenstein'], ermutigung: ['💛', 'Ermutigung'] }
export function postDesign(post, mine, url) {
  const body = isAutoBody(post.body) ? '' : plain(post.body)
  if (!post.title && !body) return undefined
  const [emoji, label] = POST[post.category] || ['💬', 'Gedanke']
  return {
    kind: 'post', emoji, label: tr(label), ask: tr('Was denkst du?'), cta: tr('Lies mehr in der App'), url,
    title: plain(post.title), text: body, author: person(post.profiles), foreign: !mine, photo: post.photo_url || null,
  }
}

export const verseDesign = ({ text, reference, version, url }) => ({
  kind: 'verse', emoji: '📖', label: tr('Bibelvers'), ask: tr('Vers für dich'), cta: tr('Lies mit in der App'), url, text: plain(text), reference, version,
})

export const eventDesign = (event, when, url) => ({
  kind: 'event', emoji: event.activity_emoji || '📅', label: tr('Event'), ask: tr('Bist du dabei?'), cta: tr('Mehr Infos in der App'), url,
  title: plain(event.title), text: plain(event.description), meta: when || undefined, photo: event.image_urls?.[0] || null,
})

export const churchDesign = (church, url) => ({
  kind: 'church', emoji: '🏠', label: tr('Gemeinde'), ask: tr('Komm vorbei!'), cta: tr('Finde uns in der App'), url,
  title: plain(church.name), text: plain(church.description), meta: church.address || undefined,
})

export function studyDesign(room, url) {
  const next = nextStudyDate(room)
  return {
    kind: 'study', emoji: '📖', label: tr('Bibelstudium'), ask: tr('Studierst du mit?'), cta: tr('Mach mit in der App'), url,
    title: plain(room.name), text: plain(room.description), meta: next ? formatStudyDate(next, getLang()) : undefined,
  }
}

export const creedDesign = (creed, lines, url) => ({
  kind: 'creed', emoji: '📜', label: tr('Bekenntnis'), ask: tr('Das glaube ich'), cta: tr('Sprich es mit in der App'), url,
  title: plain(creed.title), text: lines.map(l => (l.body || '').trim()).filter(l => l && !l.startsWith('§')).join('\n'),
})
