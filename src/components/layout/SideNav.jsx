import { useLocation, useNavigate } from 'react-router-dom'
import { useT } from '../../i18n'
import { useNavCounts } from '../../hooks/useNavCounts'
import CountBadge from '../common/CountBadge'
import StreakRow from '../prayer/me/StreakRow'
import { NAV_TABS, isTabActive, newsCount } from './navTabs'

export default function SideNav() {
  const { t } = useT()
  const location = useLocation()
  const navigate = useNavigate()
  const counts = useNavCounts()

  return (
    <aside
      className="hidden md:flex flex-col w-[220px] h-full flex-shrink-0 z-40"
      style={{ backgroundColor: 'var(--color-bg)', borderRight: '1px solid var(--color-border)' }}
    >
      {/* Brand */}
      <div className="px-6 pt-6 pb-5" style={{ borderBottom: '1px solid var(--color-border)' }}>
        <h1 className="text-2xl font-bold leading-none mb-1" style={{ color: 'var(--color-text)' }}>Oikos Connect</h1>
        <p className="text-[11px] tracking-wide" style={{ color: 'var(--color-text-secondary)' }}>{t('Dein Umfeld. Dein Gebet.')}</p>
      </div>

      {/* Nav Items */}
      <nav className="flex-1 px-3 py-4 flex flex-col gap-1">
        {NAV_TABS.map(tab => {
          const { path, icon: Icon, label, match } = tab
          const isActive = isTabActive(location.pathname, match)
          const news = newsCount(tab, counts)

          return (
            <button
              key={path}
              data-tour-tab={path}
              onClick={() => navigate(path)}
              aria-label={news > 0 ? t('{label}, {n} neu', { label: t(label), n: news }) : t(label)}
              aria-current={isActive ? 'page' : undefined}
              className="flex items-center gap-3 px-3 py-2.5 rounded-lg w-full text-left"
              style={{
                color: isActive ? 'var(--color-accent-dark)' : 'var(--color-text-secondary)',
                backgroundColor: isActive ? 'var(--color-accent-light)' : 'transparent',
                background: isActive ? 'var(--color-accent-light)' : 'transparent',
                border: 'none',
                cursor: 'pointer',
              }}
            >
              <Icon size={20} strokeWidth={isActive ? 2.4 : 2} />
              <span style={{ fontSize: 14, fontWeight: isActive ? 600 : 500 }}>
                {t(label)}
              </span>
              <CountBadge count={news} style={{ marginLeft: 'auto' }} />
            </button>
          )
        })}
      </nav>

      {/* Eigene Gebetsserie, am PC immer sichtbar (auf dem Handy: Flamme in der Kopfleiste) */}
      <div className="px-3 pb-3"><StreakRow compact /></div>

      <div className="px-6 py-4" style={{ borderTop: '1px solid var(--color-border)' }}>
        <p className="text-[10px]" style={{ color: 'var(--color-text-tertiary)' }}>© {new Date().getFullYear()} Oikos Connect</p>
      </div>
    </aside>
  )
}
