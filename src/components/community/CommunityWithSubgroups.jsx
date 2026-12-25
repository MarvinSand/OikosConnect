import { useState, cloneElement } from 'react'
import { useNavigate } from 'react-router-dom'
import { ChevronDown, ChevronUp, ChevronRight, Network, Users } from 'lucide-react'
import { communityCover, getInitials } from '../../lib/communityTheme'
import { useT } from '../../i18n'

function MiniAvatar({ c, size = 36 }) {
  const cover = communityCover(c.id || c.name)
  return (
    <span style={{
      width: size, height: size, borderRadius: 11, flexShrink: 0,
      background: c.avatar_url ? `url(${c.avatar_url}) center/cover` : cover.gradient,
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      color: '#fff', fontFamily: 'var(--font-ui)', fontSize: size * 0.38, fontWeight: 800,
    }}>{!c.avatar_url && getInitials(c.name)}</span>
  )
}

// Karte (children) + ausklappbare „Zugehörige Communities“ darunter.
export default function CommunityWithSubgroups({ subgroups = [], children }) {
  const { t } = useT()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  if (subgroups.length === 0) return children

  return (
    <div>
      {cloneElement(children, { attached: true })}
      <button
        onClick={() => setOpen(v => !v)}
        aria-expanded={open}
        style={{
          width: '100%', margin: 0, display: 'flex', alignItems: 'center', gap: 8,
          padding: '10px 14px', borderRadius: '0 0 18px 18px', cursor: 'pointer',
          border: '1px solid var(--color-border)', borderTop: '1px solid var(--color-border)',
          backgroundColor: 'var(--color-accent-light)', color: 'var(--color-text)',
          fontFamily: 'var(--font-ui)', fontSize: 13, fontWeight: 700,
        }}
      >
        <Network size={15} color="var(--color-accent)" />
        <span style={{ flex: 1, textAlign: 'left' }}>{t('Zugehörige Communities')} ({subgroups.length})</span>
        {open ? <ChevronUp size={16} color="var(--color-text-muted)" /> : <ChevronDown size={16} color="var(--color-text-muted)" />}
      </button>

      {open && (
        <div style={{ margin: '8px 0 0 18px', paddingLeft: 14, borderLeft: '2px solid var(--color-border)', display: 'flex', flexDirection: 'column', gap: 8 }}>
          {subgroups.map(c => (
            <div key={c.id} style={{ position: 'relative' }}>
              <span aria-hidden style={{ position: 'absolute', left: -14, top: '50%', width: 12, height: 2, backgroundColor: 'var(--color-border)' }} />
              <button
                onClick={() => navigate(`/community/${c.id}`)}
                style={{
                  width: '100%', display: 'flex', alignItems: 'center', gap: 11, padding: '9px 12px', borderRadius: 14, cursor: 'pointer', textAlign: 'left',
                  border: '1px solid var(--color-border)', backgroundColor: 'var(--color-white)',
                }}
              >
                <MiniAvatar c={c} />
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'block', fontFamily: 'var(--font-ui)', fontSize: 14, fontWeight: 700, color: 'var(--color-text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.name}</span>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 4, fontFamily: 'var(--font-ui)', fontSize: 11.5, color: 'var(--color-text-muted)' }}><Users size={11} /> {c.memberCount}</span>
                </span>
                <ChevronRight size={16} color="var(--color-text-tertiary)" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
