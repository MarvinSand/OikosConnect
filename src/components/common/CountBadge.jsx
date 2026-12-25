// Kleine blaue Zahl für „Neues“ (Navigation, Reiter, Chat-Liste). 0 = nichts.
// ring: Rand in Hintergrundfarbe, wenn die Zahl auf einem Icon sitzt.
export default function CountBadge({ count, ring = false, size = 18, style }) {
  if (!(count > 0)) return null
  return (
    <span
      aria-hidden="true"
      className="count-badge"
      style={{
        minWidth: size, height: size, padding: `0 ${Math.round(size * 0.28)}px`, borderRadius: size / 2,
        fontSize: size * 0.61, lineHeight: `${size}px`,
        boxShadow: ring ? '0 0 0 2px var(--color-bg)' : undefined,
        ...style,
      }}
    >
      {count > 99 ? '99+' : count}
    </span>
  )
}
