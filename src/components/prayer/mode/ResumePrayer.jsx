import { Suspense, lazy, useState } from 'react'
import { X } from 'lucide-react'
import { useT } from '../../../i18n'
import { useAuth } from '../../../hooks/useAuth'
import { setPrayerResume, usePrayerResume } from '../../../lib/prayerResume'
import { startOptions } from './modeOptions'

const GuidedPrayerMode = lazy(() => import('../GuidedPrayerMode'))

// „Weiterbeten“, nachdem man aus dem Gebetsmodus in die Oikos Map oder ein Profil gegangen ist
export default function ResumePrayer() {
  const { t } = useT()
  const { user } = useAuth()
  const left = usePrayerResume()
  const [open, setOpen] = useState(null)
  if (open) return <Suspense fallback={null}><GuidedPrayerMode items={open.items} {...open.refs} onClose={() => setOpen(null)} /></Suspense>
  if (!left || left.userId !== user?.id) return null
  const n = left.items.length
  function resume() { startOptions.set(left.items, left.options); setOpen(left); setPrayerResume(null) }
  return (
    <div style={{ position: 'fixed', left: 0, right: 0, bottom: 'calc(var(--bottom-nav-h, 0px) + 14px)', zIndex: 38, display: 'flex', justifyContent: 'center', pointerEvents: 'none' }}>
      <div style={{ pointerEvents: 'auto', display: 'flex', alignItems: 'center', height: 48, borderRadius: 999, background: 'linear-gradient(135deg, #FFD98A, #F5B54A)', color: '#2A1B05', boxShadow: '0 10px 30px rgba(0,0,0,.32)', fontFamily: 'var(--font-ui)' }}>
        <button type="button" onClick={resume} style={{ height: 48, padding: '0 6px 0 20px', border: 'none', background: 'none', color: 'inherit', font: 'inherit', fontSize: 15, fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap' }}>
          🙏 {t('Weiterbeten')} <span style={{ fontWeight: 600, opacity: .72 }}>· {n === 1 ? t('noch 1 Anliegen') : t('noch {n} Anliegen', { n })}</span>
        </button>
        <button type="button" onClick={() => setPrayerResume(null)} aria-label={t('Schließen')} style={{ width: 44, height: 48, border: 'none', background: 'none', color: 'inherit', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><X size={17} /></button>
      </div>
    </div>
  )
}
