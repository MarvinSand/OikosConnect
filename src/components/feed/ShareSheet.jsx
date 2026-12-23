import CommonShareSheet from '../common/ShareSheet'
import { verseAttachmentFromRow, buildBibleLink } from '../../lib/bibleLink'
import { publicOrigin } from '../../lib/platform'
import { useT } from '../../i18n'

// Teilen-Fenster für einen Feed-Post oder Kommentar (nutzt das gemeinsame ShareSheet).
export default function ShareSheet({ post, comment, onClose }) {
  const { t } = useT()
  const item = comment || post
  const postUrl = `${publicOrigin()}${comment ? `/feed/comment/${item.id}` : `/feed/post/${item.id}`}`
  const excerpt = (item.title || item.body || '').trim()

  function buildMessage() {
    const parts = []
    if (item.title) parts.push(item.title)
    if (item.bible_reference) {
      parts.push(`📖 ${item.bible_reference}`)
      if (item.bible_verse) parts.push(`„${item.bible_verse}"`)
      const attachment = verseAttachmentFromRow(item)
      if (attachment?.book) parts.push(`${publicOrigin()}${buildBibleLink(attachment)}`)
    }
    if (item.body) parts.push(item.body)
    parts.push(postUrl)
    return { type: 'text', text: parts.join('\n\n') }
  }

  return (
    <CommonShareSheet
      heading={comment ? t('Kommentar teilen') : t('Beitrag teilen')}
      preview={{ title: excerpt.slice(0, 120) || t('Beitrag'), subtitle: item.profiles?.full_name || item.profiles?.username, emoji: comment ? '💬' : '📰' }}
      url={postUrl}
      text={excerpt.slice(0, 200)}
      message={buildMessage}
      feed={{ body: `${excerpt.slice(0, 200)}${excerpt ? '\n\n' : ''}${postUrl}` }}
      onClose={onClose}
    />
  )
}
