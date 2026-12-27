import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { BookMarked, AlertCircle } from 'lucide-react'
import { completeYouVersionLogin, completeYouVersionSignIn } from '../lib/youversion'
import {
  resolveYouVersionRedirectUri, consumeYouVersionFromApp, YOUVERSION_APP_RETURN_HOST, YOUVERSION_APP_RETURN_PATH,
} from '../hooks/useYouVersionAccount'
import { supabase } from '../lib/supabase'
import { useT } from '../i18n'

export default function YouVersionCallback() {
  const navigate = useNavigate()
  const { t } = useT()
  const [status, setStatus] = useState('loading') // 'loading' | 'success' | 'error' | 'app'
  const [appLink, setAppLink] = useState(null)
  const [pendingToken, setPendingToken] = useState(null)
  const [errorDetail, setErrorDetail] = useState(null)
  const [fallbackPath, setFallbackPath] = useState('/bible')

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)

    const code = params.get('code')
    const state = params.get('state')
    const oauthError = params.get('error')

    if (oauthError) {
      setStatus('error')
      setErrorDetail(oauthError)
      return
    }
    if (!state) {
      setStatus('error')
      setErrorDetail('invalid_request')
      return
    }
    // Seit Juli 2026 ist der erste Rücksprung von /auth/authorize bewusst
    // "state-only" (Identität wird serverseitig an den State gebunden). Erst
    // eine zweite Top-Level-Navigation zu /auth/callback?state=... liefert
    // per 302 den echten "code" - ein fetch() kann den Location-Header davon
    // nicht lesen, es muss eine echte Browser-Navigation sein. Diese Seite
    // wird dadurch ein zweites Mal geladen, diesmal mit ?code=...&state=...
    if (!code) {
      window.location.assign(`https://api.youversion.com/auth/callback?state=${encodeURIComponent(state)}`)
      return
    }
    // Kein Client-seitiger sessionStorage-Abgleich des States: YouVersion
    // kann auf eine andere (Sub-)Domain zurückleiten als die, auf der der
    // Login gestartet wurde (z.B. www.oikosapp.net -> oikosapp.net, weil nur
    // Letzteres als Callback-URL registriert ist) - das ist ein anderer
    // Origin, dessen sessionStorage nicht lesbar ist. Die Edge Function
    // validiert den State bereits serverseitig, das reicht.

    ;(async () => {
      const redirectUri = resolveYouVersionRedirectUri()
      const { data: { session } } = await supabase.auth.getSession()
      // Kam der Login aus der App, ist die Browser-Session (z. B. von einer früheren
      // Anmeldung in Safari) egal: Die App ist ausgeloggt und braucht den Token.
      const fromApp = consumeYouVersionFromApp()

      try {
        if (session && !fromApp) {
          // Bereits bei Oikos eingeloggt -> "link"-Modus (Bibel/Einstellungen).
          await completeYouVersionLogin({ code, state, redirectUri })
          setStatus('success')
          setTimeout(() => navigate('/bible', { replace: true }), 1200)
        } else {
          // Keine Oikos-Session -> "signin"-Modus (Login-Bildschirm).
          setFallbackPath('/auth')
          const { tokenHash } = await completeYouVersionSignIn({ code, state, redirectUri })
          // Login kam aus der App (die Brückenseite hat den Merker im Browser
          // gesetzt): Anmeldung nicht hier einlösen, sondern per Link in die App holen.
          const link = `${YOUVERSION_APP_RETURN_HOST}${YOUVERSION_APP_RETURN_PATH}?th=${encodeURIComponent(tokenHash)}`
          if (fromApp) {
            setAppLink(link)
            setStatus('app')
            return
          }
          // Merker fehlt (z. B. anderer Origin): auf dem Handy nachfragen statt still
          // im Browser anzumelden – der Code ist verbraucht, der Token bleibt im State.
          if (/iPhone|iPad|Android/i.test(navigator.userAgent)) {
            setAppLink(link)
            setPendingToken(tokenHash)
            setStatus('choose')
            return
          }
          const { error: verifyError } = await supabase.auth.verifyOtp({
            token_hash: tokenHash,
            type: 'magiclink',
          })
          if (verifyError) throw verifyError
          setStatus('success')
          setTimeout(() => navigate('/', { replace: true }), 800)
        }
      } catch (e) {
        setStatus('error')
        setErrorDetail(e.message)
      }
    })()
  }, [navigate])

  const continueInBrowser = async () => {
    setStatus('loading')
    try {
      const { error } = await supabase.auth.verifyOtp({ token_hash: pendingToken, type: 'magiclink' })
      if (error) throw error
      setStatus('success')
      setTimeout(() => navigate('/', { replace: true }), 800)
    } catch (e) {
      setStatus('error')
      setErrorDetail(e.message)
    }
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-6 text-center" style={{ backgroundColor: 'var(--color-bg)' }}>
      {status === 'loading' && (
        <>
          <div className="w-14 h-14 rounded-full animate-spin mb-6" style={{ border: '3px solid var(--color-border)', borderTopColor: 'var(--color-accent)' }} />
          <p style={{ color: 'var(--color-text-secondary)' }}>{t('Verbinde mit YouVersion…')}</p>
        </>
      )}
      {status === 'success' && (
        <>
          <div className="w-20 h-20 rounded-2xl flex items-center justify-center mb-6" style={{ backgroundColor: 'var(--color-bg-secondary)' }}>
            <BookMarked size={36} style={{ color: 'var(--color-accent)' }} />
          </div>
          <h1 className="text-xl font-bold mb-2" style={{ color: 'var(--color-text)' }}>{t('YouVersion verbunden')}</h1>
          <p style={{ color: 'var(--color-text-secondary)' }}>{t('Du wirst weitergeleitet…')}</p>
        </>
      )}
      {status === 'choose' && (
        <>
          <div className="w-20 h-20 rounded-2xl flex items-center justify-center mb-6" style={{ backgroundColor: 'var(--color-bg-secondary)' }}>
            <BookMarked size={36} style={{ color: 'var(--color-accent)' }} />
          </div>
          <h1 className="text-xl font-bold mb-2" style={{ color: 'var(--color-text)' }}>{t('Anmeldung bestätigt')}</h1>
          <p className="mb-6" style={{ color: 'var(--color-text-secondary)' }}>{t('Wo möchtest du weitermachen?')}</p>
          <a href={appLink} className="px-5 py-2.5 rounded-xl font-medium mb-3" style={{ backgroundColor: 'var(--color-accent)', color: 'var(--color-on-accent)' }}>
            {t('In der Oikos-App öffnen')}
          </a>
          <button onClick={continueInBrowser} className="px-5 py-2.5 rounded-xl font-medium" style={{ color: 'var(--color-text-secondary)' }}>
            {t('Im Browser weitermachen')}
          </button>
        </>
      )}
      {status === 'app' && (
        <>
          <div className="w-20 h-20 rounded-2xl flex items-center justify-center mb-6" style={{ backgroundColor: 'var(--color-bg-secondary)' }}>
            <BookMarked size={36} style={{ color: 'var(--color-accent)' }} />
          </div>
          <h1 className="text-xl font-bold mb-2" style={{ color: 'var(--color-text)' }}>{t('Anmeldung bestätigt')}</h1>
          <p className="mb-6" style={{ color: 'var(--color-text-secondary)' }}>{t('Tippe auf den Knopf, um zurück in die Oikos-App zu wechseln.')}</p>
          <a href={appLink} className="px-5 py-2.5 rounded-xl font-medium" style={{ backgroundColor: 'var(--color-accent)', color: 'var(--color-on-accent)' }}>
            {t('Zurück zur App')}
          </a>
        </>
      )}
      {status === 'error' && (
        <>
          <div className="w-20 h-20 rounded-2xl flex items-center justify-center mb-6" style={{ backgroundColor: 'var(--color-bg-secondary)' }}>
            <AlertCircle size={36} style={{ color: 'var(--color-error, #e11d48)' }} />
          </div>
          <h1 className="text-xl font-bold mb-2" style={{ color: 'var(--color-text)' }}>{t('Verbindung fehlgeschlagen')}</h1>
          <p className="mb-6" style={{ color: 'var(--color-text-secondary)' }}>
            {errorDetail ? t(errorDetail) : t('Unbekannter Fehler')}
          </p>
          <button
            onClick={() => navigate(fallbackPath, { replace: true })}
            className="px-5 py-2.5 rounded-xl font-medium"
            style={{ backgroundColor: 'var(--color-accent)', color: 'var(--color-on-accent)' }}
          >
            {t('Zurück')}
          </button>
        </>
      )}
    </div>
  )
}
