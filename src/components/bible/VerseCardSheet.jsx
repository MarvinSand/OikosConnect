import ShareStudio from '../share/ShareStudio'
import { buildBibleLink } from '../../lib/bibleLink'
import { publicOrigin } from '../../lib/platform'
import { verseDesign } from '../../lib/shareDesigns'

// Bibelvers als Bild gestalten (openEngage('verseCard')).
//   text, reference („Johannes 3,16“), version („HFA“), attachment (lib/bibleLink)
export default function VerseCardSheet({ text, reference, version, attachment, onClose }) {
  return (
    <ShareStudio
      {...verseDesign({ text, reference, version, url: attachment ? `${publicOrigin()}${buildBibleLink(attachment)}` : undefined })}
      feed={{ body: '', category: 'bibelstelle', verse: attachment || null }}
      onClose={onClose}
    />
  )
}
