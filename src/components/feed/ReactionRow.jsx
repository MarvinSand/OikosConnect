import { useRef, useState } from 'react'
import { Heart } from 'lucide-react'
import { useT } from '../../i18n'
import { haptic } from '../../lib/haptics'
import { burst } from '../../lib/burst'
import './reactions.css'

const TYPES = [
  { type: 'heart', label: 'Gefällt mir', buzz: 'light' },
  { type: 'prayer', label: 'Ich bete mit', buzz: 'medium' },
  { type: 'amen', label: 'Amen', buzz: 'medium' },
]

// Drei Reaktionen auf einen Beitrag. `onReact(type)` schaltet um; Animation und
// Vibration kommen nur beim Setzen, nicht beim Zurücknehmen.
export default function ReactionRow({ reactions = [], userId, onReact, style }) {
  const { t } = useT()
  const [popped, setPopped] = useState(null)
  const refs = useRef({})

  function tap(e, r, mine) {
    e.stopPropagation()
    if (!mine) {
      haptic(r.buzz)
      setPopped(r.type)
      burst(refs.current[r.type], r.type)
    } else setPopped(null)
    onReact?.(r.type)
  }

  return (
    <div className="rx-row" style={style}>
      {TYPES.map(r => {
        const count = reactions.filter(x => x.type === r.type).length
        const mine = reactions.some(x => x.type === r.type && x.user_id === userId)
        return (
          <button
            key={r.type}
            type="button"
            ref={el => { refs.current[r.type] = el }}
            className={`rx-pill${mine ? ` is-${r.type}` : ''}`}
            onClick={e => tap(e, r, mine)}
            aria-pressed={mine}
            aria-label={count ? `${t(r.label)}, ${count}` : t(r.label)}
          >
            <span key={mine ? 'on' : 'off'} className={`rx-glyph${mine && popped === r.type ? ` rx-pop-${r.type}` : ''}`}>
              {r.type === 'heart' && <Heart size={16} strokeWidth={2.1} fill={mine ? 'currentColor' : 'none'} />}
              {r.type === 'prayer' && '🙏'}
              {r.type === 'amen' && <span style={{ fontSize: 13 }}>Amen</span>}
            </span>
            {count > 0 && <span key={count} className="rx-count">{count}</span>}
          </button>
        )
      })}
    </div>
  )
}
