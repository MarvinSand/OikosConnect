import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { X, Calendar, MapPin, Shield } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useT, getLang, getLocale } from '../../i18n'
import LinkifiedText from '../common/LinkifiedText'
import SheetHandle from '../common/SheetHandle'

const C = {
  accent: 'var(--color-accent)', accentDark: 'var(--color-accent-dark)', accentLight: 'var(--color-accent-light)',
  text: 'var(--color-text)', textTer: 'var(--color-text-tertiary)', border: 'var(--color-border)',
  bg: 'var(--color-bg)', bgSec: 'var(--color-bg-secondary)',
}

function Av({ profile, size }) {
  const name = profile?.full_name || profile?.username || '?'
  if (profile?.avatar_url) return <img src={profile.avatar_url} alt={name} style={{ width: size, height: size, borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }} />
  const initials = name.trim().split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase()
  return (
    <div style={{ width: size, height: size, borderRadius: '50%', flexShrink: 0, background: C.accent, color: 'var(--color-on-accent)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: Math.floor(size * 0.35), fontWeight: 700 }}>
      {initials}
    </div>
  )
}

// Gruppen-Info zum Event-Chat (wie bei einer WhatsApp-Gruppe): Bild, Infos, Mitglieder.
export default function ActivityChatInfoSheet({ activityId, onClose }) {
  const { t } = useT()
  const navigate = useNavigate()
  const [act, setAct] = useState(null)

  useEffect(() => {
    let alive = true
    supabase
      .from('world_map_activities')
      .select('id, title, description, activity_emoji, avatar_url, starts_at, ends_at, location_name, author_id, participants:activity_participants(user_id, is_admin, profile:profiles!user_id(id, full_name, username, avatar_url))')
      .eq('id', activityId)
      .maybeSingle()
      .then(({ data }) => { if (alive) setAct(data || false) })
    return () => { alive = false }
  }, [activityId])

  const locale = getLocale()
  const when = act?.starts_at
    ? new Date(act.starts_at).toLocaleString(locale, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
    : null
  const members = [...(act?.participants || [])].sort((a, b) => (b.user_id === act?.author_id) - (a.user_id === act?.author_id) || (b.is_admin - a.is_admin))

  return createPortal(
    <div style={{ position: 'fixed', inset: 0, zIndex: 10001 }}>
      <div onClick={onClose} style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.4)' }} />
      <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, maxWidth: 560, margin: '0 auto', background: C.bg, borderRadius: '20px 20px 0 0', padding: '16px 20px 40px', maxHeight: '85%', overflowY: 'auto' }}>
        <SheetHandle onClose={onClose} margin="-4px auto 0" />
        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button onClick={onClose} aria-label={t('Schließen')} style={{ border: 'none', background: 'none', cursor: 'pointer', color: C.textTer, padding: 4, display: 'flex' }}><X size={20} /></button>
        </div>
        {act === null && <p style={{ textAlign: 'center', color: C.textTer, padding: 30 }}>…</p>}
        {act === false && <p style={{ textAlign: 'center', color: C.textTer, padding: 30 }}>{t('Nicht gefunden')}</p>}
        {act && (
          <>
            <div style={{ textAlign: 'center', marginBottom: 16 }}>
              <div style={{ width: 88, height: 88, borderRadius: '50%', margin: '0 auto 10px', overflow: 'hidden', background: C.bgSec, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 44 }}>
                {act.avatar_url ? <img src={act.avatar_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : (act.activity_emoji || '📍')}
              </div>
              <h3 style={{ fontSize: 19, fontWeight: 700, color: C.text, margin: 0 }}>{act.title}</h3>
              <p style={{ fontSize: 12, color: C.textTer, margin: '4px 0 0' }}>{t('Event-Chat · {n} Mitglieder', { n: members.length })}</p>
            </div>
            {act.description && (
              <p style={{ fontSize: 13.5, color: C.text, lineHeight: 1.6, margin: '0 0 12px' }}><LinkifiedText text={act.description} linkColor={C.accentDark} /></p>
            )}
            {when && (
              <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 8 }}>
                <Calendar size={15} color={C.accentDark} /><span style={{ fontSize: 13, color: C.text, fontWeight: 600 }}>{when}</span>
              </div>
            )}
            {act.location_name && (
              <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 8 }}>
                <MapPin size={15} color={C.accentDark} /><span style={{ fontSize: 13, color: C.text }}>{act.location_name}</span>
              </div>
            )}
            <div style={{ borderTop: `1px solid ${C.border}`, marginTop: 14, paddingTop: 8 }}>
              {members.map(p => {
                const pr = p.profile || {}
                const isAuthor = p.user_id === act.author_id
                return (
                  <button key={p.user_id} onClick={() => { onClose(); navigate(`/user/${p.user_id}`) }}
                    style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 12, padding: '10px 0', border: 'none', background: 'none', cursor: 'pointer', textAlign: 'left' }}>
                    <Av profile={pr} size={40} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <p style={{ fontSize: 14, fontWeight: 600, color: C.text, margin: 0 }}>{pr.full_name || pr.username || t('Unbekannt')}</p>
                      {pr.username && <p style={{ fontSize: 12, color: C.textTer, margin: '2px 0 0' }}>@{pr.username}</p>}
                    </div>
                    {(isAuthor || p.is_admin) && (
                      <span style={{ fontSize: 11, fontWeight: 700, color: C.accentDark, background: C.accentLight, borderRadius: 8, padding: '3px 8px', display: 'flex', alignItems: 'center', gap: 4 }}>
                        <Shield size={11} />{isAuthor ? t('Ersteller') : t('Admin')}
                      </span>
                    )}
                  </button>
                )
              })}
            </div>
          </>
        )}
      </div>
    </div>,
    document.body
  )
}
