// Rundes Profilbild mit Initialen als Ersatz – gemeinsame Fassung für neue Stellen.
// person: { full_name|name, username, avatar_url, is_christian }
export function initialsOf(name) {
  const letters = (name || '?').trim().split(/\s+/)
    .map(w => Array.from(w).find(ch => /[\p{L}\p{N}]/u.test(ch)) || '').join('')
  return Array.from(letters).slice(0, 2).join('').toUpperCase() || '?'
}

export const personName = p => p?.full_name || p?.name || p?.username || ''
export const firstName = p => personName(p).trim().split(/\s+/)[0] || ''

export default function Avatar({ person, size = 40, border = null, style }) {
  const base = {
    width: size, height: size, borderRadius: '50%', flexShrink: 0, display: 'block',
    boxSizing: 'border-box', border: border || 'none', ...style,
  }
  if (person?.avatar_url) {
    return <img src={person.avatar_url} alt="" width={size} height={size} loading="lazy" decoding="async" draggable={false} style={{ ...base, objectFit: 'cover', backgroundColor: 'var(--color-fill)' }} />
  }
  return (
    <span
      aria-hidden="true"
      style={{
        ...base, display: 'flex', alignItems: 'center', justifyContent: 'center',
        backgroundColor: 'var(--color-accent)', color: 'var(--color-on-accent)',
        fontFamily: 'var(--font-ui)', fontSize: Math.max(8, size * 0.37), fontWeight: 700, lineHeight: 1,
      }}
    >{initialsOf(personName(person))}</span>
  )
}

// Überlappender Stapel. `ringColor` = Farbe der Fläche dahinter.
export function AvatarStack({ people = [], max = 4, size = 28, ringColor = 'var(--color-surface)', extra = 0 }) {
  const shown = people.slice(0, max)
  const rest = Math.max(0, people.length - shown.length) + extra
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', flexShrink: 0 }}>
      {shown.map((p, i) => (
        <span key={p.id || i} style={{ marginLeft: i ? -size * 0.3 : 0, borderRadius: '50%', boxShadow: `0 0 0 2px ${ringColor}`, zIndex: max - i, position: 'relative' }}>
          <Avatar person={p} size={size} />
        </span>
      ))}
      {rest > 0 && (
        <span style={{
          marginLeft: -size * 0.3, height: size, minWidth: size, padding: '0 6px', borderRadius: 999, boxSizing: 'border-box',
          display: 'inline-flex', alignItems: 'center', justifyContent: 'center', boxShadow: `0 0 0 2px ${ringColor}`, position: 'relative',
          backgroundColor: 'var(--color-fill)', color: 'var(--color-text-secondary)', fontFamily: 'var(--font-ui)', fontSize: size * 0.38, fontWeight: 700,
        }}>+{rest}</span>
      )}
    </span>
  )
}
