import { X, Brain, Heart, Hand, Check } from 'lucide-react'
import BodyPortal from '../../common/BodyPortal'
import RefText from '../../bible/RefText'
import { useT } from '../../../i18n'

export const font = 'Lora, serif'
export const label = { fontFamily: font, fontSize: 11, fontWeight: 700, letterSpacing: '0.5px', textTransform: 'uppercase', color: 'var(--color-text-muted)', margin: 0 }
export const body = { fontFamily: font, fontSize: 14.5, color: 'var(--color-text)', lineHeight: 1.55, margin: 0 }
export const muted = { fontFamily: font, fontSize: 13, color: 'var(--color-text-secondary)', lineHeight: 1.5, margin: 0 }
export const card = { padding: 14, borderRadius: 16, backgroundColor: 'var(--color-bg-secondary)' }
export const input = { width: '100%', boxSizing: 'border-box', padding: '11px 13px', borderRadius: 12, border: '1px solid var(--color-bg-secondary)', backgroundColor: 'var(--color-bg-secondary)', color: 'var(--color-text)', fontFamily: font, fontSize: 14.5, lineHeight: 1.5, resize: 'vertical', outline: 'none' }

export function primaryBtn(disabled) {
  return { padding: '13px 16px', border: 'none', borderRadius: 14, cursor: disabled ? 'default' : 'pointer', backgroundColor: 'var(--color-accent)', color: '#000', fontFamily: font, fontSize: 15, fontWeight: 700, opacity: disabled ? 0.55 : 1 }
}
export const secondaryBtn = { padding: '12px 14px', borderRadius: 14, border: '1px solid var(--color-bg-secondary)', background: 'none', cursor: 'pointer', fontFamily: font, fontSize: 14, fontWeight: 600, color: 'var(--color-text)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }

// Runder Avatar mit festen Farben (Dark-Mode-sicher)
export function MiniAvatar({ p, size = 40 }) {
  const name = p?.full_name || p?.username || '?'
  const initial = [...name.replace(/[^\p{L}\p{N}]/gu, '')][0]?.toUpperCase() || '?'
  if (p?.avatar_url) return <img src={p.avatar_url} alt="" style={{ width: size, height: size, borderRadius: size / 2, objectFit: 'cover', flexShrink: 0 }} />
  return (
    <span style={{ width: size, height: size, borderRadius: size / 2, flexShrink: 0, backgroundColor: '#3A5F8A', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: font, fontWeight: 700, fontSize: size * 0.42 }}>
      {initial}
    </span>
  )
}

export const displayName = p => p?.full_name || p?.username || ''

// Vollbild-Ebene (über Nav und Lektions-Player)
export function Overlay({ title, onClose, children, footer, z = 75 }) {
  const { t } = useT()
  return (
    <BodyPortal>
      <div style={{ position: 'fixed', inset: 0, zIndex: z, backgroundColor: 'var(--color-bg)', display: 'flex', flexDirection: 'column', maxWidth: 448, margin: '0 auto', paddingTop: 'env(safe-area-inset-top, 0px)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 16px', borderBottom: '1px solid var(--color-bg-secondary)' }}>
          <p style={{ flex: 1, margin: 0, fontFamily: font, fontSize: 17, fontWeight: 700, color: 'var(--color-text)' }}>{title}</p>
          <button onClick={onClose} aria-label={t('Schließen')} style={{ background: 'none', border: 'none', padding: 4, cursor: 'pointer' }}>
            <X size={22} style={{ color: 'var(--color-text-secondary)' }} />
          </button>
        </div>
        <div style={{ flex: 1, overflowY: 'auto', padding: '18px 16px 28px', display: 'flex', flexDirection: 'column', gap: 16 }}>
          {children}
        </div>
        {footer && (
          <div style={{ display: 'flex', gap: 10, padding: '12px 16px calc(12px + env(safe-area-inset-bottom, 0px))', borderTop: '1px solid var(--color-bg-secondary)' }}>
            {footer}
          </div>
        )}
      </div>
    </BodyPortal>
  )
}

// Notizen-Schnappschuss (buildCourseNotes) anzeigen
export function NotesView({ notes }) {
  const { t } = useT()
  const lessons = notes?.lessons || []
  if (!lessons.length) return <p style={muted}>{t('Noch keine Lektion abgeschlossen.')}</p>
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {lessons.map(l => {
        const empty = !l.head.length && !l.heart.length && !l.steps.length
        return (
          <div key={l.id} style={{ ...card, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <p style={{ ...body, fontWeight: 700, fontSize: 15.5 }}>{l.title}</p>
            {empty && <p style={muted}>{t('Keine Notizen zu dieser Lektion.')}</p>}
            {l.head.map((x, i) => <QA key={`k${i}`} icon={Brain} q={x.q} a={x.a} />)}
            {l.heart.map((x, i) => <QA key={`h${i}`} icon={Heart} q={x.q} a={x.a} />)}
            {l.steps.map((s, i) => (
              <div key={`s${i}`} style={{ display: 'flex', gap: 8 }}>
                {s.done ? <Check size={15} style={{ color: 'var(--color-accent)', flexShrink: 0, marginTop: 3 }} /> : <Hand size={15} style={{ color: 'var(--color-accent)', flexShrink: 0, marginTop: 3 }} />}
                <div>
                  <p style={{ ...muted, color: 'var(--color-text)' }}>{s.text}</p>
                  {s.note && <p style={{ ...muted, fontStyle: 'italic', marginTop: 3, whiteSpace: 'pre-wrap' }}>{s.note}</p>}
                </div>
              </div>
            ))}
          </div>
        )
      })}
    </div>
  )
}

function QA({ icon: Icon, q, a }) {
  return (
    <div style={{ display: 'flex', gap: 8 }}>
      <Icon size={15} style={{ color: 'var(--color-accent)', flexShrink: 0, marginTop: 3 }} />
      <div style={{ minWidth: 0 }}>
        <p style={{ ...muted, fontSize: 12.5 }}><RefText text={q} /></p>
        <p style={{ ...body, fontSize: 14, marginTop: 3, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{a}</p>
      </div>
    </div>
  )
}
