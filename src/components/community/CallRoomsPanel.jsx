import { useEffect, useState, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { Video, Mic, Plus, Trash2 } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../hooks/useAuth'
import { useT } from '../../i18n'
import { useRefresh } from '../../lib/pullRefresh'

// Tab „Räume“ in der Community: Sprach-/Videoräume (LiveKit) anlegen und beitreten.
// Bibelstudien haben einen eigenen Tab (BibleStudiesPanel mit `community`).
export default function CallRoomsPanel({ communityId, isAdmin }) {
  const { user } = useAuth()
  const { t } = useT()
  const navigate = useNavigate()
  const [rooms, setRooms] = useState([])
  const [name, setName] = useState('')
  const [kind, setKind] = useState('video')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const { data } = await supabase.from('call_rooms')
      .select('id, name, kind, created_by').eq('community_id', communityId).eq('is_study', false).order('created_at', { ascending: false })
    if (data) setRooms(data)
  }, [communityId])
  useEffect(() => { load() }, [load])
  useRefresh(load)

  async function create() {
    const n = name.trim()
    if (!n || busy) return
    setBusy(true)
    const { data, error } = await supabase.from('call_rooms')
      .insert({ community_id: communityId, name: n.slice(0, 60), kind, created_by: user.id }).select('id').single()
    setBusy(false)
    if (!error && data) { setName(''); navigate(`/call/${data.id}`) }
  }
  async function remove(id) {
    await supabase.from('call_rooms').delete().eq('id', id)
    load()
  }

  const chip = on => ({
    padding: '6px 12px', borderRadius: 999, border: '1px solid var(--color-border)', cursor: 'pointer', fontSize: 13, whiteSpace: 'nowrap',
    background: on ? 'var(--color-accent-light)' : 'var(--color-surface)', color: 'var(--color-text)',
  })

  return (
    <div style={{ flex: 1, overflowY: 'auto', padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 16, padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
        <input value={name} onChange={e => setName(e.target.value)} maxLength={60} placeholder={t('Neuer Raum, z. B. Bibelstunde')}
          style={{ padding: '10px 12px', borderRadius: 12, border: '1px solid var(--color-border)', background: 'var(--color-bg)', color: 'var(--color-text)', fontSize: 16 }} />
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <button style={chip(kind === 'video')} onClick={() => setKind('video')}>{t('Video')}</button>
          <button style={chip(kind === 'audio')} onClick={() => setKind('audio')}>{t('Nur Audio')}</button>
          <button onClick={create} disabled={!name.trim() || busy}
            style={{ marginLeft: 'auto', display: 'flex', gap: 6, alignItems: 'center', padding: '8px 14px', borderRadius: 999, border: 'none', cursor: 'pointer', fontSize: 14, fontWeight: 700, background: 'var(--color-accent)', color: 'var(--color-on-accent)', opacity: name.trim() ? 1 : .5 }}>
            <Plus size={16} /> {t('Erstellen')}
          </button>
        </div>
      </div>
      {rooms.length === 0 && <div style={{ textAlign: 'center', color: 'var(--color-text-muted)', padding: 24 }}>{t('Noch keine Räume')}</div>}
      {rooms.map(r => (
        <div key={r.id} style={{ display: 'flex', alignItems: 'center', gap: 12, background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 16, padding: 12 }}>
          <div style={{ width: 40, height: 40, borderRadius: 12, background: 'var(--color-accent-light)', color: 'var(--color-accent-dark)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            {r.kind === 'audio' ? <Mic size={20} /> : <Video size={20} />}
          </div>
          <div style={{ flex: 1, color: 'var(--color-text)', fontWeight: 600 }}>{r.name}</div>
          {(isAdmin || r.created_by === user?.id) && (
            <button aria-label={t('Löschen')} onClick={() => remove(r.id)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-text-muted)' }}><Trash2 size={18} /></button>
          )}
          <button onClick={() => navigate(`/call/${r.id}`)} style={{ padding: '8px 14px', borderRadius: 999, border: 'none', cursor: 'pointer', fontSize: 14, fontWeight: 700, background: 'var(--color-accent)', color: 'var(--color-on-accent)' }}>{t('Beitreten')}</button>
        </div>
      ))}
    </div>
  )
}
