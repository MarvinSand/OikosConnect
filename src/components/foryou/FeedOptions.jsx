import { PartyPopper, Play } from 'lucide-react'
import { FEED_KINDS, PRAYER_GROUPS, PRAYER_KIND } from '../../lib/feedKinds'
import { haptic } from '../../lib/haptics'
import { useT } from '../../i18n'

const POST_KINDS = FEED_KINDS.filter(k => k.key !== PRAYER_KIND).map(k => k.key)

// ════════════════════════════════════════════════════════════════════════
// „Dein Feed“: selbst bestimmen, was unter „Alles“ erscheint
// ════════════════════════════════════════════════════════════════════════
// Zwei Blöcke mit Hauptschalter (Gebete, Beiträge), darunter die Einzelheiten.
// Wirkt sofort. feedView = Rückgabe von useFeedView().
export default function FeedOptions({ feedView }) {
  const { t } = useT()
  const { view, update } = feedView
  const prayersOn = !view.off.includes(PRAYER_KIND)
  const postsOn = POST_KINDS.some(k => !view.off.includes(k))

  function set(patch) { haptic('light'); update(patch) }
  function setOff(off) {
    // Etwas muss bleiben, sonst wäre der Feed leer
    if (off.length === FEED_KINDS.length) return haptic('warning')
    set({ off })
  }
  const flipped = (list, key) => (list.includes(key) ? list.filter(k => k !== key) : [...list, key])

  return (
    <div className="fy-options">
      <div className="fy-group">
        <Switch main label={t('Gebete')} on={prayersOn} onClick={() => setOff(flipped(view.off, PRAYER_KIND))} />
        {prayersOn && PRAYER_GROUPS.map(g => (
          <Switch key={g.key} icon={g.icon} label={g.label} on={!view.prayersOff.includes(g.key)} onClick={() => set({ prayersOff: flipped(view.prayersOff, g.key) })} />
        ))}
        {prayersOn && <Switch icon={PartyPopper} label={t('Auch erhörte')} on={view.answered} onClick={() => set({ answered: !view.answered })} />}
      </div>

      <div className="fy-group">
        <Switch main label={t('Beiträge')} on={postsOn} onClick={() => setOff(postsOn ? [...new Set([...view.off, ...POST_KINDS])] : view.off.filter(k => !POST_KINDS.includes(k)))} />
        {postsOn && <AuthorSwitch value={view.authors} onChange={authors => set({ authors })} />}
        {postsOn && FEED_KINDS.filter(k => k.key !== PRAYER_KIND).map(k => (
          <Switch key={k.key} icon={k.icon} label={k.label} on={!view.off.includes(k.key)} onClick={() => setOff(flipped(view.off, k.key))} />
        ))}
      </div>

      <div className="fy-group">
        <Switch icon={Play} label={t('„Jetzt beten“ oben zeigen')} on={view.pray} onClick={() => set({ pray: !view.pray })} />
      </div>
    </div>
  )
}

function Switch({ icon: Icon, label, on, main, onClick }) {
  return (
    <button role="switch" aria-checked={on} className={'fy-switch' + (main ? ' is-main' : '')} onClick={onClick}>
      {Icon && <Icon size={18} strokeWidth={2} aria-hidden />}
      <span>{label}</span>
      <i aria-hidden />
    </button>
  )
}

// Beiträge von allen oder nur von Geschwistern
export function AuthorSwitch({ value, onChange }) {
  const { t } = useT()
  return (
    <div className="fy-seg" role="group" aria-label={t('Beiträge von')}>
      {[['all', t('Von allen')], ['siblings', t('Nur Geschwister')]].map(([key, label]) => (
        <button key={key} aria-pressed={value === key} onClick={() => onChange(key)}>{label}</button>
      ))}
    </div>
  )
}
