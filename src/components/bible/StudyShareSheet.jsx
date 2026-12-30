import CommonShareSheet from '../common/ShareSheet'
import { studyUrl } from '../../lib/studyLinks'
import { studyDesign } from '../../lib/shareDesigns'
import { useT } from '../../i18n'

// Teilen-Fenster für ein Bibelstudium (gemeinsames ShareSheet).
export default function StudyShareSheet({ room, onClose }) {
  const { t } = useT()
  return (
    <CommonShareSheet
      heading={t('Bibelstudium teilen')}
      preview={{ title: room.name, subtitle: room.description || t('Bibelstudium'), emoji: '📖' }}
      url={studyUrl(room.id)}
      text={`${t('Komm zum Bibelstudium auf Oikos Connect')}: ${room.name}`}
      design={room.visibility === 'public' ? studyDesign(room, studyUrl(room.id)) : undefined}
      onClose={onClose}
    />
  )
}
