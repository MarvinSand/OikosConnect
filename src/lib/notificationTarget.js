import { buildBibleLink } from './bibleLink'
import { safePath } from './safePath'

// Geteilt zwischen NotificationsPage und den In-App-Pop-ups (InAppNotices.jsx).
// Derive the best navigation target for a notification (only paths inside the app)
export function resolveDestination(n, currentUserId) {
  return safePath(destinationOf(n, currentUserId))
}

function destinationOf(n, currentUserId) {
  // oikos_entry / prayer_shared / prayer_log carry map_id + person_id in `data`
  // so we can deep-link straight into the map and open that person's sheet
  const { map_id, person_id, map_owner_id, request_id, requester_id, post_id, conversation_id } = n.data || {}

  if (n.type === 'message' && conversation_id) return `/chat/${conversation_id}`
  // Neue Community-Typen und friend_accepted liefern ihr Ziel direkt in data.url
  if (n.data?.url && ['community_join_request', 'community_join_decision', 'community_link_request', 'community_link_decision', 'community_challenge', 'community_question', 'community_answer', 'community_event', 'friend_accepted', 'study_reminder', 'feedback_reply', 'post_reaction', 'post_comment', 'prayer_comment', 'prayer_chain', 'live_prayer'].includes(n.type)) return n.data.url
  if (n.type === 'bible_note_comment' && n.data?.book) {
    return buildBibleLink({ bibleId: n.data.bible_id, book: n.data.book, chapter: n.data.chapter, verseStart: n.data.verse_start, verseEnd: n.data.verse_end })
  }
  if (n.type === 'feed_post' && post_id) return `/feed/post/${post_id}`
  if (map_id && (n.type === 'oikos_entry' || n.type === 'prayer_shared' || n.type === 'prayer_log' || n.type === 'prayer_reminder')) {
    const base = map_owner_id && map_owner_id !== currentUserId
      ? `/user/${map_owner_id}/map/${map_id}`
      : `/map/${map_id}`
    return person_id ? `${base}?openPerson=${person_id}` : base
  }

  // Personal (non-oikos) prayer request shared with friends / „hat für dich gebetet“
  if ((n.type === 'prayer_shared' || n.type === 'prayer_log') && request_id) return `/prayer/${request_id}`
  if (n.type === 'prayer_shared' && requester_id) return `/user/${requester_id}`

  // Friend request → the requester's profile (also reachable via the
  // dedicated "Profil ansehen" button rendered for this type)
  if (n.type === 'friend_request' && requester_id) return `/user/${requester_id}`

  // Birthday reminder → the person's profile
  if (n.type === 'birthday' && person_id) return `/user/${person_id}`

  // If there's an explicit related_url, use it
  if (n.related_url) return n.related_url

  // Fallback by type (older notifications without `data`)
  switch (n.type) {
    case 'friend_request':
    case 'friend_accepted':
      return '/friends'
    case 'community_invite':
    case 'community_event':
      return '/friends'
    case 'prayer_shared':
    case 'prayer_log':
    case 'sibling_requests_reminder':
      return '/prayers'
    case 'weekly_digest':
      return '/prayer/stats'
    case 'oikos_entry':
      return '/'
    default:
      return null
  }
}
