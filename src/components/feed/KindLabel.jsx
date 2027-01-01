import { kindInfo } from '../../lib/feedKinds'
import { useT } from '../../i18n'
import './kind.css'

// Farbige Kennzeichnung „Zeugnis“, „Gebet“, „Frage“ …, badge = als Schildchen rechts oben auf der Karte
export default function KindLabel({ kind, label, badge }) {
  useT()
  const info = kindInfo(kind)
  const Icon = info.icon
  return (
    <span className={'kind kind-label' + (badge ? ' is-badge' : '')} style={{ '--k': info.color }}>
      <Icon size={13} strokeWidth={2.4} aria-hidden />{label || info.one}
    </span>
  )
}
