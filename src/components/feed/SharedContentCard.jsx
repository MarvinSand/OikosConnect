import { useNavigate } from 'react-router-dom'
import { CheckCircle2, ChevronRight, HandHeart, Image, Lock, Mic, Repeat2, Video } from 'lucide-react'
import Avatar, { personName } from '../common/Avatar'
import { isAutoBody, isPrayerKind, sharedPath, useSharedContent } from '../../lib/sharedContent'
import { categoryEmoji, timeAgo } from '../../lib/prayerModel'
import { useT } from '../../i18n'
import './shared.css'

// Eingebettetes Original in einem Beitrag: „Gebetsanliegen von …“ bzw. ein zitierter Beitrag.
// Tippen öffnet das Original. post: Beitrag aus einer Liste (lädt bei Bedarf nach).
export default function SharedContentCard({ post }) {
  const content = useSharedContent(post)
  if (!content) return null
  return <SharedCard kind={content.kind} shared={content.shared} />
}

// interactive=false: reine Vorschau (Beitrag erstellen)
export function SharedCard({ kind, shared, interactive = true }) {
  const { t } = useT()
  const navigate = useNavigate()
  const prayer = isPrayerKind(kind)

  if (!shared) {
    return (
      <div className="shared-card is-gone" onClick={e => e.stopPropagation()}>
        <Lock size={16} aria-hidden style={{ flexShrink: 0 }} />
        <span>{prayer ? t('Dieses Gebetsanliegen ist nicht mehr verfügbar oder nicht für dich freigegeben.') : t('Dieser Beitrag ist nicht mehr verfügbar oder nicht für dich freigegeben.')}</span>
      </div>
    )
  }

  const text = prayer ? shared.description : isAutoBody(shared.body) ? '' : shared.body
  const open = e => { e.stopPropagation(); navigate(sharedPath(shared)) }
  const MediaIcon = shared.media_type === 'audio' ? Mic : shared.media_type === 'video' ? Video : null
  const props = interactive
    ? { role: 'link', tabIndex: 0, onClick: open, onKeyDown: e => { if (e.key === 'Enter') open(e) } }
    : {}
  return (
    <div className={`shared-card${prayer ? ' is-prayer' : ''}${interactive ? ' press-scale' : ''}`} {...props}>
      <div className="shared-kind">
        {prayer ? <HandHeart size={15} aria-hidden /> : <Repeat2 size={15} aria-hidden />}
        <span>{prayer ? t('Gebetsanliegen') : t('Geteilter Beitrag')}</span>
        {shared.is_answered && <span className="shared-answered"><CheckCircle2 size={13} aria-hidden />{t('Erhört')}</span>}
      </div>
      <div className="shared-author">
        <Avatar person={shared.author} size={26} />
        <span className="shared-name">{personName(shared.author) || t('Geschwister')}</span>
        <span className="shared-time">· {timeAgo(shared.created_at)}</span>
      </div>
      <div className="shared-main">
        <div style={{ flex: 1, minWidth: 0 }}>
          {shared.title && <p className="shared-title">{prayer && categoryEmoji(shared.category) ? `${categoryEmoji(shared.category)} ` : ''}{shared.title}</p>}
          {text && <p className="shared-text">{text}</p>}
          {!prayer && shared.bible_reference && !text?.includes(shared.bible_reference) && <p className="shared-text">📖 {shared.bible_reference}</p>}
          {MediaIcon && <p className="shared-media"><MediaIcon size={14} aria-hidden />{shared.media_type === 'audio' ? t('Sprachnachricht') : t('Video')}</p>}
          {!shared.title && !text && !MediaIcon && shared.photo_url && <p className="shared-media"><Image size={14} aria-hidden />{t('Foto')}</p>}
        </div>
        {shared.photo_url && <img src={shared.photo_url} alt="" loading="lazy" decoding="async" className="shared-photo" />}
      </div>
      {interactive && (
        <div className="shared-foot">
          <span>{prayer ? (shared.is_answered ? t('Anliegen ansehen') : t('Ansehen und mitbeten')) : t('Beitrag ansehen')}</span>
          {prayer && shared.prayer_count > 0 && <span className="shared-count">🙏 {shared.prayer_count}</span>}
          <ChevronRight size={16} aria-hidden />
        </div>
      )}
    </div>
  )
}
