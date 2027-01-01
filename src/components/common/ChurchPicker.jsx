import { useState, useEffect, useMemo, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { Check, Link2, X } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import MemberAvatarStack from '../community/MemberAvatarStack'
import { useCommunities } from '../../hooks/useCommunities'
import { communityCover, getInitials } from '../../lib/communityTheme'
import { useT } from '../../i18n'
import SheetHandle from './SheetHandle'

const heading = { padding: '10px 12px 6px', fontSize: 12, fontWeight: 700, color: 'var(--color-text-secondary)', borderBottom: '1px solid var(--color-border)' }

// Gemeinde-Eingabe mit Dropdown: zuerst die eigenen Communities, dann die bereits
// eingetragenen Gemeinden (phase91: get_churches). Freitext bleibt möglich – eine neue
// Gemeinde erscheint nach dem Speichern automatisch für alle in der Liste.
// Eine gewählte Community (`community`: { id, name } | null) ist im Profil antippbar
// (phase162); wer danach selbst tippt, löst die Verknüpfung.
// onChange(name, community | null)
export default function ChurchPicker({ value, community, onChange, inputStyle }) {
  const { t } = useT()
  const navigate = useNavigate()
  const rootRef = useRef(null)
  const [churches, setChurches] = useState([])
  const { myCommunities } = useCommunities()
  const [open, setOpen] = useState(false)
  // Beim Öffnen alles zeigen, erst beim Tippen filtern: Sonst verdeckt der schon eingetragene Name die Auswahl.
  const [typed, setTyped] = useState(false)
  const [membersOf, setMembersOf] = useState(null) // { name, list }

  useEffect(() => {
    let alive = true
    supabase.rpc('get_churches').then(({ data, error }) => {
      if (alive && !error) setChurches(data || [])
    })
    return () => { alive = false }
  }, [])

  useEffect(() => {
    if (!open) return
    const onDown = e => { if (rootRef.current && !rootRef.current.contains(e.target)) setOpen(false) }
    document.addEventListener('pointerdown', onDown)
    return () => document.removeEventListener('pointerdown', onDown)
  }, [open])

  // Automatische Regions-Gruppen (Land/Bundesland) sind keine Gemeinde; echte Gemeinden zuerst.
  const own = useMemo(() => myCommunities
    .filter(c => c.id && c.name && !c.region_key)
    .sort((a, b) => ((b.community_type === 'gemeinde') - (a.community_type === 'gemeinde')) || a.name.localeCompare(b.name)),
  [myCommunities])
  const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase()
  const q = (value || '').trim().toLowerCase()
  const matches = c => !typed || !q || c.name.toLowerCase().includes(q)
  const ownShown = own.filter(matches)
  const others = churches.filter(c => matches(c) && !own.some(o => same(o.name, c.name)))
  const isNew = typed && q && ![...own, ...churches].some(c => same(c.name, q))
  const linkedPrivate = own.find(c => c.id === community?.id)?.is_public === false

  function pick(name, picked) {
    onChange(name, picked)
    setOpen(false)
  }

  async function showMembers(c) {
    setMembersOf({ name: c.name, list: null })
    const { data } = await supabase.rpc('get_church_members', { p_name: c.name })
    setMembersOf({ name: c.name, list: data || [] })
  }

  return (
    <div ref={rootRef}>
      <div style={{ position: 'relative' }}>
        <input
          type="text"
          value={value}
          onChange={e => { onChange(e.target.value, null); setTyped(true); setOpen(true) }}
          onFocus={() => { setTyped(false); setOpen(true) }}
          onClick={() => setOpen(true)}
          placeholder={t('Gemeinde wählen oder neu eingeben')}
          style={inputStyle}
        />
        {open && (ownShown.length > 0 || others.length > 0 || isNew) && (
          <div
            style={{
              position: 'absolute', left: 0, right: 0, top: '100%', marginTop: 4, zIndex: 40,
              maxHeight: 320, overflowY: 'auto', borderRadius: 12,
              backgroundColor: 'var(--color-white)', border: '1px solid var(--color-border)',
              boxShadow: '0 8px 24px rgba(0,0,0,0.12)',
            }}
          >
            {isNew && (
              <div style={{ padding: '10px 12px', fontSize: 13, color: 'var(--color-text-secondary)', borderBottom: '1px solid var(--color-border)' }}>
                {t('„{name}“ als neue Gemeinde hinzufügen', { name: value.trim() })}
              </div>
            )}
            {ownShown.length > 0 && <div style={heading}>{t('Deine Communities')}</div>}
            {ownShown.map(c => (
              <button
                key={c.id}
                type="button"
                onClick={() => pick(c.name, { id: c.id, name: c.name })}
                style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', padding: '9px 12px', border: 'none', borderBottom: '1px solid var(--color-border)', background: 'none', font: 'inherit', textAlign: 'left', cursor: 'pointer' }}
              >
                <span style={{ width: 34, height: 34, borderRadius: 10, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', backgroundImage: c.avatar_url ? `url(${c.avatar_url})` : communityCover(c.id).gradient, backgroundSize: 'cover', backgroundPosition: 'center', color: '#fff', fontSize: 13, fontWeight: 800 }}>
                  {!c.avatar_url && getInitials(c.name)}
                </span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'block', fontSize: 14, fontWeight: 600, lineHeight: 1.3, color: 'var(--color-accent-dark)' }}>{c.name}</span>
                  <span style={{ display: 'block', fontSize: 12, color: 'var(--color-text-secondary)' }}>
                    {[c.community_type === 'gemeinde' ? t('Gemeinde') : t('Community'), !c.is_public && t('Privat')].filter(Boolean).join(' · ')}
                  </span>
                </span>
                {community?.id === c.id && <Check size={18} color="var(--color-accent-dark)" style={{ flexShrink: 0 }} />}
              </button>
            ))}
            {ownShown.length > 0 && others.length > 0 && <div style={heading}>{t('Weitere Gemeinden')}</div>}
            {others.map(c => (
              <div
                key={c.name}
                onClick={() => pick(c.name, null)}
                style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', cursor: 'pointer', borderBottom: '1px solid var(--color-border)' }}
              >
                <span style={{ flex: 1, minWidth: 0, fontSize: 14, color: 'var(--color-text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {c.name}
                </span>
                <button
                  type="button"
                  onClick={e => { e.stopPropagation(); showMembers(c) }}
                  aria-label={t('Mitglieder von {name} anzeigen', { name: c.name })}
                  style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'none', border: 'none', padding: 0, cursor: 'pointer', flexShrink: 0 }}
                >
                  <MemberAvatarStack members={c.members || []} count={c.member_count} size={20} max={3} />
                  <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--color-text-secondary)' }}>{c.member_count}</span>
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {community && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '8px 2px 0' }}>
          <Link2 size={15} color="var(--color-accent-dark)" style={{ flexShrink: 0 }} />
          <span style={{ flex: 1, minWidth: 0, fontSize: 12, lineHeight: 1.4, color: 'var(--color-text-secondary)' }}>
            {linkedPrivate
              ? t('Antippbar im Profil. Die Community ist privat, nur Mitglieder können sie öffnen.')
              : t('Antippbar im Profil, führt direkt zur Community.')}
          </span>
          <button type="button" onClick={() => onChange(value, null)} style={{ flexShrink: 0, padding: '6px 0 6px 6px', border: 'none', background: 'none', font: 'inherit', fontSize: 12, fontWeight: 600, color: 'var(--color-accent-dark)', cursor: 'pointer' }}>
            {t('Verknüpfung lösen')}
          </button>
        </div>
      )}

      {membersOf && (
        <div
          onClick={() => setMembersOf(null)}
          style={{ position: 'fixed', inset: 0, zIndex: 100, backgroundColor: 'rgba(0,0,0,0.45)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}
        >
          <div
            onClick={e => e.stopPropagation()}
            style={{
              width: '100%', maxWidth: '42rem', maxHeight: '70%', overflowY: 'auto',
              backgroundColor: 'var(--color-white)', borderRadius: '20px 20px 0 0',
              padding: '16px 16px calc(16px + env(safe-area-inset-bottom, 0px))',
            }}
          >
            <SheetHandle onClose={() => setMembersOf(null)} margin="-4px auto 10px" />
            <div style={{ display: 'flex', alignItems: 'center', marginBottom: 12 }}>
              <h3 style={{ flex: 1, fontFamily: 'var(--font-ui)', fontSize: 17, fontWeight: 700, color: 'var(--color-text-primary)' }}>{membersOf.name}</h3>
              <button type="button" onClick={() => setMembersOf(null)} aria-label={t('Schließen')} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-text-secondary)' }}>
                <X size={20} />
              </button>
            </div>
            {membersOf.list === null ? (
              <p style={{ fontSize: 13, color: 'var(--color-text-tertiary)' }}>{t('Lade…')}</p>
            ) : membersOf.list.map(m => (
              <div
                key={m.id}
                onClick={() => navigate(`/user/${m.id}`)}
                style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 0', cursor: 'pointer' }}
              >
                <div style={{ width: 36, height: 36, borderRadius: '50%', overflow: 'hidden', flexShrink: 0, backgroundColor: 'var(--color-warm-1)', color: 'var(--color-bg)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: 'var(--font-ui)', fontWeight: 700, fontSize: 14 }}>
                  {m.avatar_url ? <img src={m.avatar_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : getInitials(m.full_name || m.username)}
                </div>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--color-text-primary)' }}>{m.full_name || m.username}</div>
                  {m.username && <div style={{ fontSize: 12, color: 'var(--color-text-tertiary)' }}>@{m.username}</div>}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
