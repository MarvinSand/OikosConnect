import { useState, useEffect, useRef, lazy, Suspense } from 'react'
import PageHeader from '../components/layout/PageHeader'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useGoBack } from '../hooks/useGoBack'
import {
  ArrowLeft, MailWarning, User, ShieldCheck, Shield, ChevronRight,
  Moon, Globe, MessageCircle, KeyRound, Camera, BookMarked, Ban, FileText, Lock, Mail, HelpCircle, Compass, LayoutGrid } from 'lucide-react'
import { widgetsAvailable } from '../lib/widgets'
import { LEGAL, TERMS_PATH, PRIVACY_PATH, IMPRINT_PATH } from '../lib/legal'
import { supabase } from '../lib/supabase'
import { useAuth } from '../hooks/useAuth'
import { useProfile } from '../hooks/useProfile'
import { useChangePassword } from '../hooks/useChangePassword'
import { useToast } from '../context/ToastContext'
import { useTheme } from '../context/ThemeContext'
import { useYouVersionAccount } from '../hooks/useYouVersionAccount'
import { isNativeApp, publicOrigin } from '../lib/platform'
import { Avatar } from '../components/profile/ProfileTabs'
import { useIsAppAdmin } from '../hooks/useIsAppAdmin'
import { syncRegionGroupsFromCoords } from '../lib/regionGroups'
import ChurchPicker from '../components/common/ChurchPicker'
import { saveChurchCommunity, useChurchCommunity } from '../hooks/useChurchCommunity'
import LanguageSwitcher from '../components/common/LanguageSwitcher'
import { openEngage } from '../lib/engage'
import { useT, tr } from '../i18n'

// Lazy: AddressAutocomplete zieht den Google-Maps-Loader (~161 kB) mit und
// wird erst im Unterbereich „Profil bearbeiten" gebraucht.
const AddressAutocomplete = lazy(() => import('../components/common/AddressAutocomplete'))
const BlockedUsersSheet = lazy(() => import('../components/common/BlockedUsersSheet'))
const FeedbackSheet = lazy(() => import('../components/feedback/FeedbackSheet'))

// Setzt `node` (z. B. fett gedruckte E-Mail) an die Stelle von {email} im übersetzten Text.
function withEmail(text, node) {
  const parts = text.split('{email}')
  return parts.flatMap((p, i) => (i < parts.length - 1 ? [p, node] : [p]))
}

function validateUsername(val) {
  if (!val || val.trim().length < 3) return tr('Mindestens 3 Zeichen')
  if (/\s/.test(val)) return tr('Keine Leerzeichen erlaubt')
  if (!/^[a-zA-Z0-9_]+$/.test(val.trim())) return tr('Nur Buchstaben, Zahlen und _ erlaubt')
  return null
}

function Toggle({ checked, onChange }) {
  return (
    <button
      type="button"
      onClick={onChange}
      role="switch"
      aria-checked={checked}
      style={{
        width: 44, height: 26, borderRadius: 13, flexShrink: 0,
        backgroundColor: checked ? 'var(--color-accent)' : 'var(--color-border)',
        border: 'none', cursor: 'pointer', position: 'relative',
        transition: 'background-color 0.15s',
      }}
    >
      <span
        style={{
          position: 'absolute', top: 2, left: checked ? 20 : 2,
          width: 22, height: 22, borderRadius: '50%', backgroundColor: 'white',
          transition: 'left 0.15s', boxShadow: '0 1px 3px rgba(0,0,0,0.15)',
        }}
      />
    </button>
  )
}

function FieldRow({ label, children }) {
  return (
    <div style={{ marginBottom: 18 }}>
      <label
        style={{
          display: 'block', fontSize: 12, fontWeight: 600,
          color: 'var(--color-text-secondary)', marginBottom: 6,
          textTransform: 'uppercase', letterSpacing: '0.04em',
        }}
      >
        {label}
      </label>
      {children}
    </div>
  )
}

function ToggleRow({ label, checked, onChange }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 0', marginTop: 4 }}>
      <span style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>{label}</span>
      <Toggle checked={checked} onChange={onChange} />
    </div>
  )
}

// Größere Toggle-Zeile mit Icon + Beschreibung (für Datenschutz/Darstellung)
function SettingToggle({ icon: Icon, title, desc, checked, onChange }) {
  return (
    <div
      className="set-row"
    >
      <span className="set-icon"><Icon size={18} /></span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <p style={{ margin: 0, fontSize: 15, fontWeight: 500, color: 'var(--color-text)' }}>{title}</p>
        {desc && <p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--color-text-secondary)', lineHeight: 1.4 }}>{desc}</p>}
      </div>
      <Toggle checked={checked} onChange={onChange} />
    </div>
  )
}

// Menü-Eintrag im Einstellungs-Hub
function MenuRow({ icon: Icon, title, desc, onClick, disabled }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      style={{
        cursor: disabled ? 'wait' : 'pointer', opacity: disabled ? 0.6 : 1,
      }}
      className="set-row"
    >
      <span className="set-icon"><Icon size={18} /></span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <p style={{ margin: 0, fontSize: 15, fontWeight: 500, color: 'var(--color-text)' }}>{title}</p>
        {desc && <p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--color-text-secondary)' }}>{desc}</p>}
      </div>
      <ChevronRight size={18} color="var(--color-text-tertiary)" />
    </button>
  )
}

const inputStyle = {
  width: '100%', padding: '10px 12px', borderRadius: 10,
  border: '1px solid var(--color-border)', backgroundColor: 'var(--color-bg)',
  fontSize: 14, color: 'var(--color-text)', outline: 'none', fontFamily: 'inherit',
}

// Umhüllt einen Abschnitt mit einer ID zum Scrollen + kurzer Hervorhebung,
// wenn er über ?anchor=… von der Home-Karte aus angesprungen wird.
function AnchorSection({ id, activeAnchor, children }) {
  const ref = useRef(null)
  const [highlight, setHighlight] = useState(false)

  useEffect(() => {
    if (activeAnchor !== id || !ref.current) return
    ref.current.scrollIntoView({ behavior: 'smooth', block: 'center' })
    setHighlight(true)
    const t = setTimeout(() => setHighlight(false), 1600)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeAnchor, id])

  return (
    <div
      ref={ref}
      id={id}
      style={{
        borderRadius: 14,
        boxShadow: highlight ? '0 0 0 2px var(--color-accent)' : '0 0 0 2px transparent',
        transition: 'box-shadow 0.4s ease',
      }}
    >
      {children}
    </div>
  )
}

function DeleteModal({ onCancel, onConfirm, loading }) {
  const { t } = useT()
  return (
    <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.4)', zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div style={{ backgroundColor: 'var(--color-bg)', borderRadius: 14, padding: 24, maxWidth: 380, width: '100%' }}>
        <h3 style={{ fontSize: 18, fontWeight: 700, color: 'var(--color-text)', marginBottom: 10 }}>
          {t('Bist du sicher?')}
        </h3>
        <p style={{ fontSize: 14, color: 'var(--color-text-secondary)', lineHeight: 1.55, marginBottom: 20 }}>
          {t('Dein Account und alle deine Daten werden unwiderruflich gelöscht.')}
        </p>
        <div style={{ display: 'flex', gap: 10 }}>
          <button onClick={onCancel} style={{ flex: 1, padding: '12px 0', borderRadius: 10, border: '1px solid var(--color-border)', background: 'none', fontSize: 14, color: 'var(--color-text-secondary)', cursor: 'pointer' }}>
            {t('Abbrechen')}
          </button>
          <button onClick={onConfirm} disabled={loading} style={{ flex: 1, padding: '12px 0', borderRadius: 10, border: 'none', backgroundColor: 'var(--color-error)', color: 'white', fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>
            {loading ? t('Lösche…') : t('Ja, löschen')}
          </button>
        </div>
      </div>
    </div>
  )
}

function ChangePasswordModal({ email, onClose }) {
  const { t } = useT()
  const { showToast } = useToast()
  const flow = useChangePassword('loggedIn')

  useEffect(() => {
    flow.sendCode(email)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function handleSubmit(e) {
    e.preventDefault()
    const ok = await flow.submit(email)
    if (ok) {
      showToast(t('Passwort geändert ✓'))
      setTimeout(onClose, 1200)
    }
  }

  return (
    <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.4)', zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div style={{ backgroundColor: 'var(--color-bg)', borderRadius: 14, padding: 24, maxWidth: 380, width: '100%' }}>
        <h3 style={{ fontSize: 18, fontWeight: 700, color: 'var(--color-text)', marginBottom: 10 }}>
          {t('Passwort ändern')}
        </h3>

        {flow.step === 'request' && (
          <p style={{ fontSize: 14, color: 'var(--color-text-secondary)', lineHeight: 1.55, marginBottom: 20 }}>
            {flow.isLoading ? t('Code wird gesendet…') : t('Einen Moment…')}
          </p>
        )}

        {flow.step === 'code' && (
          <form onSubmit={handleSubmit}>
            <p style={{ fontSize: 13, color: 'var(--color-text-secondary)', lineHeight: 1.5, marginBottom: 16 }}>
              {withEmail(t('Wir haben zur Sicherheit einen Code an {email} geschickt. Gib ihn zusammen mit deinem neuen Passwort ein.'), <strong key="e">{email}</strong>)}
            </p>
            <div style={{ marginBottom: 12 }}>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--color-text-secondary)', marginBottom: 6 }}>{t('Code')}</label>
              <input
                autoFocus
                type="text"
                inputMode="numeric"
                value={flow.code}
                onChange={e => flow.setCode(e.target.value)}
                placeholder={t('6-stelliger Code')}
                required
                style={{ ...inputStyle, letterSpacing: '0.1em' }}
              />
            </div>
            <div style={{ marginBottom: 12 }}>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--color-text-secondary)', marginBottom: 6 }}>{t('Neues Passwort')}</label>
              <input
                type="password"
                value={flow.password}
                onChange={e => flow.setPassword(e.target.value)}
                placeholder={t('Mindestens 8 Zeichen')}
                required
                minLength={8}
                style={inputStyle}
              />
            </div>
            <div style={{ marginBottom: 16 }}>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--color-text-secondary)', marginBottom: 6 }}>{t('Passwort bestätigen')}</label>
              <input
                type="password"
                value={flow.confirm}
                onChange={e => flow.setConfirm(e.target.value)}
                placeholder={t('Passwort wiederholen')}
                required
                style={inputStyle}
              />
            </div>

            {flow.error && (
              <p style={{ fontSize: 13, color: 'var(--color-error)', marginBottom: 16 }}>{t(flow.error)}</p>
            )}

            <div style={{ display: 'flex', gap: 10 }}>
              <button type="button" onClick={onClose} style={{ flex: 1, padding: '12px 0', borderRadius: 10, border: '1px solid var(--color-border)', background: 'none', fontSize: 14, color: 'var(--color-text-secondary)', cursor: 'pointer' }}>
                {t('Abbrechen')}
              </button>
              <button type="submit" disabled={flow.isLoading} style={{ flex: 1, padding: '12px 0', borderRadius: 10, border: 'none', backgroundColor: 'var(--color-accent)', color: 'var(--color-on-accent)', fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>
                {flow.isLoading ? t('Speichere…') : t('Ändern')}
              </button>
            </div>
          </form>
        )}

        {flow.step === 'done' && (
          <p style={{ fontSize: 14, color: 'var(--color-text-secondary)' }}>{t('Passwort geändert ✓')}</p>
        )}

        {flow.step === 'request' && (
          <button onClick={onClose} style={{ width: '100%', padding: '12px 0', borderRadius: 10, border: '1px solid var(--color-border)', background: 'none', fontSize: 14, color: 'var(--color-text-secondary)', cursor: 'pointer' }}>
            {t('Abbrechen')}
          </button>
        )}
      </div>
    </div>
  )
}

function ChangeEmailModal({ currentEmail, onClose }) {
  const { t } = useT()
  const { showToast } = useToast()
  const [newEmail, setNewEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [pendingEmail, setPendingEmail] = useState(null)

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')
    const next = newEmail.trim().toLowerCase()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(next)) { setError(t('Bitte gib eine gültige E-Mail-Adresse ein.')); return }
    if (next === (currentEmail || '').toLowerCase()) { setError(t('Das ist bereits deine aktuelle E-Mail-Adresse.')); return }
    setBusy(true)
    try {
      // Zur Sicherheit mit dem aktuellen Passwort bestätigen (schützt vor
      // fremdem Zugriff auf ein entsperrtes Gerät)
      const { error: authErr } = await supabase.auth.signInWithPassword({ email: currentEmail, password })
      if (authErr) { setError(t('Das Passwort ist nicht korrekt.')); return }

      const { data, error: updErr } = await supabase.auth.updateUser(
        { email: next },
        { emailRedirectTo: publicOrigin() + '/auth/callback' },
      )
      if (updErr) {
        const msg = (updErr.message || '').toLowerCase()
        setError(msg.includes('already') || msg.includes('registered')
          ? t('Diese E-Mail-Adresse wird bereits verwendet.')
          : (updErr.message || t('E-Mail konnte nicht geändert werden.')))
        return
      }
      if ((data?.user?.email || '').toLowerCase() === next) {
        await supabase.auth.refreshSession()
        showToast(t('E-Mail-Adresse geändert ✓'))
        onClose()
      } else {
        // Projekt verlangt Bestätigung: Link an die neue Adresse gesendet
        setPendingEmail(next)
      }
    } catch (err) {
      setError(err?.message || t('E-Mail konnte nicht geändert werden.'))
    } finally {
      setBusy(false)
    }
  }

  const labelStyle = { display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--color-text-secondary)', marginBottom: 6 }

  return (
    <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.4)', zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div style={{ backgroundColor: 'var(--color-bg)', borderRadius: 14, padding: 24, maxWidth: 380, width: '100%' }}>
        <h3 style={{ fontSize: 18, fontWeight: 700, color: 'var(--color-text)', marginBottom: 10 }}>
          {t('E-Mail-Adresse ändern')}
        </h3>

        {pendingEmail ? (
          <>
            <p style={{ fontSize: 14, color: 'var(--color-text-secondary)', lineHeight: 1.55, marginBottom: 20 }}>
              {withEmail(t('Wir haben einen Bestätigungslink an {email} geschickt. Die Änderung wird wirksam, sobald du ihn öffnest.'), <strong key="e">{pendingEmail}</strong>)}
            </p>
            <button onClick={onClose} style={{ width: '100%', padding: '12px 0', borderRadius: 10, border: 'none', backgroundColor: 'var(--color-accent)', color: 'var(--color-on-accent)', fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>
              {t('Okay')}
            </button>
          </>
        ) : (
          <form onSubmit={handleSubmit}>
            <p style={{ fontSize: 13, color: 'var(--color-text-secondary)', lineHeight: 1.5, marginBottom: 16 }}>
              {t('Aktuell:')} <strong>{currentEmail}</strong>
            </p>
            <div style={{ marginBottom: 12 }}>
              <label style={labelStyle}>{t('Neue E-Mail-Adresse')}</label>
              <input autoFocus type="email" autoComplete="email" value={newEmail} onChange={e => setNewEmail(e.target.value)} placeholder={t('name@beispiel.de')} required style={inputStyle} />
            </div>
            <div style={{ marginBottom: 16 }}>
              <label style={labelStyle}>{t('Aktuelles Passwort')}</label>
              <input type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} placeholder={t('Zur Bestätigung')} required style={inputStyle} />
            </div>
            {error && <p style={{ fontSize: 13, color: 'var(--color-error)', marginBottom: 16 }}>{error}</p>}
            <div style={{ display: 'flex', gap: 10 }}>
              <button type="button" onClick={onClose} style={{ flex: 1, padding: '12px 0', borderRadius: 10, border: '1px solid var(--color-border)', background: 'none', fontSize: 14, color: 'var(--color-text-secondary)', cursor: 'pointer' }}>
                {t('Abbrechen')}
              </button>
              <button type="submit" disabled={busy} style={{ flex: 1, padding: '12px 0', borderRadius: 10, border: 'none', backgroundColor: 'var(--color-accent)', color: 'var(--color-on-accent)', fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>
                {busy ? t('Speichere…') : t('Ändern')}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}

export default function SettingsView() {
  const { t } = useT()
  const { isAppAdmin } = useIsAppAdmin()
  const navigate = useNavigate()
  const goBack = useGoBack('/profile')
  const { profile, updateProfile, uploadAvatar, deleteAccount, loading: profileLoading } = useProfile({ useCache: true, withStats: false })
  const { user, resendVerificationEmail, logout } = useAuth()
  const { showToast } = useToast()
  const { theme, toggleTheme } = useTheme()
  const fileInputRef = useRef(null)
  const [avatarUploading, setAvatarUploading] = useState(false)
  const yv = useYouVersionAccount()

  // 'hub' | 'profile' | 'privacy' – Deep-Link via ?section=privacy&anchor=bio
  const [searchParams] = useSearchParams()
  const initialSection = ['profile', 'privacy'].includes(searchParams.get('section'))
    ? searchParams.get('section')
    : 'hub'
  const [section, setSection] = useState(initialSection)
  const activeAnchor = searchParams.get('anchor')

  const [form, setForm] = useState({
    full_name: '', username: '',
    birthday: '', is_christian: null, gender: null,
    city: '', show_city: true,
    church_name: '', show_church: true,
    bio_text: '', show_bio: true,
  })
  // Mit der Gemeinde verknüpfte Community: undefined = nicht angefasst, dann gilt die gespeicherte.
  const savedChurchCommunity = useChurchCommunity(user?.id, profile?.church_name)
  const [pickedChurchCommunity, setPickedChurchCommunity] = useState(undefined)
  const churchCommunity = pickedChurchCommunity === undefined ? savedChurchCommunity : pickedChurchCommunity
  const [usernameError, setUsernameError] = useState('')
  const [saving, setSaving] = useState(false)
  const [showDelete, setShowDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [resending, setResending] = useState(false)
  const [showChangePassword, setShowChangePassword] = useState(false)
  const [showChangeEmail, setShowChangeEmail] = useState(false)
  const [showBlocked, setShowBlocked] = useState(false)
  const [showContact, setShowContact] = useState(false)

  // Datenschutz-Toggles
  const [showOnMap, setShowOnMap] = useState(false)
  const [dmSiblingsOnly, setDmSiblingsOnly] = useState(false)
  const [locValue, setLocValue] = useState(null)
  const [savingLoc, setSavingLoc] = useState(false)

  // Startwert kommt aus dem Cache; frische Daten nur übernehmen, solange
  // noch nichts geändert wurde.
  const editedRef = useRef(false)
  useEffect(() => {
    if (!profile || editedRef.current) return
    setForm({
      full_name: profile.full_name || '',
      username: profile.username || '',
      birthday: profile.birthday || '',
      is_christian: profile.is_christian ?? null,
      gender: profile.gender || null,
      city: profile.city || '',
      show_city: profile.show_city ?? true,
      church_name: profile.church_name || '',
      show_church: profile.show_church ?? true,
      bio_text: profile.bio_text || '',
      show_bio: profile.show_bio ?? true,
    })
    setShowOnMap(profile.show_on_world_map ?? false)
    setLocValue(
      profile.latitude != null && profile.longitude != null
        ? { shortName: profile.city || tr('Mein Standort'), lat: profile.latitude, lng: profile.longitude }
        : null
    )
  }, [profile])

  function setField(key, value) {
    editedRef.current = true
    setForm(f => ({ ...f, [key]: value }))
    if (key === 'username') setUsernameError('')
  }

  async function handleSave() {
    const err = validateUsername(form.username)
    if (err) { setUsernameError(err); return }
    setSaving(true)
    const churchName = form.church_name.trim()
    const churchChanged = churchName !== (profile?.church_name || '').trim()
    try {
      await updateProfile({
        full_name: form.full_name.trim() || null,
        username: form.username.trim(),
        birthday: form.birthday || null,
        is_christian: form.is_christian,
        gender: form.gender,
        city: form.city.trim() || null,
        show_city: form.show_city,
        church_name: churchName || null,
        show_church: form.show_church,
        bio_text: form.bio_text.trim() || null,
        show_bio: form.show_bio,
      })
      if (pickedChurchCommunity !== undefined && (churchChanged || churchCommunity?.id !== savedChurchCommunity?.id)) {
        await saveChurchCommunity(user.id, churchName ? churchCommunity : null)
      }
      showToast(t('Profil gespeichert ✓'))
    } catch (e) {
      if (e.code === '23505') setUsernameError(t('Dieser Username ist bereits vergeben'))
      else showToast(t('Fehler beim Speichern'), 'error')
    } finally {
      setSaving(false)
    }
  }

  // Direktnachrichten: Standard = jeder darf schreiben; Schalter = nur Geschwister
  useEffect(() => {
    if (!user?.id) return
    supabase.from('profiles').select('dm_siblings_only').eq('id', user.id).maybeSingle()
      .then(({ data }) => setDmSiblingsOnly(!!data?.dm_siblings_only))
  }, [user?.id])

  async function handleToggleDm() {
    const next = !dmSiblingsOnly
    setDmSiblingsOnly(next)
    try {
      await updateProfile({ dm_siblings_only: next })
      showToast(next ? t('Nur Geschwister dürfen dir schreiben ✓') : t('Alle dürfen dir schreiben ✓'))
    } catch {
      setDmSiblingsOnly(!next)
      showToast(t('Fehler beim Speichern'), 'error')
    }
  }

  async function handleToggleMap() {
    const next = !showOnMap
    setShowOnMap(next)
    try {
      await updateProfile({ show_on_world_map: next })
      if (next && profile?.latitude != null && profile?.longitude != null) {
        syncRegionGroupsFromCoords(profile.latitude, profile.longitude).catch(() => {})
      }
      showToast(next ? t('Auf der Weltkarte sichtbar ✓') : t('Nicht mehr auf der Weltkarte'))
    } catch {
      setShowOnMap(!next)
      showToast(t('Fehler beim Speichern'), 'error')
    }
  }

  async function handleSelectLocation(loc) {
    if (!loc?.lat || !loc?.lng) return
    setLocValue({ shortName: loc.shortName, lat: loc.lat, lng: loc.lng })
    setField('city', loc.city || loc.shortName || form.city)
    setSavingLoc(true)
    try {
      // Ort im Profil = Ort auf der Weltkarte: Adresse speichern und die
      // Weltkarte-Sichtbarkeit einschalten (Genauigkeit bleibt wie eingestellt)
      await updateProfile({
        latitude: loc.lat,
        longitude: loc.lng,
        city: loc.city || loc.shortName || null,
        country: loc.country || null,
        address_full: loc.address || null,
        address_street: loc.street || null,
        address_district: loc.district || null,
        show_on_world_map: true,
        world_map_last_updated: new Date().toISOString(),
      })
      setShowOnMap(true)
      syncRegionGroupsFromCoords(loc.lat, loc.lng).catch(() => {})
      showToast(t('Standort aktualisiert – auch auf der Weltkarte sichtbar ✓'))
    } catch {
      showToast(t('Fehler beim Speichern'), 'error')
    } finally {
      setSavingLoc(false)
    }
  }

  async function handleAvatarChange(e) {
    const file = e.target.files?.[0]
    if (!file) return
    setAvatarUploading(true)
    try {
      await uploadAvatar(file)
      showToast(t('Profilbild aktualisiert ✓'))
    } catch {
      showToast(t('Fehler beim Hochladen'), 'error')
    } finally {
      setAvatarUploading(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  async function handleResendVerification() {
    setResending(true)
    try {
      await resendVerificationEmail()
      showToast(t('Bestätigungs-E-Mail gesendet ✓'))
    } catch {
      showToast(t('Fehler beim Senden'), 'error')
    } finally {
      setResending(false)
    }
  }

  async function handleDelete() {
    setDeleting(true)
    try {
      await deleteAccount()
    } catch {
      showToast(t('Fehler beim Löschen'), 'error')
      setDeleting(false)
      setShowDelete(false)
    }
  }

  if (profileLoading) {
    return <div style={{ padding: 24, color: 'var(--color-text-tertiary)' }}>{t('Lade…')}</div>
  }

  // Maßgeblich ist der Auth-Zustand (E-Mail-Bestätigung ist im Projekt automatisch);
  // profiles.email_verified wurde nur im Callback-Flow gesetzt und blieb sonst false.
  const emailNotVerified = !!user && !user.email_confirmed_at
  const title = section === 'profile' ? t('Profil bearbeiten')
    : section === 'privacy' ? t('Ansicht & Datenschutz')
    : t('Einstellungen')

  function handleBack() {
    if (section !== 'hub') setSection('hub')
    else goBack()
  }

  return (
    <div className="bg-bg min-h-full pb-24 md:pb-10 page-col">
      {/* Header */}
<PageHeader title={title} onBack={handleBack} />

      {/* ─── HUB ─── */}
      {section === 'hub' && (
        <>
          {emailNotVerified && (
            <div style={{ margin: '16px 16px 0', padding: '12px 14px', border: '1px solid var(--color-border)', borderRadius: 10, display: 'flex', gap: 10, alignItems: 'flex-start' }}>
              <MailWarning size={18} style={{ flexShrink: 0, marginTop: 2, color: 'var(--color-text-secondary)' }} />
              <div style={{ flex: 1 }}>
                <p style={{ fontSize: 13, fontWeight: 600, margin: 0, color: 'var(--color-text)' }}>
                  {t('E-Mail noch nicht verifiziert')}
                </p>
                <p style={{ fontSize: 12, margin: '4px 0 8px', color: 'var(--color-text-secondary)' }}>
                  {t('Bitte bestätige')} <strong>{user?.email}</strong>.
                </p>
                <button onClick={handleResendVerification} disabled={resending} style={{ border: 'none', background: 'none', padding: 0, fontSize: 12, fontWeight: 600, color: 'var(--color-accent-dark)', cursor: 'pointer' }}>
                  {resending ? t('Sende…') : t('Jetzt verifizieren →')}
                </button>
              </div>
            </div>
          )}

          <div style={{ padding: '20px 16px' }}>
          <div className="set-group">
            <MenuRow
              icon={User}
              title={t('Profil bearbeiten')}
              onClick={() => setSection('profile')}
            />
            <MenuRow
              icon={ShieldCheck}
              title={t('Ansicht & Datenschutz')}
              onClick={() => setSection('privacy')}
            />
            <LanguageSwitcher />
            {widgetsAvailable && (
              <MenuRow icon={LayoutGrid} title={t('Widgets')} desc={t('Für Home- und Sperrbildschirm')} onClick={() => navigate('/settings/widgets')} />
            )}
            {isAppAdmin && (
              <MenuRow
                icon={Shield}
                title={t('Moderation')}
                desc={t('Meldungen, Admin-Chat, Rechte')}
                onClick={() => navigate('/settings/moderation')}
              />
            )}
            {/* Verbinden läuft über einen OAuth-Redirect, der in der iOS-App
                nicht zurückfindet – dort nur eine bestehende Verbindung
                anzeigen/trennen. */}
            {(!isNativeApp || yv.connected) && (
              <SettingToggle
                icon={BookMarked}
                title="YouVersion"
                desc={yv.connected ? (yv.email || t('Verbunden')) : t('Nicht verbunden')}
                checked={!!yv.connected}
                onChange={() => yv.connected ? yv.disconnect() : yv.connect()}
              />
            )}
          </div>

          {/* Account */}
          <h3 className="set-title">{t('Account')}</h3>
          <div className="set-group">
            <MenuRow
              icon={Mail}
              title={t('E-Mail-Adresse')}
              desc={user?.email || '–'}
              onClick={() => setShowChangeEmail(true)}
            />
            <MenuRow
              icon={KeyRound}
              title={t('Passwort ändern')}
              desc={t('Code per E-Mail erhalten')}
              onClick={() => setShowChangePassword(true)}
            />
            <MenuRow
              icon={Ban}
              title={t('Blockierte Nutzer')}
              desc={t('Blockierungen ansehen und aufheben')}
              onClick={() => setShowBlocked(true)}
            />
          </div>

          <h3 className="set-title">{t('Hilfe & Rechtliches')}</h3>
          <div className="set-group">
            <MenuRow
              icon={HelpCircle}
              title={t('Kontakt & Hilfe')}
              desc={t('Nachricht direkt in der App senden')}
              onClick={() => setShowContact(true)}
            />
            <MenuRow icon={Compass} title={t('Tour durch die App')} desc={t('Alle Bereiche noch einmal kennenlernen')} onClick={() => openEngage('tour')} />
            <MenuRow icon={FileText} title={t('Nutzungsbedingungen')} onClick={() => navigate(TERMS_PATH)} />
            <MenuRow icon={Lock} title={t('Datenschutzerklärung')} onClick={() => navigate(PRIVACY_PATH)} />
            <MenuRow icon={FileText} title={t('Impressum')} onClick={() => navigate(IMPRINT_PATH)} />
          </div>

          <div className="set-group" style={{ marginTop: 26 }}>
            <button onClick={() => logout().catch(() => supabase.auth.signOut({ scope: 'local' }))} className="set-row" style={{ justifyContent: 'center', fontSize: 15, fontWeight: 600 }}>
              {t('Ausloggen')}
            </button>
            <button onClick={() => setShowDelete(true)} className="set-row" style={{ justifyContent: 'center', fontSize: 15, fontWeight: 500, color: 'var(--color-error)' }}>
              {t('Account löschen')}
            </button>
          </div>
          </div>
        </>
      )}

      {/* ─── PROFIL BEARBEITEN ─── */}
      {section === 'profile' && (
        <div style={{ padding: '20px 16px' }}>

          {/* ── Profilbild ── */}
          <AnchorSection id="avatar" activeAnchor={activeAnchor}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: 4, marginBottom: 20 }}>
              <div style={{ position: 'relative' }}>
                <Avatar profile={profile} size={64} uploading={avatarUploading} />
                <button
                  onClick={() => fileInputRef.current?.click()}
                  disabled={avatarUploading}
                  aria-label={t('Profilbild ändern')}
                  style={{
                    position: 'absolute', right: -2, bottom: -2, width: 24, height: 24, borderRadius: '50%',
                    backgroundColor: 'var(--color-accent)', color: 'var(--color-on-accent)', border: '2px solid var(--color-bg)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer',
                  }}
                >
                  <Camera size={11} />
                </button>
                <input ref={fileInputRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={handleAvatarChange} />
              </div>
              <div>
                <p style={{ margin: 0, fontSize: 14, fontWeight: 600, color: 'var(--color-text)' }}>{t('Profilbild')}</p>
                <p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--color-text-secondary)' }}>
                  {avatarUploading ? t('Wird hochgeladen…') : t('Tippe auf das Kamera-Symbol zum Ändern')}
                </p>
              </div>
            </div>
          </AnchorSection>

          {/* ── Basis ── */}
          <FieldRow label={t('Name')}>
            <input type="text" value={form.full_name} onChange={e => setField('full_name', e.target.value)} placeholder={t('Dein Name')} style={inputStyle} />
          </FieldRow>

          <FieldRow label={t('Username')}>
            <input
              type="text"
              value={form.username}
              onChange={e => setField('username', e.target.value.toLowerCase())}
              placeholder={t('dein_username')}
              style={{ ...inputStyle, borderColor: usernameError ? 'var(--color-error)' : 'var(--color-border)' }}
            />
            {usernameError && <p style={{ fontSize: 12, color: 'var(--color-error)', marginTop: 4 }}>{usernameError}</p>}
          </FieldRow>

          {/* ── Optionale Infos ── */}
          <h3 style={{ fontSize: 13, fontWeight: 700, color: 'var(--color-text-secondary)', textTransform: 'uppercase', letterSpacing: '0.04em', margin: '8px 0 16px' }}>
            {t('Optionale Infos')}
          </h3>

          <FieldRow label={t('Geburtstag')}>
            <input
              type="date"
              value={form.birthday}
              onChange={e => setField('birthday', e.target.value)}
              style={inputStyle}
            />
          </FieldRow>

          <FieldRow label={t('Ich bin Christ/in')}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 12px', borderRadius: 10, border: '1px solid var(--color-border)', backgroundColor: 'var(--color-bg)' }}>
              <span style={{ fontSize: 14, color: 'var(--color-text)' }}>{t('Ich bin Christ/in')}</span>
              <Toggle checked={form.is_christian === true} onChange={() => setField('is_christian', form.is_christian === true ? null : true)} />
            </div>
          </FieldRow>

          <FieldRow label={t('Ich bin…')}>
            <div style={{ display: 'flex', gap: 10 }}>
              {[{ key: 'brother', label: t('🧑 Bruder') }, { key: 'sister', label: t('👧 Schwester') }].map(opt => {
                const active = form.gender === opt.key
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setField('gender', active ? null : opt.key)}
                    style={{
                      flex: 1, padding: '12px 0', borderRadius: 12, cursor: 'pointer',
                      border: `2px solid ${active ? 'var(--color-accent)' : 'var(--color-border)'}`,
                      backgroundColor: active ? 'var(--color-accent-light)' : 'var(--color-bg)',
                      fontSize: 14, fontWeight: active ? 700 : 500,
                      color: active ? 'var(--color-accent-dark)' : 'var(--color-text)',
                    }}
                  >
                    {opt.label}
                  </button>
                )
              })}
            </div>
          </FieldRow>

          {/* ── Öffentliches Profil ── */}
          <h3 style={{ fontSize: 13, fontWeight: 700, color: 'var(--color-text-secondary)', textTransform: 'uppercase', letterSpacing: '0.04em', margin: '8px 0 16px' }}>
            {t('Öffentliches Profil')}
          </h3>

          <AnchorSection id="location" activeAnchor={activeAnchor}>
            <FieldRow label={t('Wohnort')}>
              <Suspense fallback={<div style={{ height: 44, borderRadius: 10, backgroundColor: 'var(--color-bg-secondary)' }} />}>
                <AddressAutocomplete
                  value={locValue}
                  onChange={handleSelectLocation}
                  placeholder={t('Adresse oder Ort suchen…')}
                />
              </Suspense>
              <p style={{ fontSize: 11, color: 'var(--color-text-tertiary)', margin: '6px 2px 0', lineHeight: 1.5 }}>
                {savingLoc ? t('Wird gespeichert…') : t('Wird per Google-Suche automatisch erkannt und gespeichert.')}
              </p>
              <ToggleRow label={t('Öffentlich anzeigen')} checked={form.show_city} onChange={() => setField('show_city', !form.show_city)} />
            </FieldRow>

            <div className="set-group" style={{ marginBottom: 18 }}>
              <SettingToggle
                icon={Globe}
                title={t('Auf der Weltkarte sichtbar')}
                desc={t('Zeigt deinen Standort für andere auf der Weltkarte.')}
                checked={showOnMap}
                onChange={handleToggleMap}
              />
            </div>
          </AnchorSection>

          <FieldRow label={t('Gemeinde')}>
            <ChurchPicker
              value={form.church_name}
              community={churchCommunity}
              onChange={(name, community) => { setField('church_name', name); setPickedChurchCommunity(community) }}
              inputStyle={inputStyle}
            />
            <ToggleRow label={t('Öffentlich anzeigen')} checked={form.show_church} onChange={() => setField('show_church', !form.show_church)} />
          </FieldRow>

          <AnchorSection id="bio" activeAnchor={activeAnchor}>
            <FieldRow label={t('Über mich')}>
              <textarea
                value={form.bio_text}
                onChange={e => setField('bio_text', e.target.value.slice(0, 150))}
                placeholder={t('Erzähl etwas über dich…')}
                rows={3}
                style={{ ...inputStyle, resize: 'vertical', minHeight: 70 }}
              />
              <p style={{ fontSize: 11, color: 'var(--color-text-tertiary)', marginTop: 4, textAlign: 'right' }}>
                {form.bio_text.length}/150
              </p>
              <ToggleRow label={t('Öffentlich anzeigen')} checked={form.show_bio} onChange={() => setField('show_bio', !form.show_bio)} />
            </FieldRow>
          </AnchorSection>

          <button onClick={handleSave} disabled={saving} style={{ width: '100%', padding: '14px 0', borderRadius: 999, border: 'none', marginTop: 8, backgroundColor: 'var(--color-accent)', color: 'var(--color-on-accent)', fontSize: 15, fontWeight: 600, cursor: saving ? 'wait' : 'pointer' }}>
            {saving ? t('Wird gespeichert…') : t('Änderungen speichern')}
          </button>
        </div>
      )}

      {/* ─── ANSICHT & DATENSCHUTZ ─── */}
      {section === 'privacy' && (
        <div style={{ padding: '20px 16px' }}>
          <p style={{ fontSize: 12, color: 'var(--color-text-tertiary)', margin: '0 0 16px', lineHeight: 1.5 }}>
            {t('Weltkarte & Standort findest du jetzt unter „Profil bearbeiten".')}
          </p>
          <h3 style={{ fontSize: 13, fontWeight: 700, color: 'var(--color-text-secondary)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 12 }}>
            {t('Nachrichten')}
          </h3>
          <div className="set-group" style={{ marginBottom: 22 }}>
            <SettingToggle
              icon={MessageCircle}
              title={t('Nur Geschwister dürfen mir schreiben')}
              desc={t('Aus: Jeder kann dir eine Direktnachricht senden. An: Nur verbundene Geschwister.')}
              checked={dmSiblingsOnly}
              onChange={handleToggleDm}
            />
          </div>
          <h3 style={{ fontSize: 13, fontWeight: 700, color: 'var(--color-text-secondary)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 12 }}>
            {t('Darstellung')}
          </h3>
          <div className="set-group">
            <SettingToggle
              icon={Moon}
              title={t('Dark Mode')}
              checked={theme === 'dark'}
              onChange={toggleTheme}
            />
          </div>
        </div>
      )}

      {showDelete && (
        <DeleteModal loading={deleting} onCancel={() => setShowDelete(false)} onConfirm={handleDelete} />
      )}

      {showContact && <Suspense fallback={null}><FeedbackSheet contact contactEmail={LEGAL.contactEmail} onClose={() => setShowContact(false)} /></Suspense>}
      {showBlocked && <Suspense fallback={null}><BlockedUsersSheet onClose={() => setShowBlocked(false)} /></Suspense>}

      {showChangeEmail && (
        <ChangeEmailModal currentEmail={user?.email} onClose={() => setShowChangeEmail(false)} />
      )}

      {showChangePassword && (
        <ChangePasswordModal email={user?.email} onClose={() => setShowChangePassword(false)} />
      )}
    </div>
  )
}
