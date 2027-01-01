import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { UserPlus, Check, ChevronDown } from 'lucide-react'
import { useAuth } from '../../hooks/useAuth'
import { useFriendships } from '../../hooks/useFriendships'
import { supabase } from '../../lib/supabase'
import { readCache, writeCache } from '../../lib/swrCache'
import { profilePreviewState } from '../../lib/profilePreview'
import { useT } from '../../i18n'
import { useRefreshTick } from '../../lib/pullRefresh'

const LIMIT = 12

function Face({ p, size, ring }) {
  const name = p.full_name || p.username || '?'
  const base = { width: size, height: size, borderRadius: '50%', flexShrink: 0, boxSizing: 'border-box', border: ring ? '2px solid var(--color-bg-secondary)' : 'none' }
  if (p.avatar_url) return <img src={p.avatar_url} alt="" width={size} height={size} loading="lazy" decoding="async" style={{ ...base, objectFit: 'cover', display: 'block' }} />
  return (
    <div style={{ ...base, display: 'flex', alignItems: 'center', justifyContent: 'center', backgroundColor: p.is_christian === false ? 'var(--color-warm-1)' : 'var(--color-accent)', color: p.is_christian === false ? 'var(--color-bg)' : 'var(--color-on-accent)', fontFamily: 'var(--font-ui)', fontWeight: 700, fontSize: size * 0.36 }}>{initialsOf(name)}</div>
  )
}

function initialsOf(name) {
  const letters = (name || '?').trim().split(/\s+/)
    .map(w => Array.from(w).find(ch => /[\p{L}\p{N}]/u.test(ch)) || '').join('')
  return Array.from(letters).slice(0, 2).join('').toUpperCase() || '?'
}

// Personenvorschläge unter der Bio (Profil-Tab): zuerst die mit den meisten
// gemeinsamen Geschwistern (RPC get_sibling_directory – ohne bereits Verbundene,
// eigene Person und geblockte Paare). Horizontal wischbar, Tipp öffnet das Profil.
export default function SuggestedPeople() {
  const { t } = useT()
  const navigate = useNavigate()
  const { user } = useAuth()
  const { getFriendshipStatus, sendRequest } = useFriendships()
  const [cached] = useState(() => readCache(user?.id, 'profileSuggestions'))
  const [rows, setRows] = useState(cached ?? [])
  const [sentIds, setSentIds] = useState(new Set())
  const [sendingId, setSendingId] = useState(null)
  // Startet zugeklappt und klappt kurz nach dem Öffnen von selbst auf –
  // so sieht man, dass sich der Bereich auch wieder zuklappen lässt.
  const [open, setOpen] = useState(false)
  const hasList = rows.length > 0
  useEffect(() => {
    if (!hasList) return
    const id = setTimeout(() => setOpen(true), 700)
    return () => clearTimeout(id)
  }, [hasList])

  const tick = useRefreshTick()
  useEffect(() => {
    if (!user) return
    let alive = true
    supabase.rpc('get_sibling_directory', { p_sort: 'mutual', p_query: null, p_limit: LIMIT, p_offset: 0 })
      .then(({ data, error }) => {
        if (!alive || error) return
        setRows(data || [])
        writeCache(user.id, 'profileSuggestions', data || [])
      })
    return () => { alive = false }
  }, [user?.id, tick])

  async function add(id) {
    setSendingId(id)
    try { await sendRequest(id); setSentIds(prev => new Set(prev).add(id)) } catch { /* erneut versuchbar */ }
    finally { setSendingId(null) }
  }

  const list = rows.filter(p => p.id !== user?.id && getFriendshipStatus(p.id) !== 'friends')
  if (list.length === 0) return null

  return (
    <div style={{ marginTop: 12 }}>
      <button
        onClick={() => setOpen(v => !v)}
        aria-expanded={open}
        style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '4px 0', border: 'none', background: 'none', cursor: 'pointer' }}
      >
        <span style={{ fontFamily: 'var(--font-ui)', fontSize: 13.5, fontWeight: 700, color: 'var(--color-text)' }}>{t('Vorgeschlagen für dich')}</span>
        <ChevronDown size={18} color="var(--color-text-muted)" style={{ transition: 'transform 0.3s', transform: open ? 'rotate(180deg)' : 'none' }} />
      </button>
      <div style={{ display: 'grid', gridTemplateRows: open ? '1fr' : '0fr', transition: 'grid-template-rows 0.35s ease', opacity: open ? 1 : 0.4 }}>
        <div style={{ overflow: 'hidden', minHeight: 0 }}>
          <div className="hide-scrollbar" style={{ display: 'flex', gap: 8, overflowX: 'auto', padding: '6px 2px 4px', scrollSnapType: 'x proximity' }} data-no-swipe-back>
            {list.map(p => {
              const name = p.full_name || p.username || '?'
              const mutual = (p.mutual_people || []).slice(0, 3)
              const n = p.mutual_count || 0
              const status = sentIds.has(p.id) ? 'sent' : getFriendshipStatus(p.id)
              const go = () => navigate(`/user/${p.id}`, { state: profilePreviewState(p) })
              return (
                <div key={p.id} style={{ width: 120, flexShrink: 0, scrollSnapAlign: 'start', padding: '10px 8px 8px', borderRadius: 16, backgroundColor: 'var(--color-bg-secondary)', border: '1px solid var(--color-border)', display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center' }}>
                  <button onClick={go} style={{ border: 'none', background: 'none', padding: 0, cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', width: '100%' }}>
                    <span style={{ padding: 2, borderRadius: '50%', border: '2px solid var(--color-accent)', display: 'flex' }}>
                      <Face p={p} size={44} />
                    </span>
                    <span style={{ marginTop: 6, maxWidth: '100%', fontFamily: 'var(--font-ui)', fontSize: 12.5, fontWeight: 700, color: 'var(--color-text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{name}</span>
                  </button>
                  <div style={{ marginTop: 4, height: 22, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 5 }}>
                    {n > 0 && (
                      <>
                        <span style={{ display: 'flex' }}>
                          {mutual.map((m, i) => (
                            <span key={m.id} style={{ marginLeft: i === 0 ? 0 : -7, display: 'flex' }}><Face p={m} size={18} ring /></span>
                          ))}
                        </span>
                        <span style={{ fontFamily: 'var(--font-ui)', fontSize: 10.5, fontWeight: 600, color: 'var(--color-accent-dark)', whiteSpace: 'nowrap' }}>
                          {n === 1 ? t('1 gemeinsam') : t('{n} gemeinsam', { n })}
                        </span>
                      </>
                    )}
                  </div>
                  {status === 'sent' ? (
                    <span style={{ ...btn, backgroundColor: 'transparent', border: '1px solid var(--color-border)', color: 'var(--color-text-muted)', cursor: 'default' }}><Check size={12} />{t('Angefragt')}</span>
                  ) : status === 'received' ? (
                    <button onClick={go} style={btn}>{t('Ansehen')}</button>
                  ) : (
                    <button onClick={() => add(p.id)} disabled={sendingId === p.id} style={{ ...btn, opacity: sendingId === p.id ? 0.6 : 1 }}>
                      <UserPlus size={12} />{' '}{t('Verbinden')}
                    </button>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </div>
  )
}

const btn = {
  marginTop: 6, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 5, width: '100%', boxSizing: 'border-box',
  padding: '6px 6px', borderRadius: 999, border: 'none', backgroundColor: 'var(--color-accent)', color: 'var(--color-on-accent)',
  fontFamily: 'var(--font-ui)', fontSize: 11.5, fontWeight: 700, cursor: 'pointer',
}
