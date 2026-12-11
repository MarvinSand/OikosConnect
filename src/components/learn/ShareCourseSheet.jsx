import { useState, lazy, Suspense } from 'react'
import ShareEntitySheet from '../worldmap/ShareEntitySheet'
import BodyPortal from '../common/BodyPortal'
import { learnUrl } from '../../lib/shareLinks'
import { createFeedPost } from '../../hooks/useFeed'
import { useAuth } from '../../hooks/useAuth'
import { useToast } from '../../context/ToastContext'
import { useT } from '../../i18n'

const FeedPostSheet = lazy(() => import('../feed/FeedPostSheet'))

// Kurs teilen: in der App (Chats/Communities), im Feed oder als Link nach außen.
export default function ShareCourseSheet({ course, onClose }) {
  const { t } = useT()
  const { user } = useAuth()
  const { showToast } = useToast()
  const [feed, setFeed] = useState(false)
  const url = learnUrl(course.id)
  const title = `${course.emoji} ${t(course.title)}`
  const text = course.userMade
    ? t('Schau dir dieses Bibelstudium an: {title}', { title })
    : t('Schau dir diesen Kurs im Lernbereich an: {title}', { title })

  if (feed) {
    return (
      <BodyPortal><div style={{ position: 'fixed', inset: 0, zIndex: 120 }}><Suspense fallback={null}>
        <FeedPostSheet
          initialBody={`${text}\n${url}`}
          onClose={onClose}
          onSubmit={async data => {
            const post = await createFeedPost(user.id, data)
            if (post) { showToast(t('Beitrag geteilt 🙌')); onClose() }
            else showToast(t('Fehler beim Posten'), 'error')
          }}
        />
      </Suspense></div></BodyPortal>
    )
  }
  return <ShareEntitySheet title={title} heading={t('Bibelstudium teilen')} text={text} url={url} onClose={onClose} onFeed={() => setFeed(true)} />
}
