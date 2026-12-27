import { useState, useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import { Cross, MailCheck, Eye, EyeOff, BookMarked } from 'lucide-react'
import { useAuth } from '../hooks/useAuth'
import { useChangePassword } from '../hooks/useChangePassword'
import { supabase } from '../lib/supabase'
import { useToast } from '../context/ToastContext'
import { useYouVersionSignIn } from '../hooks/useYouVersionAccount'
import { TERMS_PATH, PRIVACY_PATH } from '../lib/legal'
import { useT } from '../i18n'

// Offene E-Mail-Bestätigung merken, damit die Code-Eingabe auch nach einem
// App-Neustart (z. B. nach dem Wechsel in die Mail-App) wieder erscheint.
const PENDING_VERIFY_KEY = 'oikos_pending_verify'
const PENDING_VERIFY_MAX_AGE_MS = 24 * 60 * 60 * 1000
const RESEND_COOLDOWN_S = 60
const CODE_LENGTH = 6

// Setzt `node` (z. B. fett gedruckte E-Mail) an die Stelle von {email} im übersetzten Text.
function withEmail(text, node) {
  const parts = text.split('{email}')
  return parts.flatMap((p, i) => (i < parts.length - 1 ? [p, node] : [p]))
}

function readPendingVerify() {
  try {
    const raw = localStorage.getItem(PENDING_VERIFY_KEY)
    if (!raw) return null
    const p = JSON.parse(raw)
    if (!p?.email || Date.now() - (p.ts || 0) > PENDING_VERIFY_MAX_AGE_MS) {
      localStorage.removeItem(PENDING_VERIFY_KEY)
      return null
    }
    return p
  } catch { return null }
}
function savePendingVerify(email) {
  try { localStorage.setItem(PENDING_VERIFY_KEY, JSON.stringify({ email, ts: Date.now() })) } catch { /* ignore */ }
}
function clearPendingVerify() {
  try { localStorage.removeItem(PENDING_VERIFY_KEY) } catch { /* ignore */ }
}

function authErrorCode(err) {
  return (err?.code || err?.error_code || '').toString()
}
function isRateLimit(err) {
  const c = authErrorCode(err)
  return err?.status === 429 || c.includes('rate_limit') || /rate limit|security purposes|seconds/i.test(err?.message || '')
}

export default function Auth() {
  const { t, lang } = useT()
  // ?mode=register (Landingpage-CTA) öffnet direkt die Registrierung
  const wantsRegister = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('mode') === 'register'
  const pendingVerify = typeof window !== 'undefined' ? readPendingVerify() : null
  const [view, setView] = useState(pendingVerify ? 'verify' : (wantsRegister ? 'register' : 'login'))
  const [email, setEmail] = useState(pendingVerify?.email || '')
  const [password, setPassword] = useState('')
  const [fullName, setFullName] = useState('')
  const [username, setUsername] = useState('')
  const [gender, setGender] = useState(null)
  const [error, setError] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [emailNotConfirmed, setEmailNotConfirmed] = useState(false)
  // App-Store-Richtlinie 1.2: Nutzer müssen bei der Registrierung Bedingungen
  // mit Null-Toleranz für anstößige Inhalte akzeptieren
  const [acceptedTerms, setAcceptedTerms] = useState(false)

  const { login, register, verifySignupCode, resendSignupCode } = useAuth()
  const [code, setCode] = useState('')
  const [resendIn, setResendIn] = useState(0)
  const lastSubmittedCode = useRef('')
  const { showToast } = useToast()

  // Countdown für "Code erneut senden"
  useEffect(() => {
    if (resendIn <= 0) return
    const timer = setTimeout(() => setResendIn(s => s - 1), 1000)
    return () => clearTimeout(timer)
  }, [resendIn])

  function startVerify(addr) {
    savePendingVerify(addr)
    setCode('')
    lastSubmittedCode.current = ''
    setResendIn(RESEND_COOLDOWN_S)
    setView('verify')
  }

  function handleCodeChange(value) {
    const digits = (value || '').replace(/\D/g, '').slice(0, CODE_LENGTH)
    setCode(digits)
    if (error) setError('')
  }
  const resetFlow = useChangePassword('loggedOut')
  const youversionSignIn = useYouVersionSignIn()

  function goToReset() { setError(''); resetFlow.reset(); setView('reset') }
  function goToLogin() { setError(''); if (view === 'verify') clearPendingVerify(); setView('login') }

  async function handleLoginOrRegister(e) {
    e.preventDefault()
    setError('')
    setEmailNotConfirmed(false)
    setIsLoading(true)
    try {
      if (view === 'login') {
        await login(email, password)
      } else {
        if (!acceptedTerms) {
          setError(t('Bitte akzeptiere die Nutzungsbedingungen.'))
          return
        }
        // Benutzername-Verfügbarkeit vor der Registrierung prüfen
        const { data: available, error: checkErr } = await supabase.rpc('is_username_available', { p_username: username.trim() })
        if (!checkErr && available === false) {
          setError(t('Dieser Benutzername ist bereits vergeben.'))
          return
        }
        const data = await register(email, password, fullName, gender, username.trim())
        if (!data?.session) {
          // E-Mail-Bestätigung per Code nötig
          startVerify(email.trim())
        }
        // Falls Session vorhanden, leitet App.jsx automatisch weiter
        return
      }
    } catch (err) {
      if (err.message?.toLowerCase().includes('email not confirmed')) {
        setEmailNotConfirmed(true)
      } else if (err.code === '23505' || err.message?.toLowerCase().includes('duplicate') || err.message?.toLowerCase().includes('unique')) {
        setError(t('Dieser Benutzername ist bereits vergeben.'))
      } else {
        setError(t(err.message || 'Ein Fehler ist aufgetreten.'))
      }
    } finally {
      setIsLoading(false)
    }
  }

  // Login scheiterte mit "E-Mail nicht bestätigt": neuen Code senden und eingeben lassen
  async function handleResendConfirmation() {
    setIsLoading(true)
    try {
      await resendSignupCode(email)
      setError('')
      setEmailNotConfirmed(false)
      startVerify(email.trim())
      showToast(t('Code gesendet ✓'))
    } catch (err) {
      if (isRateLimit(err)) {
        // Es wurde gerade erst ein Code verschickt – trotzdem zur Eingabe
        setEmailNotConfirmed(false)
        startVerify(email.trim())
        showToast(t('Bitte nutze den zuletzt gesendeten Code oder warte kurz.'), 'error')
      } else {
        showToast(err?.message || t('Fehler beim Senden'), 'error')
      }
    } finally {
      setIsLoading(false)
    }
  }

  async function submitVerifyCode(value) {
    setError('')
    if (value.length !== CODE_LENGTH) { setError(t('Bitte den {n}-stelligen Code aus der E-Mail eingeben.', { n: CODE_LENGTH })); return }
    if (isLoading) return
    lastSubmittedCode.current = value
    setIsLoading(true)
    try {
      await verifySignupCode(email, value)
      clearPendingVerify()
      // Session ist da – App.jsx leitet automatisch weiter
    } catch (err) {
      const c = authErrorCode(err)
      if (isRateLimit(err)) setError(t('Zu viele Versuche. Bitte warte einen Moment.'))
      else if (c === 'otp_expired' || /expired|invalid/i.test(err?.message || '')) setError(t('Der Code ist ungültig oder abgelaufen. Prüfe die Ziffern oder fordere einen neuen Code an.'))
      else if (/fetch|network|timeout/i.test(err?.message || '')) setError(t('Keine Verbindung. Bitte prüfe dein Internet und versuche es erneut.'))
      else setError(t('Der Code ist ungültig oder abgelaufen.'))
    } finally {
      setIsLoading(false)
    }
  }

  function handleVerifySubmit(e) {
    e.preventDefault()
    submitVerifyCode(code)
  }

  // Automatisch prüfen, sobald 6 Ziffern eingegeben/eingefügt wurden
  useEffect(() => {
    if (view === 'verify' && code.length === CODE_LENGTH && code !== lastSubmittedCode.current && !isLoading) {
      submitVerifyCode(code)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, view])

  async function handleResendSignupCode() {
    if (resendIn > 0) return
    try {
      await resendSignupCode(email)
      savePendingVerify(email)
      setCode('')
      lastSubmittedCode.current = ''
      setError('')
      setResendIn(RESEND_COOLDOWN_S)
      showToast(t('Neuer Code gesendet ✓'))
    } catch (err) {
      if (isRateLimit(err)) {
        setResendIn(RESEND_COOLDOWN_S)
        showToast(t('Bitte warte kurz, bevor du einen neuen Code anforderst.'), 'error')
      } else {
        showToast(err?.message || t('Fehler beim Senden'), 'error')
      }
    }
  }

  async function handleSendReset(e) {
    e?.preventDefault()
    await resetFlow.sendCode(email)
  }

  async function handleResendCode() {
    try {
      await resetFlow.sendCode(email)
      showToast(t('Code erneut gesendet ✓'))
    } catch {
      showToast(t('Fehler beim Senden'), 'error')
    }
  }

  async function handleResetSubmit(e) {
    e.preventDefault()
    const ok = await resetFlow.submit(email)
    if (ok) {
      showToast(t('Passwort geändert ✓'))
      goToLogin()
    }
  }

  return (
    <div className="bg-bg flex flex-col items-center relative h-full justify-start p-6 pt-10 pb-10 overflow-y-auto overflow-x-hidden">
      {/* Decorative circles */}
      <div className="absolute -top-20 -right-20 w-72 h-72 rounded-full bg-accent/10 pointer-events-none blur-2xl" />
      <div className="absolute -bottom-24 -left-24 w-80 h-80 rounded-full bg-accent/5 pointer-events-none blur-3xl animate-pulse" />

      {/* Logo Section */}
      <div className="text-center relative z-10 animate-fade-in mb-10">
        <h1 className="text-4xl font-bold text-warm-1 tracking-tight leading-none mb-2 drop-shadow-sm">
          Oikos Connect
        </h1>
        <div className="flex justify-center mb-2">
          <Cross size={22} className="text-warm-2" strokeWidth={2.5} />
        </div>
        <p className="italic text-sm text-dark-muted leading-relaxed">
          {t('„Dein Umfeld. Dein Gebet. Deine Mission."')}
        </p>
      </div>

      {/* Main Card */}
      <div className="w-full max-w-sm glass-panel rounded-3xl relative z-10 animate-slide-up p-7">

        {/* Login & Register Logic */}
        {(view === 'login' || view === 'register') && (
          <>
            {/* Tab Switch */}
            <div className="flex bg-warm-4/50 p-1.5 rounded-2xl mb-7 backdrop-blur-sm">
              {[['login', t('Anmelden')], ['register', t('Registrieren')]].map(([k, label]) => (
                <button
                  key={k}
                  onClick={() => { setView(k); setError('') }}
                  className={`flex-1 py-2.5 rounded-xl text-sm font-medium transition-all duration-300 ${
                    view === k 
                      ? 'bg-bg text-warm-1 shadow-sm font-semibold' 
                      : 'text-dark-muted hover:text-dark'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <form onSubmit={handleLoginOrRegister} className="flex flex-col gap-4">
              {view === 'register' && (
                <>
                  <div className="flex flex-col gap-1.5">
                    <label className="text-sm font-medium text-dark-muted ml-1">{t('Vollständiger Name')}</label>
                    <input 
                      type="text" 
                      value={fullName} 
                      onChange={e => setFullName(e.target.value)} 
                      placeholder={t('Max Mustermann')} 
                      required 
                      className="w-full px-4 py-3 rounded-xl border-[1.5px] border-warm-3 bg-paper focus:bg-bg focus:border-warm-1 focus:ring-4 focus:ring-warm-1/10 transition-all outline-none text-dark placeholder:text-dark-light"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="text-sm font-medium text-dark-muted ml-1">{t('Benutzername')}</label>
                    <input
                      type="text"
                      value={username}
                      onChange={e => setUsername(e.target.value)}
                      placeholder={t('z.B. max_mustermann')}
                      required
                      minLength={3}
                      autoCapitalize="none"
                      autoCorrect="off"
                      className="w-full px-4 py-3 rounded-xl border-[1.5px] border-warm-3 bg-paper focus:bg-bg focus:border-warm-1 focus:ring-4 focus:ring-warm-1/10 transition-all outline-none text-dark placeholder:text-dark-light"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="text-sm font-medium text-dark-muted ml-1">{t('Geschlecht')}</label>
                    <div className="flex gap-2">
                      {[['brother', t('🙋‍♂️ Bruder')], ['sister', t('🙋‍♀️ Schwester')]].map(([val, label]) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => setGender(val)}
                          className={`flex-1 py-3 px-2 rounded-xl text-sm font-medium transition-all border ${
                            gender === val 
                              ? 'bg-accent text-[var(--color-on-accent)] border-accent shadow-md shadow-accent/20' 
                              : 'bg-paper text-dark-muted border-warm-3 hover:border-warm-2/50'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}

              <div className="flex flex-col gap-1.5">
                <label className="text-sm font-medium text-dark-muted ml-1">{t('E-Mail')}</label>
                <input 
                  type="email" 
                  value={email} 
                  onChange={e => setEmail(e.target.value)} 
                  placeholder={t('name@beispiel.de')} 
                  required 
                  className="w-full px-4 py-3 rounded-xl border-[1.5px] border-warm-3 bg-paper focus:bg-bg focus:border-warm-1 focus:ring-4 focus:ring-warm-1/10 transition-all outline-none text-dark placeholder:text-dark-light"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <div className="flex justify-between items-baseline px-1">
                  <label className="text-sm font-medium text-dark-muted">{t('Passwort')}</label>
                  {view === 'login' && (
                    <button 
                      type="button" 
                      onClick={goToReset} 
                      className="text-xs font-medium text-accent-dark hover:opacity-80 transition-opacity"
                    >
                      {t('Passwort vergessen?')}
                    </button>
                  )}
                </div>
                <div className="relative">
                  <input 
                    type={showPassword ? 'text' : 'password'} 
                    value={password} 
                    onChange={e => setPassword(e.target.value)} 
                    placeholder={view === 'register' ? t('Mindestens 8 Zeichen') : t('Dein Passwort')} 
                    required minLength={view === 'register' ? 8 : undefined} 
                    className="w-full pl-4 pr-12 py-3 rounded-xl border-[1.5px] border-warm-3 bg-paper focus:bg-bg focus:border-warm-1 focus:ring-4 focus:ring-warm-1/10 transition-all outline-none text-dark placeholder:text-dark-light"
                  />
                  <button 
                    type="button" 
                    onClick={() => setShowPassword(v => !v)} 
                    aria-label={showPassword ? t('Passwort verbergen') : t('Passwort anzeigen')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 text-dark-light hover:text-accent-dark transition-colors rounded-lg"
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>

              {error && (
                <div className="bg-error-bg text-error text-sm p-3 rounded-xl text-center font-medium animate-fade-in border border-error/20">
                  {error}
                </div>
              )}

              {emailNotConfirmed && (
                <div className="bg-gold-light text-gold-text text-sm p-3 rounded-xl animate-fade-in border border-gold/30">
                  <p className="font-medium mb-1">{t('E-Mail noch nicht bestätigt.')}</p>
                  <p className="text-xs text-gold-text mb-2">{t('Gib den 6-stelligen Code aus der E-Mail ein, um dich anzumelden.')}</p>
                  <button
                    type="button"
                    onClick={handleResendConfirmation}
                    disabled={isLoading}
                    className="text-xs font-bold text-accent-dark hover:opacity-80 transition-opacity disabled:opacity-50"
                  >
                    {t('Neuen Code per E-Mail senden →')}
                  </button>
                </div>
              )}

              {view === 'register' && (
                <label className="flex items-start gap-3 text-sm text-dark-light" style={{ cursor: 'pointer', lineHeight: 1.45 }}>
                  <input
                    type="checkbox"
                    checked={acceptedTerms}
                    onChange={e => setAcceptedTerms(e.target.checked)}
                    style={{ width: 18, height: 18, marginTop: 1, flexShrink: 0, accentColor: 'var(--color-accent)' }}
                  />
                  <span>
                    {t('Ich akzeptiere die')}{' '}
                    <Link to={TERMS_PATH} className="font-semibold text-accent-dark underline">{t('Nutzungsbedingungen')}</Link>
                    {' '}{t('(keine Toleranz für anstößige Inhalte oder Belästigung) und habe die')}{' '}
                    <Link to={PRIVACY_PATH} className="font-semibold text-accent-dark underline">{t('Datenschutzerklärung')}</Link>
                    {lang === 'de' ? ' ' : ''}{t('gelesen.')}
                  </span>
                </label>
              )}

              <button
                type="submit" 
                disabled={isLoading || (view === 'register' && (!gender || !username.trim() || !acceptedTerms))}
                className="w-full py-3.5 mt-2 rounded-xl font-semibold text-[var(--color-on-accent)] bg-accent hover:bg-accent-dark hover:shadow-lg hover:shadow-accent/40 disabled:opacity-50 disabled:cursor-not-allowed transition-all duration-300"
              >
                {isLoading ? t('Einen Moment...') : view === 'login' ? t('Anmelden') : t('Konto erstellen')}
              </button>
            </form>

            {/* YouVersion-Login: im Browser direkt, in der App über den System-Browser
                (siehe useYouVersionSignIn). */}
            <>
            <div className="flex items-center gap-3 my-5">
              <div className="flex-1 h-px bg-warm-3" />
              <span className="text-xs font-medium text-dark-light">{t('oder')}</span>
              <div className="flex-1 h-px bg-warm-3" />
            </div>

            <button
              type="button"
              onClick={youversionSignIn.start}
              disabled={youversionSignIn.starting}
              className="w-full py-3.5 rounded-xl font-semibold text-dark bg-paper border-[1.5px] border-warm-3 hover:border-warm-1 disabled:opacity-50 disabled:cursor-not-allowed transition-all duration-300 flex items-center justify-center gap-2"
            >
              <BookMarked size={18} />
              {youversionSignIn.starting ? t('Einen Moment...') : (view === 'login' ? t('Mit YouVersion anmelden') : t('Mit YouVersion registrieren'))}
            </button>
            {youversionSignIn.error && (
              <div className="bg-error-bg text-error text-sm p-3 rounded-xl text-center font-medium animate-fade-in border border-error/20 mt-3">
                {t(youversionSignIn.error)}
              </div>
            )}
            </>

            <p className="text-xs text-dark-light text-center mt-5" style={{ lineHeight: 1.5 }}>
              {t('Mit der Nutzung von Oikos Connect akzeptierst du unsere')}{' '}
              <Link to={TERMS_PATH} className="underline">{t('Nutzungsbedingungen')}</Link> {t('und')}{' '}
              <Link to={PRIVACY_PATH} className="underline">{t('Datenschutzerklärung')}</Link>.
            </p>
          </>
        )}

        {/* Password Reset Logic – Code statt Link, funktioniert immer auf dem
            Gerät, auf dem man gerade ist */}
        {view === 'reset' && resetFlow.step === 'request' && (
          <div className="animate-fade-in">
            <button onClick={goToLogin} className="flex items-center gap-1.5 text-sm font-medium text-dark-muted hover:text-accent-dark transition-colors mb-6">
              {t('← Zurück')}
            </button>
            <h3 className="text-2xl font-bold text-dark mb-2">{t('Passwort zurücksetzen')}</h3>
            <p className="text-sm text-dark-muted mb-6 leading-relaxed">
              {t('Gib deine E-Mail-Adresse ein, und wir senden dir einen Code zum Zurücksetzen deines Passworts.')}
            </p>

            <form onSubmit={handleSendReset} className="flex flex-col gap-5">
              <div className="flex flex-col gap-1.5">
                <label className="text-sm font-medium text-dark-muted ml-1">{t('E-Mail')}</label>
                <input
                  autoFocus
                  type="email"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  placeholder={t('name@beispiel.de')}
                  required
                  className="w-full px-4 py-3 rounded-xl border-[1.5px] border-warm-3 bg-paper focus:bg-bg focus:border-warm-1 focus:ring-4 focus:ring-warm-1/10 transition-all outline-none text-dark placeholder:text-dark-light"
                />
              </div>

              {resetFlow.error && (
                <div className="bg-error-bg text-error text-sm p-3 rounded-xl text-center font-medium animate-fade-in border border-error/20">
                  {t(resetFlow.error)}
                </div>
              )}

              <button
                type="submit"
                disabled={resetFlow.isLoading || !email.trim()}
                className="w-full py-3.5 rounded-xl font-semibold text-[var(--color-on-accent)] bg-accent hover:bg-accent-dark hover:shadow-lg hover:shadow-accent/40 disabled:opacity-50 disabled:cursor-not-allowed transition-all duration-300"
              >
                {resetFlow.isLoading ? t('Sende…') : t('Code senden')}
              </button>
            </form>
          </div>
        )}

        {/* Code + neues Passwort */}
        {view === 'reset' && resetFlow.step === 'code' && (
          <div className="animate-fade-in">
            <button onClick={goToLogin} className="flex items-center gap-1.5 text-sm font-medium text-dark-muted hover:text-accent-dark transition-colors mb-6">
              {t('← Zurück')}
            </button>
            <h3 className="text-2xl font-bold text-dark mb-2">{t('Code eingeben')}</h3>
            <p className="text-sm text-dark-muted mb-6 leading-relaxed">
              {withEmail(t('Wir haben einen Code an {email} geschickt. Gib ihn hier zusammen mit deinem neuen Passwort ein.'), <strong key="e" className="text-dark">{email}</strong>)}
            </p>

            <form onSubmit={handleResetSubmit} className="flex flex-col gap-5">
              <div className="flex flex-col gap-1.5">
                <label className="text-sm font-medium text-dark-muted ml-1">{t('Code')}</label>
                <input
                  autoFocus
                  type="text"
                  inputMode="numeric"
                  value={resetFlow.code}
                  onChange={e => resetFlow.setCode(e.target.value)}
                  placeholder={t('6-stelliger Code')}
                  required
                  className="w-full px-4 py-3 rounded-xl border-[1.5px] border-warm-3 bg-paper focus:bg-bg focus:border-warm-1 focus:ring-4 focus:ring-warm-1/10 transition-all outline-none text-dark placeholder:text-dark-light tracking-widest"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-sm font-medium text-dark-muted ml-1">{t('Neues Passwort')}</label>
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={resetFlow.password}
                  onChange={e => resetFlow.setPassword(e.target.value)}
                  placeholder={t('Mindestens 8 Zeichen')}
                  required
                  minLength={8}
                  className="w-full px-4 py-3 rounded-xl border-[1.5px] border-warm-3 bg-paper focus:bg-bg focus:border-warm-1 focus:ring-4 focus:ring-warm-1/10 transition-all outline-none text-dark placeholder:text-dark-light"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-sm font-medium text-dark-muted ml-1">{t('Passwort bestätigen')}</label>
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={resetFlow.confirm}
                  onChange={e => resetFlow.setConfirm(e.target.value)}
                  placeholder={t('Passwort wiederholen')}
                  required
                  className="w-full px-4 py-3 rounded-xl border-[1.5px] border-warm-3 bg-paper focus:bg-bg focus:border-warm-1 focus:ring-4 focus:ring-warm-1/10 transition-all outline-none text-dark placeholder:text-dark-light"
                />
              </div>

              {resetFlow.error && (
                <div className="bg-error-bg text-error text-sm p-3 rounded-xl text-center font-medium animate-fade-in border border-error/20">
                  {t(resetFlow.error)}
                </div>
              )}

              <button
                type="submit"
                disabled={resetFlow.isLoading}
                className="w-full py-3.5 rounded-xl font-semibold text-[var(--color-on-accent)] bg-accent hover:bg-accent-dark hover:shadow-lg hover:shadow-accent/40 disabled:opacity-50 disabled:cursor-not-allowed transition-all duration-300"
              >
                {resetFlow.isLoading ? t('Speichere…') : t('Passwort ändern')}
              </button>

              <button
                type="button"
                onClick={handleResendCode}
                disabled={resetFlow.isLoading}
                className="text-sm font-medium text-accent-dark hover:opacity-80 transition-opacity disabled:opacity-50"
              >
                {t('Code erneut senden')}
              </button>
            </form>
          </div>
        )}

        {/* E-Mail bestätigen: 6-stelliger Code */}
        {view === 'verify' && (
          <div className="animate-fade-in">
            <button onClick={goToLogin} className="flex items-center gap-1.5 text-sm font-medium text-dark-muted hover:text-accent-dark transition-colors mb-6">
              {t('← Zurück')}
            </button>
            <div className="w-16 h-16 bg-gold-light/30 rounded-full flex items-center justify-center mx-auto mb-5">
              <MailCheck size={32} className="text-gold" strokeWidth={2} />
            </div>
            <h3 className="text-2xl font-bold text-dark mb-2 text-center">{t('E-Mail bestätigen')}</h3>
            <p className="text-sm text-dark-muted mb-6 leading-relaxed text-center">
              {withEmail(t('Wir haben einen 6-stelligen Code an {email} geschickt. Gib ihn hier ein, um dein Konto zu aktivieren.'), <strong key="e" className="text-dark">{email}</strong>)}
            </p>

            <form onSubmit={handleVerifySubmit} className="flex flex-col gap-5">
              <div className="flex flex-col gap-1.5">
                <label className="text-sm font-medium text-dark-muted ml-1">{t('Code')}</label>
                <input
                  autoFocus
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  autoComplete="one-time-code"
                  name="one-time-code"
                  maxLength={CODE_LENGTH}
                  value={code}
                  onChange={e => handleCodeChange(e.target.value)}
                  onPaste={e => {
                    const text = e.clipboardData?.getData('text') || ''
                    if (text) { e.preventDefault(); handleCodeChange(text) }
                  }}
                  placeholder="••••••"
                  aria-label={t('6-stelliger Bestätigungscode')}
                  required
                  className="w-full px-4 py-3 rounded-xl border-[1.5px] border-warm-3 bg-paper focus:bg-bg focus:border-warm-1 focus:ring-4 focus:ring-warm-1/10 transition-all outline-none text-dark placeholder:text-dark-light text-center text-2xl font-semibold tracking-[0.5em] tabular-nums"
                />
                <p className="text-xs text-dark-light ml-1 mt-1">{t('Keine E-Mail erhalten? Schau auch im Spam-Ordner nach.')}</p>
              </div>

              {error && (
                <div className="bg-error-bg text-error text-sm p-3 rounded-xl text-center font-medium animate-fade-in border border-error/20">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={isLoading || code.length !== CODE_LENGTH}
                className="w-full py-3.5 rounded-xl font-semibold text-[var(--color-on-accent)] bg-accent hover:bg-accent-dark hover:shadow-lg hover:shadow-accent/40 disabled:opacity-50 disabled:cursor-not-allowed transition-all duration-300"
              >
                {isLoading ? t('Prüfe…') : t('Konto aktivieren')}
              </button>

              <button
                type="button"
                onClick={handleResendSignupCode}
                disabled={resendIn > 0}
                className="text-sm font-medium text-dark-muted hover:text-accent-dark transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {resendIn > 0 ? t('Code erneut senden ({n} s)', { n: resendIn }) : t('Code erneut senden')}
              </button>
            </form>
          </div>
        )}

      </div>
    </div>
  )
}
