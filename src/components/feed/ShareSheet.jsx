import CommonShareSheet from '../common/ShareSheet'
import { verseAttachmentFromRow, buildBibleLink } from '../../lib/bibleLink'
import { publicOrigin } from '../../lib/platform'
import { isAutoBody, sharedFromPost } from '../../lib/sharedContent'
import { postDesign, prayerDesign } from '../../lib/shareDesigns'
import { useAuth } from '../../hooks/useAuth'
import { useT } from '../../i18n'

// Teilen-Fenster für einen Feed-Post oder Kommentar (nutzt das gemeinsame ShareSheet).
// Kommentare an Gebeten (comment.note) kommen nur hierher, wenn Gebet und Kommentar offen sind.
export default function ShareSheet({ post, comment, onClose }) {
  const { t } = useT()
  const { user } = useAuth()
  const item = comment || post
  const postUrl = `${publicOrigin()}${comment ? `/${comment.note ? 'prayer' : 'feed'}/comment/${item.id}` : `/feed/post/${item.id}`}`
  const excerpt = (item.title || (isAutoBody(item.body) ? '' : item.body) || '').trim()
  // Beitrag ohne eigenen Text, der nur etwas weitergibt: gleich das Original teilen
  const original = !excerpt && post?.shared_kind ? post.shared : null
  const authorId = original ? original.author?.id : item.author_id
  const mine = !!user && authorId === user.id
  // Nur Öffentliches kommt in den Feed anderer oder als Bild nach draußen
  const open = (!post || post.is_public !== false) && (!original?.visibility || original.visibility === 'public' || mine)
  const design = !open || comment ? undefined
    : original && original.kind !== 'post' ? prayerDesign(original, mine, postUrl)
      : postDesign(original ? { ...original, profiles: original.author } : post, mine, postUrl)

  function buildMessage() {
    const parts = []
    if (item.title) parts.push(item.title)
    if (item.bible_reference) {
      parts.push(`📖 ${item.bible_reference}`)
      if (item.bible_verse) parts.push(`„${item.bible_verse}"`)
      const attachment = verseAttachmentFromRow(item)
      if (attachment?.book) parts.push(`${publicOrigin()}${buildBibleLink(attachment)}`)
    }
    if (item.body && !isAutoBody(item.body)) parts.push(item.body)
    parts.push(postUrl)
    return { type: 'text', text: parts.join('\n\n') }
  }

  return (
    <CommonShareSheet
      heading={comment ? t('Kommentar teilen') : t('Beitrag teilen')}
      preview={{ title: excerpt.slice(0, 120) || original?.title || original?.body?.slice(0, 120) || t('Beitrag'), subtitle: item.profiles?.full_name || item.profiles?.username, emoji: comment ? '💬' : '📰' }}
      url={postUrl}
      text={excerpt.slice(0, 200)}
      message={buildMessage}
      feed={comment ? { body: `${excerpt.slice(0, 200)}${excerpt ? '\n\n' : ''}${postUrl}` } : open && { shared: original || sharedFromPost(post) }}
      design={design}
      external={open}
      onClose={onClose}
    />
  )
}
