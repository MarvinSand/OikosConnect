import BodyPortal from '../common/BodyPortal'
import FeedPostSheet from '../feed/FeedPostSheet'
import { createFeedPost } from '../../hooks/useFeed'
import { useAuth } from '../../hooks/useAuth'
import { useToast } from '../../context/ToastContext'
import { haptic } from '../../lib/haptics'
import { useT } from '../../i18n'

// Vorausgefülltes Beitrags-Fenster, von überall aus (Zeugnis, Event-Foto, Verskarte)
export default function QuickPost({ onClose, onPosted, ...initial }) {
  const { t } = useT()
  const { user } = useAuth()
  const { showToast } = useToast()
  return (
    <BodyPortal>
      <div onClick={e => e.stopPropagation()} style={{ position: 'fixed', inset: 0, zIndex: 10010 }}>
        <FeedPostSheet {...initial} onClose={onClose} onSubmit={async data => {
          const post = user ? await createFeedPost(user.id, data) : null
          if (!post) { showToast(t('Fehler beim Posten'), 'error'); return }
          haptic('success')
          showToast(t('Beitrag geteilt 🙌'))
          onPosted?.(post)
          onClose()
        }} />
      </div>
    </BodyPortal>
  )
}
