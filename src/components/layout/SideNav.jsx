import { useLocation, useNavigate } from 'react-router-dom'
import { Home, HandHeart, Globe, BookOpen, User } from 'lucide-react'
import { useT } from '../../i18n'

const tabs = [
  { path: '/',                 icon: Home,       label: 'Home',         match: ['/']                   },
  { path: '/friends',          icon: HandHeart,  label: 'For You',      match: ['/friends', '/prayer', '/prayers'] },
  { path: '/worldmap',         icon: Globe,      label: 'Weltkarte',    match: ['/worldmap']           },
  { path: '/bible',            icon: BookOpen,   label: 'Bibel',        match: ['/bible']              },
  { path: '/profile',          icon: User,       label: 'Profil',       match: ['/profile']            },
]

export default function SideNav() {
  const { t } = useT()
  const location = useLocation()
  const navigate = useNavigate()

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
        {tabs.map(({ path, icon: Icon, label, match }) => {
          const isActive = match.some(m =>
            m === '/'
              ? location.pathname === '/'
              : location.pathname === m || location.pathname.startsWith(m + '/')
          )

          return (
            <button
              key={path}
              onClick={() => navigate(path)}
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
            </button>
          )
        })}
      </nav>

      <div className="px-6 py-4" style={{ borderTop: '1px solid var(--color-border)' }}>
        <p className="text-[10px]" style={{ color: 'var(--color-text-tertiary)' }}>© {new Date().getFullYear()} Oikos Connect</p>
      </div>
    </aside>
  )
}
