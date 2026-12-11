import { useEffect, useRef } from 'react'

// Tab-Leiste der Community: waagerecht wischbare Pillen mit Icon + vollem Namen
// (statt 9 gequetschter Spalten). Aktiver Tab = gefüllte Pille, wird zentriert.
// tabs: [{ key, label, icon, badge? }]
export default function CommunityTabs({ tabs, active, onSelect }) {
  const ref = useRef(null)

  useEffect(() => {
    const el = ref.current?.querySelector('[data-active="true"]')
    if (el) el.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' })
  }, [active, tabs.length])

  return (
    <div
      ref={ref}
      role="tablist"
      data-no-swipe-back
      style={{
        display: 'flex', gap: 8, overflowX: 'auto', padding: '2px 16px 4px', margin: '0 -16px',
        scrollbarWidth: 'none', WebkitOverflowScrolling: 'touch',
        WebkitMaskImage: 'linear-gradient(to right, transparent 0, #000 14px, #000 calc(100% - 14px), transparent 100%)',
        maskImage: 'linear-gradient(to right, transparent 0, #000 14px, #000 calc(100% - 14px), transparent 100%)',
      }}
    >
      {tabs.map(t => {
        const isActive = t.key === active
        const Icon = t.icon
        return (
          <button
            key={t.key}
            role="tab"
            aria-selected={isActive}
            data-active={isActive}
            onClick={() => onSelect(t.key)}
            style={{
              flexShrink: 0, display: 'flex', alignItems: 'center', gap: 7,
              padding: '9px 15px', borderRadius: 999, cursor: 'pointer',
              border: isActive ? '1.5px solid var(--color-accent)' : '1.5px solid var(--color-border)',
              backgroundColor: isActive ? 'var(--color-accent)' : 'var(--color-bg-secondary)',
              color: isActive ? '#fff' : 'var(--color-text-secondary)',
              fontFamily: 'Lora, serif', fontSize: 13.5, fontWeight: isActive ? 700 : 600,
              boxShadow: isActive ? '0 3px 10px rgba(0,0,0,0.18)' : 'none',
              transition: 'background-color 0.2s, color 0.2s, box-shadow 0.2s',
            }}
          >
            {Icon && <Icon size={16} strokeWidth={isActive ? 2.4 : 2} />}
            <span style={{ whiteSpace: 'nowrap' }}>{t.label}</span>
            {t.badge > 0 && (
              <span style={{
                minWidth: 18, height: 18, padding: '0 5px', borderRadius: 999, boxSizing: 'border-box',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                backgroundColor: isActive ? 'rgba(255,255,255,0.28)' : 'var(--color-accent)',
                color: '#fff', fontSize: 10.5, fontWeight: 700,
              }}>{t.badge}</span>
            )}
          </button>
        )
      })}
    </div>
  )
}
