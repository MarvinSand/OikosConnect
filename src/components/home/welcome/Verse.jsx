import { refLabel } from '../../../lib/features'
import { useT } from '../../../i18n'

// Bibelzitat mit Stelle. Mit `onOpen` ist die Stelle antippbar.
export default function Verse({ verse, onOpen, version = true }) {
  const { t } = useT()
  const label = `${refLabel(verse)}${version ? ` (${t('Luther 1912')})` : ''}`
  return (
    <figure className="wl-verse">
      <blockquote>{verse.text}</blockquote>
      <figcaption>{onOpen ? <button type="button" onClick={onOpen}>{label}</button> : label}</figcaption>
    </figure>
  )
}
