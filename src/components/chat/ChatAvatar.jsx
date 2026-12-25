import { useState } from 'react'

// Bild eines Chats. Personen: rund. Community/Event (kind): Kachel mit kleinem Symbol
// in der Ecke, damit man die Art schon an der Form erkennt.
export default function ChatAvatar({ name, image, emoji, kind, isChristian, size = 54 }) {
  const [broken, setBroken] = useState(false)
  const initials = (name || '?').replace(/[^\p{L}\p{N}\s]/gu, '').trim().split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase()
  const Icon = kind?.icon
  const shape = { width: size, height: size, borderRadius: kind ? size * 0.3 : '50%' }
  const fill = kind
    ? { backgroundColor: kind.bg, color: kind.color }
    : isChristian
      ? { backgroundColor: 'var(--color-accent)', color: 'var(--color-on-accent)' }
      : { backgroundColor: 'var(--color-fill)', color: 'var(--color-text-secondary)' }

  return (
    <span aria-hidden style={{ position: 'relative', flexShrink: 0, width: size, height: size }}>
      {image && !broken
        ? <img src={image} alt="" loading="lazy" decoding="async" onError={() => setBroken(true)} style={{ ...shape, display: 'block', objectFit: 'cover' }} />
        : (
          <span style={{ ...shape, ...fill, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: 'var(--font-ui)', fontWeight: 700, fontSize: emoji ? size * 0.46 : size * 0.33 }}>
            {emoji || initials || '?'}
          </span>
        )}
      {Icon && (
        <span style={{
          position: 'absolute', right: -4, bottom: -4, width: 22, height: 22, borderRadius: '50%', boxSizing: 'border-box',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          backgroundColor: kind.bg, color: kind.color, border: '2px solid var(--color-bg)',
        }}>
          <Icon size={11} strokeWidth={2.6} />
        </span>
      )}
    </span>
  )
}
