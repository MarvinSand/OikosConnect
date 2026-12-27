import { useState, useEffect } from 'react'
import { X, Search, Send, Check, ChevronLeft } from 'lucide-react'
import { useAuth } from '../../hooks/useAuth'
import { useToast } from '../../context/ToastContext'
import { supabase } from '../../lib/supabase'
import BodyPortal from '../common/BodyPortal'
import { useT } from '../../i18n'
import SheetHandle from '../common/SheetHandle'

function Avatar({ profile, size = 36 }) {
  const name = profile?.full_name || profile?.username || '?'
  const initials = name.trim().split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase()
  if (profile?.avatar_url) {
    return <img src={profile.avatar_url} alt="" style={{ width: size, height: size, borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }} />
  }
  return (
    <div style={{
      width: size, height: size, borderRadius: '50%', flexShrink: 0,
      backgroundColor: 'var(--color-bg-secondary)', color: 'var(--color-text-secondary)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      fontSize: size * 0.36, fontWeight: 700,
    }}>{initials}</div>
  )
}

// Generisches Sheet zum Weiterleiten an Geschwister (Direktnachricht).
// previewTitle: kurze Vorschauzeile.
// buildMessage(convId): liefert die Nachrichten-Felder (ohne conversation_id/sender_id),
//                 z.B. { type, text, bible_verse_text, prayer_request_id }. Darf async sein
//                 (z.B. Bild in den Ordner der Unterhaltung hochladen).
// mode: 'friends' (nur Geschwister, Standard), 'communities' (nur Community-Chats) oder 'both'.
// onBack: zeigt einen Zurück-Pfeil (z. B. zurück zum Teilen-Fenster).
export default function ForwardSheet({ previewTitle, buildMessage, onClose, onBack, heading, mode, withCommunities = false, layer = 60 }) {
  const resolvedMode = mode || (withCommunities ? 'both' : 'friends')
  const showFriends = resolvedMode !== 'communities'
  withCommunities = resolvedMode !== 'friends'
  const { t } = useT()
  const { user } = useAuth()
  const { showToast } = useToast()
  const [friends, setFriends] = useState([])
  const [communities, setCommunities] = useState([])
  const [loading, setLoading] = useState(true)
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState([])
  const [sending, setSending] = useState(false)

  useEffect(() => {
    if (!user) return
    ;(async () => {
      const { data: friendships } = showFriends ? await supabase
        .from('friendships')
        .select('requester_id, addressee_id')
        .or(`requester_id.eq.${user.id},addressee_id.eq.${user.id}`)
        .eq('status', 'accepted') : { data: [] }
      const ids = (friendships || []).map(f => f.requester_id === user.id ? f.addressee_id : f.requester_id)
      if (ids.length > 0) {
        const { data: profiles } = await supabase
          .from('profiles')
          .select('id, username, full_name, avatar_url')
          .in('id', ids)
          .order('full_name')
        setFriends(profiles || [])
      }
      if (withCommunities) {
        const { data: mem } = await supabase
          .from('community_members').select('community_id, communities(id, name, avatar_url)').eq('user_id', user.id)
        const cs = (mem || []).map(m => m.communities).filter(Boolean)
        if (cs.length > 0) {
          const { data: convs } = await supabase
            .from('conversations').select('id, community_id').eq('type', 'community').in('community_id', cs.map(c => c.id))
          const byCommunity = Object.fromEntries((convs || []).map(c => [c.community_id, c.id]))
          setCommunities(cs.filter(c => byCommunity[c.id]).map(c => ({ ...c, convId: byCommunity[c.id] })))
        }
      }
      setLoading(false)
    })()
  }, [user?.id])

  const q = query.toLowerCase()
  const filtered = friends.filter(f => (f.full_name || f.username || '').toLowerCase().includes(q))
  const filteredCommunities = communities.filter(c => (c.name || '').toLowerCase().includes(q))

  function toggle(id) {
    setSelected(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id])
  }

  async function handleSend() {
    if (selected.length === 0 || sending) return
    setSending(true)
    try {
      let ok = 0
      for (const key of selected) {
        // Community-Chat direkt, Geschwister: Direkt-Chat holen/erstellen
        let convId, convErr
        if (key.startsWith('c:')) convId = key.slice(2)
        else ({ data: convId, error: convErr } = await supabase.rpc('start_direct_chat', { other_user_id: key }))
        if (convErr || !convId) continue
        let messageFields
        try { messageFields = await buildMessage(convId) } catch { continue }
        const { error: msgErr } = await supabase.from('messages').insert({
          conversation_id: convId,
          sender_id: user.id,
          ...messageFields,
        })
        if (!msgErr) ok++
      }
      if (ok > 0) {
        showToast(ok === 1 ? t('Weitergeleitet ✓') : t('An {ok} Chats weitergeleitet ✓', { ok }))
        onClose()
      } else {
        showToast(t('Fehler beim Weiterleiten'), 'error')
      }
    } finally {
      setSending(false)
    }
  }

  return (
    <BodyPortal>
      <div onClick={onClose} style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.5)', zIndex: layer }} />
      <div style={{
        position: 'fixed', bottom: 0, left: '50%', transform: 'translateX(-50%)',
        width: '100%', maxWidth: 480, backgroundColor: 'var(--color-white)',
        borderRadius: '20px 20px 0 0', zIndex: layer + 10,
        padding: '16px 20px calc(88px + env(safe-area-inset-bottom, 0px))',
        animation: 'sheetSlideUp 0.3s ease-out', maxHeight: '85vh', overflowY: 'auto',
      }}>
        <SheetHandle onClose={onClose} margin="0 auto 16px" />
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
          {onBack && (
            <button onClick={onBack} aria-label={t('Zurück')} style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'var(--color-text-muted)', padding: 4, marginLeft: -6, display: 'flex' }}>
              <ChevronLeft size={20} />
            </button>
          )}
          <h3 style={{ fontFamily: 'var(--font-ui)', fontSize: 19, fontWeight: 700, color: 'var(--color-text)', margin: 0, flex: 1 }}>{heading || t('Weiterleiten')}</h3>
          <button onClick={onClose} style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'var(--color-text-muted)', padding: 4 }}>
            <X size={18} />
          </button>
        </div>
        {previewTitle && (
          <p style={{ fontFamily: 'var(--font-ui)', fontSize: 13, color: 'var(--color-text-muted)', margin: '0 0 14px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            „{previewTitle}“
          </p>
        )}

        {/* Suche */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '9px 12px', border: '1.5px solid var(--color-warm-3)', borderRadius: 12, marginBottom: 12, backgroundColor: 'var(--color-bg)' }}>
          <Search size={15} color="var(--color-text-tertiary)" />
          <input
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder={resolvedMode === 'both' ? t('Geschwister & Communities suchen…') : resolvedMode === 'communities' ? t('Communities suchen…') : t('Geschwister suchen…')}
            style={{ flex: 1, border: 'none', outline: 'none', fontSize: 14, backgroundColor: 'transparent', color: 'var(--color-text)' }}
          />
        </div>

        {loading && <div style={{ height: 56, borderRadius: 12, backgroundColor: 'var(--color-bg-secondary)', animation: 'pulse 1.5s ease-in-out infinite' }} />}

        {!loading && friends.length === 0 && communities.length === 0 && (
          <p style={{ fontFamily: 'var(--font-ui)', fontSize: 13, color: 'var(--color-text-muted)', textAlign: 'center', padding: '16px 0', margin: 0 }}>{resolvedMode === 'communities' ? t('Du bist noch in keiner Community mit Chat.') : t('Du hast noch keine verbundenen Geschwister.')}</p>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: '42vh', overflowY: 'auto' }}>
          {[
            ...filteredCommunities.map(c => ({ key: `c:${c.convId}`, label: c.name, profile: { full_name: c.name, avatar_url: c.avatar_url }, community: true })),
            ...filtered.map(f => ({ key: f.id, label: f.full_name || f.username, profile: f })),
          ].map(row => {
            const checked = selected.includes(row.key)
            return (
              <button
                key={row.key}
                onClick={() => toggle(row.key)}
                style={{
                  display: 'flex', alignItems: 'center', gap: 12, padding: '10px 12px', borderRadius: 12, textAlign: 'left',
                  border: `1.5px solid ${checked ? 'var(--color-accent)' : 'var(--color-border)'}`,
                  background: checked ? 'var(--color-accent-light)' : 'var(--color-bg)', cursor: 'pointer',
                }}
              >
                <Avatar profile={row.profile} size={36} />
                <span style={{ flex: 1, fontFamily: 'var(--font-ui)', fontSize: 14, fontWeight: 600, color: 'var(--color-text)' }}>
                  {row.community ? '👥 ' : ''}{row.label}
                </span>
                <div style={{
                  width: 22, height: 22, borderRadius: '50%', flexShrink: 0,
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  backgroundColor: checked ? 'var(--color-accent)' : 'transparent',
                  border: checked ? 'none' : '1.5px solid var(--color-border)',
                }}>
                  {checked && <Check size={13} color="var(--color-on-accent)" />}
                </div>
              </button>
            )
          })}
        </div>

        <button
          onClick={handleSend}
          disabled={selected.length === 0 || sending}
          style={{
            width: '100%', padding: '14px 0', borderRadius: 14, border: 'none', marginTop: 16,
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
            backgroundColor: selected.length > 0 ? 'var(--color-accent)' : 'var(--color-warm-3)',
            color: selected.length > 0 ? 'var(--color-on-accent)' : 'var(--color-text-tertiary)', fontFamily: 'var(--font-ui)', fontSize: 15, fontWeight: 700,
            cursor: selected.length > 0 ? 'pointer' : 'not-allowed',
          }}
        >
          <Send size={16} />
          {sending ? t('Sende…') : selected.length > 0 ? t('Senden ({length})', { length: selected.length }) : t('Senden')}
        </button>
      </div>
    </BodyPortal>
  )
}
