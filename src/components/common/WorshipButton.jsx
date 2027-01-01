import { useEffect, useRef } from 'react'
import { Volume2, VolumeX } from 'lucide-react'
import { useT } from '../../i18n'
import { haptic } from '../../lib/haptics'
import { holdWorship, toggleWorship, useWorshipOn, worshipAvailable } from '../../lib/worship'

// Lautsprecher: Instrumental Worship an/aus. Solange der Knopf zu sehen ist, läuft die Musik.
// liveNow: () => Serverzeit in ms, dann hören alle dieselbe Stelle.
export default function WorshipButton({ className, liveNow = null }) {
  const { t } = useT()
  const on = useWorshipOn()
  const now = useRef(liveNow); now.current = liveNow
  const live = !!liveNow
  useEffect(() => holdWorship(live ? () => now.current() : null), [live])
  if (!worshipAvailable) return null
  return (
    <button type="button" className={`${className}${on ? ' on' : ''}`} onClick={() => { haptic('light'); toggleWorship() }}
      aria-pressed={on} aria-label={t('Musik beim Beten')} title={t('Musik beim Beten')}>
      {on ? <Volume2 size={20} /> : <VolumeX size={20} />}
    </button>
  )
}
