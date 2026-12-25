import { useEffect, useState } from 'react'
import { Navigate, useNavigate, useParams } from 'react-router-dom'
import { CalendarDays, MapPin, Users, Repeat } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../hooks/useAuth'
import { rememberReturnTo } from '../lib/returnTo'
import { APP_STORE_URL, PLAY_STORE_URL } from '../lib/stores'
import { isNativeApp } from '../lib/platform'
import { nextOccurrenceRange, formatRecurrenceLabel, isRecurring } from '../lib/recurrence'
import EventImageGallery from '../components/worldmap/EventImageGallery'
import LinkifiedText from '../components/common/LinkifiedText'
import { useT, getLang, getLocale } from '../i18n'

// Ziel der Teilen-Links /event/:id und /gemeinde/:id.
// Eingeloggt: direkt auf die Weltkarte (öffnet dort das Sheet). Ohne Login: öffentliche
// Vorschau (nur ohnehin öffentliche Infos, per RPC) mit Registrieren/Anmelden + Store-Links.
export default function SharePreview({ kind }) {
  const { id } = useParams()
  const { user } = useAuth()
  const { t } = useT()
  const navigate = useNavigate()
  const [data, setData] = useState(undefined)
  const isEvent = kind === 'event'
  const target = isEvent ? `/worldmap?activity=${id}` : `/worldmap?gemeinde=${id}`

  useEffect(() => {
    if (user) return
    supabase.rpc(isEvent ? 'get_public_event_preview' : 'get_public_gemeinde_preview', { p_id: id })
      .then(({ data: d }) => setData(d || null), () => setData(null))
  }, [id, isEvent, user])

  if (user) return <Navigate to={target} replace />

  const locale = getLocale()
  const fmt = (a, b) => {
    if (!a) return null
    const s = new Date(a)
    const date = s.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
    const time = d => d.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })
    return `${date}, ${time(s)}${b ? ` – ${time(new Date(b))}` : ''}`
  }
  let when = null
  if (isEvent && data) {
    const r = isRecurring(data) ? nextOccurrenceRange(data) : { start: data.starts_at ? new Date(data.starts_at) : null, end: data.ends_at ? new Date(data.ends_at) : null }
    when = r?.start ? fmt(r.start, r.end) : null
  }

  function signup() { rememberReturnTo(target); navigate('/auth?mode=register') }
  function login() { rememberReturnTo(target); navigate('/auth') }

  const card = { background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 20, padding: 18, marginTop: 16 }
  const meta = { display: 'flex', gap: 10, alignItems: 'flex-start', fontSize: 14, color: 'var(--color-text)', marginTop: 10 }
  const primary = { width: '100%', padding: '14px 0', borderRadius: 14, border: 'none', background: 'var(--color-accent)', color: 'var(--color-on-accent)', fontWeight: 700, fontSize: 15, cursor: 'pointer' }
  const ghost = { ...primary, background: 'var(--color-bg)', color: 'var(--color-text)', border: '1.5px solid var(--color-border)' }
  const storeBtn = { flex: 1, textAlign: 'center', padding: '10px 0', borderRadius: 12, border: '1.5px solid var(--color-border)', color: 'var(--color-text)', fontSize: 13, fontWeight: 600, textDecoration: 'none', background: 'var(--color-bg)' }

  return (
    <div className="bg-bg h-full overflow-y-auto">
      <div style={{ maxWidth: 520, margin: '0 auto', padding: '28px 18px 40px' }}>
        <p style={{ fontFamily: 'var(--font-ui)', fontWeight: 700, fontSize: 18, color: 'var(--color-text)', margin: 0 }}>Oikos Connect</p>
        <p style={{ fontSize: 13, color: 'var(--color-text-secondary)', margin: '2px 0 0' }}>
          {isEvent ? t('Du wurdest zu einem Event eingeladen') : t('Du wurdest zu einer Gemeinde eingeladen')}
        </p>

        {data === undefined && <p style={{ color: 'var(--color-text-tertiary)', marginTop: 24 }}>{t('Lade…')}</p>}

        {data === null && (
          <div style={card}>
            <p style={{ margin: 0, color: 'var(--color-text-secondary)', fontSize: 14 }}>
              {isEvent ? t('Dieses Event ist nicht öffentlich oder nicht mehr verfügbar.') : t('Diese Gemeinde ist nicht öffentlich oder nicht verfügbar.')}
            </p>
          </div>
        )}

        {data && (
          <div style={card}>
            <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
              <div style={{ width: 60, height: 60, borderRadius: isEvent ? '50%' : 16, flexShrink: 0, overflow: 'hidden', background: 'var(--color-accent-light)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 28 }}>
                {data.avatar_url ? <img src={data.avatar_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : (isEvent ? (data.emoji || '📍') : '🏠')}
              </div>
              <h1 style={{ fontFamily: 'var(--font-ui)', fontSize: 22, fontWeight: 700, margin: 0, color: 'var(--color-text)' }}>{isEvent ? data.title : data.name}</h1>
            </div>
            {data.description && (
              <p style={{ fontSize: 14, lineHeight: 1.6, color: 'var(--color-text)', margin: '14px 0 0', whiteSpace: 'pre-wrap' }}>
                <LinkifiedText text={data.description} linkColor="var(--color-accent-dark)" />
              </p>
            )}
            {isEvent && Array.isArray(data.image_urls) && data.image_urls.length > 0 && (
              <div style={{ marginTop: 14 }}>
                <EventImageGallery urls={data.image_urls} C={{ bgSec: 'var(--color-bg-secondary)', accent: 'var(--color-accent)' }} />
              </div>
            )}
            {isEvent && when && <div style={meta}><CalendarDays size={16} style={{ flexShrink: 0, marginTop: 2 }} /><span>{when}</span></div>}
            {isEvent && isRecurring(data) && formatRecurrenceLabel(data) && <div style={{ ...meta, color: 'var(--color-text-secondary)' }}><Repeat size={16} style={{ flexShrink: 0, marginTop: 2 }} /><span>{formatRecurrenceLabel(data)}</span></div>}
            {isEvent && data.location_name && <div style={meta}><MapPin size={16} style={{ flexShrink: 0, marginTop: 2 }} /><span>{data.location_name}</span></div>}
            {!isEvent && data.address && <div style={meta}><MapPin size={16} style={{ flexShrink: 0, marginTop: 2 }} /><span>{data.address}</span></div>}
            {!isEvent && data.meeting_info && <div style={meta}><CalendarDays size={16} style={{ flexShrink: 0, marginTop: 2 }} /><span>{data.meeting_info}</span></div>}
            <div style={{ ...meta, color: 'var(--color-text-secondary)' }}>
              <Users size={16} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>{isEvent ? t('{n} Teilnehmer', { n: data.participant_count }) : t('{n} Mitglieder', { n: data.member_count })}</span>
            </div>
          </div>
        )}

        {data !== undefined && (
          <div style={{ marginTop: 20, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <button style={primary} onClick={signup}>
              {isEvent ? t('Kostenlos registrieren & mitmachen') : t('Kostenlos registrieren & Gemeinde ansehen')}
            </button>
            <button style={ghost} onClick={login}>{t('Ich habe schon ein Konto')}</button>
            <p style={{ fontSize: 12, color: 'var(--color-text-tertiary)', textAlign: 'center', margin: '2px 0 0' }}>
              {isEvent ? t('Nach der Anmeldung kommst du direkt zum Event zurück – inklusive Chat.') : t('Nach der Anmeldung kommst du direkt zur Gemeinde zurück.')}
            </p>
            {!isNativeApp && (
              <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
                {APP_STORE_URL && <a href={APP_STORE_URL} style={storeBtn}>App Store</a>}
                {PLAY_STORE_URL && <a href={PLAY_STORE_URL} style={storeBtn}>Google Play</a>}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
