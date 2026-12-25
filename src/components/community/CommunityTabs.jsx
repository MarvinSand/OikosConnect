import { useCallback, useEffect, useRef } from 'react'

// Tab-Leiste der Community: waagerecht wischbare Pillen mit Icon + vollem Namen
// (statt 9 gequetschter Spalten). Aktiver Tab = gefüllte Pille, wird zentriert.
// tabs: [{ key, label, icon, badge? }]
export default function CommunityTabs({ tabs, active, onSelect }) {
  const ref = useRef(null)

  // Ausblenden am Rand nur dort, wo wirklich noch Tabs folgen – sonst wirkt der
  // erste bzw. letzte Tab abgeschnitten.
  const updateFade = useCallback(() => {
    const el = ref.current
    if (!el) return
    el.style.setProperty('--fade-l', el.scrollLeft > 4 ? '16px' : '0px')
    el.style.setProperty('--fade-r', el.scrollLeft + el.clientWidth < el.scrollWidth - 4 ? '16px' : '0px')
  }, [])

  useEffect(() => {
    const el = ref.current
    const tab = el?.querySelector('[data-active="true"]')
    if (tab) el.scrollTo({ left: tab.offsetLeft - (el.clientWidth - tab.offsetWidth) / 2, behavior: 'smooth' })
    updateFade()
  }, [active, tabs.length, updateFade])

  useEffect(() => {
    const ro = new ResizeObserver(updateFade)
    ro.observe(ref.current)
    return () => ro.disconnect()
  }, [updateFade])

  return (
    <div
      ref={ref}
      onScroll={updateFade}
      role="tablist"
      data-no-swipe-back
      style={{
        position: 'relative', display: 'flex', gap: 8, overflowX: 'auto', padding: '2px 16px 4px', margin: '0 -16px',
        scrollbarWidth: 'none', WebkitOverflowScrolling: 'touch',
        WebkitMaskImage: 'linear-gradient(to right, transparent 0, #000 var(--fade-l, 0px), #000 calc(100% - var(--fade-r, 0px)), transparent 100%)',
        maskImage: 'linear-gradient(to right, transparent 0, #000 var(--fade-l, 0px), #000 calc(100% - var(--fade-r, 0px)), transparent 100%)',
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
              color: isActive ? 'var(--color-on-accent)' : 'var(--color-text-secondary)',
              fontFamily: 'var(--font-ui)', fontSize: 13.5, fontWeight: isActive ? 700 : 600,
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
                backgroundColor: isActive ? 'rgba(4,34,47,0.16)' : 'var(--color-accent)',
                color: 'var(--color-on-accent)', fontSize: 10.5, fontWeight: 700,
              }}>{t.badge > 99 ? '99+' : t.badge}</span>
            )}
          </button>
        )
      })}
    </div>
  )
}
