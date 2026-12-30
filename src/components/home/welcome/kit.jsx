// Bausteine für die Vorstellungsbilder (alles SVG, Zeichenfläche 320 × 200).
// Farben sind bewusst fest: Die Bilder sehen im hellen und dunklen Modus gleich aus.

export const UI = 'var(--font-ui)'
export const SERIF = "'Lora', Georgia, serif"
export const BLUE = '#5AC8FA'

const SKIN = ['#F6CFB2', '#E0A67E', '#B97A50', '#8A5434']
export const PEOPLE = {
  mia: { bg: '#FFD3DF', skin: SKIN[0], hair: '#8C4A25', cut: 'long', shirt: '#E0567F' },
  ben: { bg: '#CDE7FF', skin: SKIN[1], hair: '#3A2618', cut: 'short', shirt: '#2F7FC4' },
  amara: { bg: '#FFE3B0', skin: SKIN[3], hair: '#1D1412', cut: 'curly', shirt: '#E8912D' },
  jonas: { bg: '#CFF1DC', skin: SKIN[0], hair: '#C98A3B', cut: 'short', shirt: '#2E9E6B' },
  lea: { bg: '#E2D8FF', skin: SKIN[1], hair: '#241A2E', cut: 'bun', shirt: '#7A5AE0' },
  sam: { bg: '#D5EEF0', skin: SKIN[2], hair: '#17110E', cut: 'beard', shirt: '#1F8A93' },
}

// Gesicht im Kreis (oder als Video-Kachel: `bare` ohne Kreis)
export function Face({ who, x, y, r = 16, ring, ringWidth = 2.5, bare = false, className }) {
  const p = PEOPLE[who]
  const id = `f-${who}-${Math.round(x)}-${Math.round(y)}-${Math.round(r)}`
  return (
    <g transform={`translate(${x} ${y}) scale(${r / 20})`}>
      <g className={className}>
        {!bare && <circle r="20" fill={p.bg} />}
        <clipPath id={id}><path d={bare ? 'M-40-60H40V20H-40Z' : 'M-20 0a20 20 0 1 0 40 0a20 20 0 1 0-40 0Z'} /></clipPath>
        <g clipPath={`url(#${id})`}>
          {p.cut === 'long' && <path d="M-11-2C-12-15 12-15 11-2L13 14H-13Z" fill={p.hair} />}
          {p.cut === 'curly' && <path d="M0-16c6-1 9 2 10 5 4 2 4 7 2 10 1 4-2 7-5 7H-7c-3 0-6-3-5-7-2-3-2-8 2-10 1-3 4-6 10-5Z" fill={p.hair} />}
          {p.cut === 'bun' && <circle cy="-15" r="4.6" fill={p.hair} />}
          <path d="M-15 24C-15 12-7 10 0 10S15 12 15 24Z" fill={p.shirt} />
          <path d="M-3.6 4h7.2v6.4a3.6 3.6 0 0 1-7.2 0Z" fill={p.skin} />
          <path d="M-3.6 7.4c2 2 5.2 2 7.2 0v1.8c-2 1.8-5.2 1.8-7.2 0Z" fill="#000" opacity=".12" />
          <ellipse cy="-1.5" rx="8.2" ry="9.2" fill={p.skin} />
          {p.cut === 'beard' && <path d="M-8.2-1c.6 7 3 9.6 8.2 9.6S7.6 6 8.2-1C6.8 2.6 4 2.4 0 2.4S-6.8 2.6-8.2-1Z" fill={p.hair} />}
          {p.cut === 'curly'
            ? <path d="M-8.4-3c1-5 4-7 8.4-7s7.4 2 8.4 7c1-7-3-10-8.4-10s-9.4 3-8.4 10Z" fill={p.hair} />
            : <path d="M-8.7-2C-10.5-13 10.5-13 8.7-2 7.5-6 5-7.6 1-7.2-3-6.8-7-7-8.7-2Z" fill={p.hair} />}
          <circle cx="-3" cy="-1.2" r="1.05" fill="#2A1B14" />
          <circle cx="3" cy="-1.2" r="1.05" fill="#2A1B14" />
          <path d="M-2.7 3.3c1.5 1.7 3.9 1.7 5.4 0" fill="none" stroke={p.cut === 'beard' ? '#fff' : '#7A3B2A'} strokeWidth="1.2" strokeLinecap="round" />
        </g>
        {ring && <circle r="20" fill="none" stroke={ring} strokeWidth={ringWidth * (20 / r)} />}
      </g>
    </g>
  )
}

export function Stack({ people, x, y, r = 11, ring = '#fff' }) {
  return people.map((who, i) => <Face key={who} who={who} x={x + i * r * 1.45} y={y} r={r} ring={ring} ringWidth={2} />)
}

export const Txt = ({ size = 12, weight = 600, fill = '#fff', serif, ...p }) => (
  <text fontFamily={serif ? SERIF : UI} fontSize={size} fontWeight={weight} fill={fill} {...p} />
)

// Mehrzeiliger Text: Umbrüche stehen als „|“ im Text (auch in den Übersetzungen)
export const Lines = ({ text, x, y, lh = 16, ...p }) => (
  <Txt x={x} y={y} {...p}>{text.split('|').map((l, i) => <tspan key={i} x={x} dy={i ? lh : 0}>{l}</tspan>)}</Txt>
)

export const Wave = ({ x, y, color, dim, played = 0.45, n = 22, gap = 5, h = 18 }) => (
  <g>
    {Array.from({ length: n }, (_, i) => {
      const v = h * (0.28 + 0.72 * Math.abs(Math.sin(i * 1.7) * Math.cos(i * 0.6)))
      return <rect key={i} className="ws-wave" style={{ animationDelay: `${(i % 7) * -0.17}s` }} x={x + i * gap} y={y - v / 2} width="2.6" height={v} rx="1.3" fill={i / n < played ? color : dim} />
    })}
  </g>
)

export function Badge({ x, y, children, w = 46 }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect width={w} height="20" rx="10" fill="#FF453A" />
      <circle className="ws-blink" cx="11" cy="10" r="3.2" fill="#fff" />
      <Txt x="18" y="14" size="10.5" weight="800" letterSpacing=".4">{children}</Txt>
    </g>
  )
}
