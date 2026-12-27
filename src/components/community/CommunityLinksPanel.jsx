import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ChevronRight, ChevronDown, ChevronUp, Plus, Users, Network } from 'lucide-react'
import CommunityParentRequest from './CommunityParentRequest'
import { communityCover, getInitials } from '../../lib/communityTheme'
import { useToast } from '../../context/ToastContext'
import { useT } from '../../i18n'

function Avatar({ c, size = 40 }) {
  const cover = communityCover(c.id || c.name)
  return (
    <div style={{
      width: size, height: size, borderRadius: 12, flexShrink: 0,
      background: c.avatar_url ? `url(${c.avatar_url}) center/cover` : cover.gradient,
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      color: '#fff', fontFamily: 'var(--font-ui)', fontSize: size * 0.38, fontWeight: 800,
    }}>{!c.avatar_url && getInitials(c.name)}</div>
  )
}

const card = { display: 'flex', alignItems: 'center', gap: 12, padding: '10px 12px', borderRadius: 14, backgroundColor: 'var(--color-surface)', border: '1px solid var(--color-border)' }

// Tab „Untergruppen“: obere Community, Untergruppen, offene Anfragen (Admins)
export default function CommunityLinksPanel({ links, isAdmin, canDecide = isAdmin, community }) {
  const { t } = useT()
  const navigate = useNavigate()
  const { showToast } = useToast()
  const [merge, setMerge] = useState({})
  const [busy, setBusy] = useState(null)
  const [manage, setManage] = useState(false)
  const { parent, children: rawChildren, pending, decide, remove } = links
  // Größte Untergruppe (meiste Mitglieder) immer oben
  const children = [...rawChildren].sort((a, b) => (Number(b.member_count) || 0) - (Number(a.member_count) || 0) || String(a.name).localeCompare(String(b.name)))
  const approvedParent = parent && parent.status === 'approved' ? parent : null
  const incoming = parent && parent.status === 'pending' && parent.direction === 'invite' ? parent : null
  const requests = pending.filter(p => p.direction !== 'invite')
  const invites = pending.filter(p => p.direction === 'invite')

  async function handle(p, approve) {
    setBusy(p.link_id)
    const { error } = await decide(p.link_id, approve, !!merge[p.link_id])
    setBusy(null)
    showToast(error ? t('Das hat nicht geklappt') : approve ? t('Untergruppe hinzugefügt ✓') : t('Anfrage abgelehnt'))
  }

  const open = c => navigate(`/community/${c.id}`)

  return (
    <div style={{ flex: 1, overflowY: 'auto', padding: '14px 12px calc(84px + env(safe-area-inset-bottom, 0px))', display: 'flex', flexDirection: 'column', gap: 18 }}>
      {isAdmin && community && (
        <section>
          <button onClick={() => setManage(v => !v)} aria-expanded={manage}
            style={{ ...card, width: '100%', cursor: 'pointer', textAlign: 'left', borderStyle: 'dashed', borderColor: 'var(--color-accent)', backgroundColor: manage ? 'var(--color-accent-light)' : 'var(--color-surface)' }}>
            <span style={{ width: 36, height: 36, borderRadius: 12, flexShrink: 0, backgroundColor: 'var(--color-accent-light)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Plus size={18} color="var(--color-accent-dark)" />
            </span>
            <span style={{ flex: 1, fontFamily: 'var(--font-ui)', fontSize: 14.5, fontWeight: 700, color: 'var(--color-text)' }}>{t('Untergruppe hinzufügen')}</span>
            {manage ? <ChevronUp size={18} color="var(--color-text-muted)" /> : <ChevronDown size={18} color="var(--color-text-muted)" />}
          </button>
          {manage && (
            <div style={{ ...card, display: 'block', marginTop: 8, padding: 14 }}>
              <CommunityParentRequest communityId={community.id} links={links} />
            </div>
          )}
        </section>
      )}

      {incoming && (
        <section>
          <p style={{ fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: 700, color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: 0.4, margin: '0 4px 8px' }}>{t('Einladung')}</p>
          <div style={{ ...card, flexDirection: 'column', alignItems: 'stretch', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <Avatar c={incoming} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontFamily: 'var(--font-ui)', fontSize: 15, fontWeight: 700, color: 'var(--color-text)' }}>{incoming.name}</div>
                <div style={{ fontFamily: 'var(--font-ui)', fontSize: 12.5, color: 'var(--color-text-muted)' }}>{t('lädt euch ein, als Untergruppe beizutreten')}</div>
              </div>
            </div>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontFamily: 'var(--font-ui)', fontSize: 13.5, color: 'var(--color-text)' }}>
              <input type="checkbox" checked={!!merge[incoming.link_id]} onChange={e => setMerge(m => ({ ...m, [incoming.link_id]: e.target.checked }))} />
              {t('Alle unsere Mitglieder in die obere Community übernehmen')}
            </label>
            <div style={{ display: 'flex', gap: 8 }}>
              <button disabled={busy === incoming.link_id} onClick={() => handle(incoming, true)} style={{ flex: 1, padding: '9px 0', borderRadius: 999, border: 'none', backgroundColor: 'var(--color-accent)', color: 'var(--color-on-accent)', fontFamily: 'var(--font-ui)', fontWeight: 700, fontSize: 14, cursor: 'pointer' }}>{t('Annehmen')}</button>
              <button disabled={busy === incoming.link_id} onClick={() => handle(incoming, false)} style={{ flex: 1, padding: '9px 0', borderRadius: 999, border: '1px solid var(--color-border)', backgroundColor: 'transparent', color: 'var(--color-text)', fontFamily: 'var(--font-ui)', fontWeight: 600, fontSize: 14, cursor: 'pointer' }}>{t('Ablehnen')}</button>
            </div>
          </div>
        </section>
      )}

      {canDecide && invites.length > 0 && (
        <section>
          <p style={{ fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: 700, color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: 0.4, margin: '0 4px 8px' }}>{t('Offene Einladungen')}</p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {invites.map(p => (
              <div key={p.link_id} style={card}>
                <Avatar c={p} />
                <span style={{ flex: 1, fontFamily: 'var(--font-ui)', fontSize: 15, fontWeight: 700, color: 'var(--color-text)' }}>{p.name}</span>
                <button onClick={() => remove(p.link_id)} style={{ border: 'none', background: 'none', cursor: 'pointer', fontFamily: 'var(--font-ui)', fontSize: 13, color: 'var(--color-text-muted)' }}>{t('Zurückziehen')}</button>
              </div>
            ))}
          </div>
        </section>
      )}

      {canDecide && requests.length > 0 && (
        <section>
          <p style={{ fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: 700, color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: 0.4, margin: '0 4px 8px' }}>{t('Anfragen')}</p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {requests.map(p => (
              <div key={p.link_id} style={{ ...card, flexDirection: 'column', alignItems: 'stretch', gap: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <Avatar c={p} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontFamily: 'var(--font-ui)', fontSize: 15, fontWeight: 700, color: 'var(--color-text)' }}>{p.name}</div>
                    <div style={{ fontFamily: 'var(--font-ui)', fontSize: 12.5, color: 'var(--color-text-muted)' }}>{t('möchte als Untergruppe angezeigt werden')} · {p.member_count} {p.member_count === 1 ? t('Mitglied') : t('Mitglieder')}</div>
                  </div>
                </div>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontFamily: 'var(--font-ui)', fontSize: 13.5, color: 'var(--color-text)' }}>
                  <input type="checkbox" checked={!!merge[p.link_id]} onChange={e => setMerge(m => ({ ...m, [p.link_id]: e.target.checked }))} />
                  {t('Alle Mitglieder in diese Community übernehmen')}
                </label>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button disabled={busy === p.link_id} onClick={() => handle(p, true)} style={{ flex: 1, padding: '9px 0', borderRadius: 999, border: 'none', backgroundColor: 'var(--color-accent)', color: 'var(--color-on-accent)', fontFamily: 'var(--font-ui)', fontWeight: 700, fontSize: 14, cursor: 'pointer' }}>{t('Annehmen')}</button>
                  <button disabled={busy === p.link_id} onClick={() => handle(p, false)} style={{ flex: 1, padding: '9px 0', borderRadius: 999, border: '1px solid var(--color-border)', backgroundColor: 'transparent', color: 'var(--color-text)', fontFamily: 'var(--font-ui)', fontWeight: 600, fontSize: 14, cursor: 'pointer' }}>{t('Ablehnen')}</button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <section>
        <p style={{ fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: 700, color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: 0.4, margin: '0 4px 10px' }}>{t('Struktur')}</p>
        {approvedParent && (
          <>
            <button onClick={() => open(parent)} style={{ ...card, width: '100%', textAlign: 'left', cursor: 'pointer' }}>
              <Avatar c={parent} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontFamily: 'var(--font-ui)', fontSize: 11.5, fontWeight: 700, color: 'var(--color-accent-dark)', textTransform: 'uppercase', letterSpacing: 0.3 }}>{t('Obergruppe')}</div>
                <div style={{ fontFamily: 'var(--font-ui)', fontSize: 15, fontWeight: 700, color: 'var(--color-text)' }}>{parent.name}</div>
              </div>
              <ChevronRight size={18} color="var(--color-text-muted)" />
            </button>
            <div style={{ width: 2, height: 14, marginLeft: 31, backgroundColor: 'var(--color-border)' }} />
          </>
        )}
        <div style={{ ...card, marginLeft: approvedParent ? 16 : 0, backgroundColor: 'var(--color-accent-light)', border: '1.5px solid var(--color-accent)' }}>
          {community && <Avatar c={community} />}
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontFamily: 'var(--font-ui)', fontSize: 11.5, fontWeight: 700, color: 'var(--color-accent-dark)', textTransform: 'uppercase', letterSpacing: 0.3 }}>{t('Du bist hier')}</div>
            <div style={{ fontFamily: 'var(--font-ui)', fontSize: 15, fontWeight: 700, color: 'var(--color-text)' }}>{community?.name}</div>
          </div>
        </div>
        {children.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '24px 16px' }}>
            <Network size={30} color="var(--color-text-muted)" style={{ margin: '0 auto' }} />
            <p style={{ fontFamily: 'var(--font-ui)', fontSize: 13.5, color: 'var(--color-text-muted)', margin: '10px 0 0', lineHeight: 1.5 }}>
              {t('Noch keine Untergruppen. Admins anderer Communities können in ihren Einstellungen anfragen, als Untergruppe hier angezeigt zu werden.')}
            </p>
          </div>
        ) : (
          <div style={{ marginLeft: (approvedParent ? 16 : 0) + 31, paddingTop: 0 }}>
            {children.map((c, i) => (
              <div key={c.link_id} style={{ position: 'relative', paddingLeft: 24, paddingTop: 12 }}>
                <span style={{ position: 'absolute', left: 0, top: 0, bottom: i === children.length - 1 ? 'calc(100% - 38px)' : 0, width: 2, backgroundColor: 'var(--color-border)' }} />
                <span style={{ position: 'absolute', left: 0, top: 38, width: 22, height: 2, backgroundColor: 'var(--color-border)' }} />
                <button onClick={() => open(c)} style={{ ...card, width: '100%', textAlign: 'left', cursor: 'pointer' }}>
                  <Avatar c={c} size={36} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontFamily: 'var(--font-ui)', fontSize: 14.5, fontWeight: 700, color: 'var(--color-text)' }}>{c.name}</div>
                    <div style={{ fontFamily: 'var(--font-ui)', fontSize: 12.5, color: 'var(--color-text-muted)', display: 'flex', alignItems: 'center', gap: 4 }}><Users size={12} /> {c.member_count}</div>
                  </div>
                  <ChevronRight size={18} color="var(--color-text-muted)" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}
