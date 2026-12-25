import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Capacitor } from '@capacitor/core'
import { Sparkles } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { isNativeApp } from '../../lib/platform'
import { APP_STORE_URL, PLAY_STORE_URL } from '../../lib/stores'
import { compareVersions } from '../../lib/appVersion'
import { useT } from '../../i18n'

const DISMISS_KEY = 'oikos_update_dismissed'

// Hinweis „Neue Version verfügbar“ in der nativen App. Quelle: Tabelle
// app_update_config (pro Plattform latest_version/min_version). Gegen die
// installierte Version (Capacitor App.getInfo) verglichen; „Später“ merkt sich
// die Version, unter min_version ist der Hinweis nicht wegklickbar.
export default function AppUpdatePrompt() {
  const { t, lang } = useT()
  const [info, setInfo] = useState(null)

  useEffect(() => {
    if (!isNativeApp) return
    let cancelled = false
    ;(async () => {
      try {
        const platform = Capacitor.getPlatform()
        if (platform !== 'ios' && platform !== 'android') return
        const { App } = await import('@capacitor/app')
        const { version } = await App.getInfo()
        const { data } = await supabase
          .from('app_update_config').select('*').eq('platform', platform).maybeSingle()
        if (cancelled || !data) return
        const storeUrl = data.store_url || (platform === 'ios' ? APP_STORE_URL : PLAY_STORE_URL)
        if (!storeUrl) return
        if (compareVersions(version, data.latest_version) >= 0) return
        const forced = !!data.min_version && compareVersions(version, data.min_version) < 0
        if (!forced) {
          let dismissed = null
          try { dismissed = localStorage.getItem(DISMISS_KEY) } catch { /* ignore */ }
          if (dismissed === data.latest_version) return
        }
        setInfo({ ...data, storeUrl, forced })
      } catch { /* kein Hinweis bei Fehlern */ }
    })()
    return () => { cancelled = true }
  }, [])

  if (!info) return null
  const message = (lang === 'en' ? info.message_en : info.message_de) || info.message_de
    || t('Es gibt eine neue Version mit Verbesserungen und neuen Funktionen.')

  const later = () => {
    try { localStorage.setItem(DISMISS_KEY, info.latest_version) } catch { /* ignore */ }
    setInfo(null)
  }

  return createPortal(
    <div style={{ position: 'fixed', inset: 0, zIndex: 10001, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
      <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.5)' }} />
      <div style={{
        position: 'relative', width: '100%', maxWidth: 360, background: 'var(--color-bg)',
        borderRadius: 20, padding: '24px 20px 18px', textAlign: 'center',
        boxShadow: '0 12px 40px rgba(0,0,0,0.3)',
      }}>
        <div style={{ width: 52, height: 52, borderRadius: '50%', margin: '0 auto 12px', display: 'flex', alignItems: 'center', justifyContent: 'center', backgroundColor: 'var(--color-accent-light)', color: 'var(--color-accent-dark)' }}>
          <Sparkles size={24} />
        </div>
        <h3 style={{ fontFamily: 'var(--font-ui)', fontSize: 18, fontWeight: 700, color: 'var(--color-text)', margin: '0 0 6px' }}>
          {t('Neue Version verfügbar')}
        </h3>
        <p style={{ fontFamily: 'var(--font-ui)', fontSize: 13.5, color: 'var(--color-text-secondary)', margin: '0 0 16px', lineHeight: 1.5 }}>
          {message}
        </p>
        <button
          onClick={() => { window.location.href = info.storeUrl }}
          style={{ width: '100%', padding: '12px 0', border: 'none', borderRadius: 12, cursor: 'pointer', backgroundColor: 'var(--color-accent)', color: '#000', fontFamily: 'var(--font-ui)', fontSize: 14, fontWeight: 700 }}
        >
          {t('Jetzt aktualisieren')}
        </button>
        {!info.forced && (
          <button
            onClick={later}
            style={{ width: '100%', padding: '10px 0', marginTop: 6, border: 'none', background: 'none', cursor: 'pointer', fontFamily: 'var(--font-ui)', fontSize: 13.5, color: 'var(--color-text-secondary)' }}
          >
            {t('Später')}
          </button>
        )}
      </div>
    </div>,
    document.body,
  )
}
