import { useId } from 'react'
import './me.css'

// Flamme der Gebetsserie. lit = heute schon gebetet (leuchtet und flackert),
// sonst ruhig und grau: „heute noch offen“.
const OUTER = 'M31.6 3.4c2.2 9.6-3.6 15-8.7 21.2C17.6 31 12 36.2 12 44.2 12 55.3 20.9 62 32 62s20-6.9 20-18c0-7.9-3.7-13.6-7.3-18.5-.5 4.1-2.2 6.9-5 8.5C41.9 22.2 39.9 9.8 31.6 3.4Z'
const INNER = 'M32.6 33.2c.7 5.3-9.6 8.3-9.6 16.2 0 6 4 9.6 9 9.6s9-3.4 9-9.2c0-4-1.9-6.6-3.6-8.9-.4 1.9-1.1 3-2.3 3.8.6-4.7-.3-8.9-2.5-11.5Z'

export default function StreakFlame({ size = 24, lit = true, animate = true, style }) {
  const id = useId().replace(/:/g, '')
  return (
    <svg
      width={size} height={size} viewBox="0 0 64 64" aria-hidden="true"
      className={lit && animate ? 'flame flame-lit' : 'flame'}
      style={{ display: 'block', flexShrink: 0, overflow: 'visible', ...style }}
    >
      <defs>
        <linearGradient id={`o${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={lit ? '#FF5A1F' : 'var(--flame-off-1)'} />
          <stop offset=".55" stopColor={lit ? '#FF8A1E' : 'var(--flame-off-1)'} />
          <stop offset="1" stopColor={lit ? '#FFB22E' : 'var(--flame-off-2)'} />
        </linearGradient>
        <linearGradient id={`i${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={lit ? '#FFD45A' : 'var(--flame-off-3)'} />
          <stop offset="1" stopColor={lit ? '#FFF3C4' : 'var(--flame-off-3)'} />
        </linearGradient>
      </defs>
      <path className="flame-outer" d={OUTER} fill={`url(#o${id})`} />
      <path className="flame-inner" d={INNER} fill={`url(#i${id})`} />
    </svg>
  )
}
