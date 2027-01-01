import { useCallback, useEffect, useMemo, useState } from 'react'
import { Plus, Check, MessageCircle, X, Trash2, CalendarDays, Send } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../hooks/useAuth'
import { useT } from '../../i18n'
import { useToast } from '../../context/ToastContext'
import { getInitials } from '../../lib/communityTheme'
import BodyPortal from '../common/BodyPortal'
import SheetHandle from '../common/SheetHandle'
import { useRefresh } from '../../lib/pullRefresh'

const card = { background: 'var(--color-white)', border: '1px solid var(--color-warm-3)', borderRadius: 16 }
const inputStyle = {
  width: '100%', boxSizing: 'border-box', padding: '10px 12px', borderRadius: 12, fontSize: 14,
  border: '1px solid var(--color-warm-3)', background: 'var(--color-bg)', color: 'var(--color-text)', fontFamily: 'inherit',
}

function Avatar({ profile, size = 28 }) {
  const name = profile?.full_name || profile?.username || '?'
  return (
    <div style={{
      width: size, height: size, borderRadius: '50%', flexShrink: 0, overflow: 'hidden',
      backgroundColor: 'var(--color-accent)', color: 'var(--color-on-accent)', display: 'flex', alignItems: 'center', justifyContent: 'center',
      fontFamily: 'var(--font-ui)', fontSize: size * 0.4, fontWeight: 700,
    }}>
      {profile?.avatar_url ? <img src={profile.avatar_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : getInitials(name)}
    </div>
  )
}

const nameOf = p => p?.full_name || p?.username || ''
const fmtDue = d => new Date(d + 'T00:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
const isOverdue = c => c.status === 'open' && c.due_date && new Date(c.due_date + 'T23:59:59') < new Date()

// Formular: neue Challenge anlegen bzw. (Ersteller/Admin) bearbeiten
function ChallengeForm({ initial, members, isAdmin, userId, onSave, onClose }) {
  const { t } = useT()
  const [title, setTitle] = useState(initial?.title || '')
  const [description, setDescription] = useState(initial?.description || '')
  const [due, setDue] = useState(initial?.due_date || '')
  const [owner, setOwner] = useState(initial?.owner_id || userId)
  const [saving, setSaving] = useState(false)
  const canAssign = isAdmin
  async function submit() {
    if (!title.trim() || saving) return
    setSaving(true)
    await onSave({ title: title.trim(), description: description.trim() || null, due_date: due || null, owner_id: owner })
    setSaving(false)
  }
  return (
    <BodyPortal>
      <div onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 120, background: 'rgba(0,0,0,0.4)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
        <div onClick={e => e.stopPropagation()} style={{ ...card, borderRadius: '20px 20px 0 0', width: '100%', maxWidth: 520, padding: 16, paddingBottom: 'calc(16px + env(safe-area-inset-bottom, 0px))', maxHeight: '90dvh', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 10 }}>
          <SheetHandle onClose={onClose} margin="0 auto 4px" />
          <div style={{ display: 'flex', alignItems: 'center' }}>
            <h3 style={{ flex: 1, margin: 0, fontFamily: 'var(--font-ui)', fontSize: 17, fontWeight: 700, color: 'var(--color-text)' }}>{initial ? t('Challenge bearbeiten') : t('Neue Challenge')}</h3>
            <button onClick={onClose} aria-label={t('Schließen')} style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'var(--color-text)' }}><X size={20} /></button>
          </div>
          <input style={inputStyle} value={title} maxLength={120} onChange={e => setTitle(e.target.value)} placeholder={t('Titel der Challenge')} autoFocus />
          <textarea style={{ ...inputStyle, minHeight: 80, resize: 'vertical' }} value={description} maxLength={2000} onChange={e => setDescription(e.target.value)} placeholder={t('Beschreibung (optional)')} />
          <label style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>{t('Fällig am (optional)')}
            <input type="date" style={{ ...inputStyle, marginTop: 4 }} value={due} onChange={e => setDue(e.target.value)} />
          </label>
          {canAssign ? (
            <label style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>{t('Zugewiesen an')}
              <select style={{ ...inputStyle, marginTop: 4 }} value={owner} onChange={e => setOwner(e.target.value)}>
                {members.map(m => <option key={m.user_id} value={m.user_id}>{nameOf(m.profile) || t('Mitglied')}{m.user_id === userId ? ` (${t('Du')})` : ''}</option>)}
              </select>
            </label>
          ) : (
            <p style={{ margin: 0, fontSize: 12, color: 'var(--color-text-secondary)' }}>{t('Die Challenge gehört dir. Admins können Challenges auch anderen Mitgliedern zuweisen.')}</p>
          )}
          <button onClick={submit} disabled={!title.trim() || saving} style={{ padding: '12px', borderRadius: 12, border: 'none', cursor: 'pointer', background: 'var(--color-accent)', color: 'var(--color-on-accent)', fontWeight: 700, fontSize: 14, opacity: !title.trim() || saving ? 0.5 : 1 }}>
            {saving ? '…' : t('Speichern')}
          </button>
        </div>
      </div>
    </BodyPortal>
  )
}

// Detail: abhaken, Notizen, Kommentare
function ChallengeDetail({ challenge, members, isAdmin, userId, onClose, onChanged, onEdit }) {
  const { t } = useT()
  const { showToast } = useToast()
  const [c, setC] = useState(challenge)
  const [notes, setNotes] = useState(challenge.notes || '')
  const [comments, setComments] = useState([])
  const [text, setText] = useState('')
  const profileOf = id => members.find(m => m.user_id === id)?.profile
  const isOwner = c.owner_id === userId
  const canManage = c.created_by === userId || isAdmin

  const loadComments = useCallback(async () => {
    const { data } = await supabase.from('community_challenge_comments').select('id, author_id, body, created_at').eq('challenge_id', c.id).order('created_at', { ascending: true })
    setComments(data || [])
  }, [c.id])
  useEffect(() => { loadComments() }, [loadComments])

  async function patch(fields) {
    const { data, error } = await supabase.from('community_challenges').update(fields).eq('id', c.id).select().single()
    if (error) { showToast(t('Speichern fehlgeschlagen'), 'error'); return }
    setC(data); onChanged()
  }
  async function toggle() { await patch({ status: c.status === 'done' ? 'open' : 'done' }) }
  async function saveNotes() { await patch({ notes: notes.trim() || null }); showToast(t('Notizen gespeichert ✓')) }
  async function send() {
    const body = text.trim()
    if (!body) return
    setText('')
    const { error } = await supabase.from('community_challenge_comments').insert({ challenge_id: c.id, author_id: userId, body })
    if (error) { setText(body); showToast(t('Senden fehlgeschlagen'), 'error'); return }
    loadComments(); onChanged()
  }
  async function delComment(id) {
    await supabase.from('community_challenge_comments').delete().eq('id', id)
    loadComments(); onChanged()
  }
  async function remove() {
    const { error } = await supabase.from('community_challenges').delete().eq('id', c.id)
    if (error) { showToast(t('Löschen fehlgeschlagen'), 'error'); return }
    onChanged(); onClose()
  }
  const owner = profileOf(c.owner_id)

  return (
    <BodyPortal>
      <div onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 120, background: 'rgba(0,0,0,0.4)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
        <div onClick={e => e.stopPropagation()} style={{ ...card, borderRadius: '20px 20px 0 0', width: '100%', maxWidth: 560, height: '88dvh', display: 'flex', flexDirection: 'column' }}>
          <SheetHandle onClose={onClose} margin="12px auto 0" />
          <div style={{ padding: '14px 16px 8px', display: 'flex', alignItems: 'flex-start', gap: 10 }}>
            <button
              onClick={isOwner ? toggle : undefined} disabled={!isOwner} aria-label={t('Erledigt')}
              style={{ width: 28, height: 28, borderRadius: 8, flexShrink: 0, marginTop: 2, cursor: isOwner ? 'pointer' : 'default', border: '2px solid var(--color-accent)', background: c.status === 'done' ? 'var(--color-accent)' : 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
            >{c.status === 'done' && <Check size={16} color="var(--color-on-accent)" strokeWidth={3} />}</button>
            <div style={{ flex: 1, minWidth: 0 }}>
              <h3 style={{ margin: 0, fontFamily: 'var(--font-ui)', fontSize: 17, fontWeight: 700, color: 'var(--color-text)', textDecoration: c.status === 'done' ? 'line-through' : 'none', wordBreak: 'break-word' }}>{c.title}</h3>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 4, fontSize: 12, color: 'var(--color-text-secondary)', flexWrap: 'wrap' }}>
                <Avatar profile={owner} size={18} /><span>{nameOf(owner) || t('Mitglied')}</span>
                {c.due_date && <span style={{ color: isOverdue(c) ? 'var(--color-error)' : undefined }}>· {fmtDue(c.due_date)}</span>}
              </div>
            </div>
            {canManage && <button onClick={() => onEdit(c)} style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'var(--color-accent-dark)', fontSize: 12, fontWeight: 600 }}>{t('Bearbeiten')}</button>}
            <button onClick={onClose} aria-label={t('Schließen')} style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'var(--color-text)' }}><X size={20} /></button>
          </div>

          <div style={{ flex: 1, overflowY: 'auto', padding: '0 16px 12px' }}>
            {c.description && <p style={{ fontSize: 14, color: 'var(--color-text)', whiteSpace: 'pre-wrap', margin: '4px 0 12px' }}>{c.description}</p>}

            <h4 style={{ fontFamily: 'var(--font-ui)', fontSize: 13, fontWeight: 600, margin: '8px 0 6px', color: 'var(--color-text)' }}>{t('Notizen')}</h4>
            {isOwner ? (
              <>
                <textarea style={{ ...inputStyle, minHeight: 70, resize: 'vertical' }} value={notes} maxLength={4000} onChange={e => setNotes(e.target.value)} placeholder={t('Deine Notizen zur Challenge …')} />
                {notes !== (c.notes || '') && <button onClick={saveNotes} style={{ marginTop: 6, padding: '8px 14px', borderRadius: 10, border: 'none', cursor: 'pointer', background: 'var(--color-accent)', color: 'var(--color-on-accent)', fontWeight: 600, fontSize: 13 }}>{t('Notizen speichern')}</button>}
              </>
            ) : (
              <p style={{ fontSize: 13.5, margin: 0, whiteSpace: 'pre-wrap', color: c.notes ? 'var(--color-text)' : 'var(--color-text-secondary)' }}>{c.notes || t('Noch keine Notizen')}</p>
            )}

            <h4 style={{ fontFamily: 'var(--font-ui)', fontSize: 13, fontWeight: 600, margin: '16px 0 6px', color: 'var(--color-text)' }}>{t('Kommentare')} ({comments.length})</h4>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {comments.length === 0 && <p style={{ fontSize: 13, margin: 0, color: 'var(--color-text-secondary)' }}>{t('Noch keine Kommentare')}</p>}
              {comments.map(cm => {
                const p = profileOf(cm.author_id)
                const canDel = cm.author_id === userId || isAdmin
                return (
                  <div key={cm.id} style={{ display: 'flex', gap: 8 }}>
                    <Avatar profile={p} size={28} />
                    <div style={{ flex: 1, minWidth: 0, background: 'var(--color-bg-secondary)', borderRadius: 12, padding: '7px 10px' }}>
                      <div style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 12, color: 'var(--color-text-secondary)' }}>
                        <b style={{ color: 'var(--color-text)' }}>{nameOf(p) || t('Mitglied')}</b>
                        <span>{new Date(cm.created_at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</span>
                        {canDel && <button onClick={() => delComment(cm.id)} aria-label={t('Löschen')} style={{ marginLeft: 'auto', border: 'none', background: 'none', cursor: 'pointer', color: 'var(--color-text-secondary)', padding: 0 }}><Trash2 size={13} /></button>}
                      </div>
                      <p style={{ margin: '2px 0 0', fontSize: 13.5, color: 'var(--color-text)', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{cm.body}</p>
                    </div>
                  </div>
                )
              })}
            </div>
            {(canManage || isOwner) && (
              <button onClick={remove} style={{ marginTop: 18, border: 'none', background: 'none', cursor: 'pointer', color: 'var(--color-error)', fontSize: 12.5, display: 'flex', alignItems: 'center', gap: 5 }}><Trash2 size={14} />{t('Challenge löschen')}</button>
            )}
          </div>

          <div style={{ display: 'flex', gap: 8, padding: '10px 12px', paddingBottom: 'calc(10px + env(safe-area-inset-bottom, 0px))', borderTop: '1px solid var(--color-warm-3)' }}>
            <input style={{ ...inputStyle, flex: 1 }} value={text} maxLength={1000} onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') send() }} placeholder={t('Kommentar schreiben …')} />
            <button onClick={send} disabled={!text.trim()} aria-label={t('Senden')} style={{ width: 42, borderRadius: 12, border: 'none', cursor: 'pointer', background: 'var(--color-accent)', color: 'var(--color-on-accent)', display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: text.trim() ? 1 : 0.5 }}><Send size={17} /></button>
          </div>
        </div>
      </div>
    </BodyPortal>
  )
}

// scope: `community` (Community-Tab) oder `room` (Bibelstudium)
export default function ChallengesPanel({ community, room, members, isAdmin, focusId }) {
  const scope = room || community
  const scopeCol = room ? 'call_room_id' : 'community_id'
  const { user } = useAuth()
  const { t } = useT()
  const { showToast } = useToast()
  const [items, setItems] = useState([])
  const [counts, setCounts] = useState({})
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState('all')
  const [form, setForm] = useState(null)       // null | {} (neu) | challenge (bearbeiten)
  const [openId, setOpenId] = useState(focusId || null)

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('community_challenges').select('*').eq(scopeCol, scope.id).order('created_at', { ascending: false })
    if (error) { setLoading(false); return }
    setItems(data || [])
    const ids = (data || []).map(c => c.id)
    if (ids.length) {
      const { data: cms } = await supabase.from('community_challenge_comments').select('challenge_id').in('challenge_id', ids)
      const map = {}
      ;(cms || []).forEach(r => { map[r.challenge_id] = (map[r.challenge_id] || 0) + 1 })
      setCounts(map)
    } else setCounts({})
    setLoading(false)
  }, [scope.id, scopeCol])
  useEffect(() => { load() }, [load])
  useRefresh(load)

  const profileOf = id => members.find(m => m.user_id === id)?.profile
  const shown = useMemo(() => items.filter(c =>
    filter === 'mine' ? c.owner_id === user.id : filter === 'open' ? c.status === 'open' : filter === 'done' ? c.status === 'done' : true), [items, filter, user.id])
  const opened = items.find(c => c.id === openId)

  async function save(fields) {
    if (form?.id) {
      const { error } = await supabase.from('community_challenges').update(fields).eq('id', form.id)
      if (error) { showToast(t('Speichern fehlgeschlagen'), 'error'); return }
    } else {
      const { error } = await supabase.from('community_challenges').insert({ ...fields, [scopeCol]: scope.id, created_by: user.id })
      if (error) { showToast(t('Speichern fehlgeschlagen'), 'error'); return }
    }
    setForm(null); load()
  }

  const filters = [['all', t('Alle')], ['mine', t('Meine')], ['open', t('Offen')], ['done', t('Erledigt')]]

  return (
    <div style={{ flex: 1, overflowY: 'auto', padding: '14px 12px calc(var(--bottom-nav-h, 64px) + 16px)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', gap: 6, flex: 1, overflowX: 'auto', scrollbarWidth: 'none' }} data-no-swipe-back>
          {filters.map(([k, label]) => (
            <button key={k} onClick={() => setFilter(k)} style={{ flexShrink: 0, padding: '6px 13px', borderRadius: 999, cursor: 'pointer', fontSize: 12.5, fontWeight: 600, border: '1px solid var(--color-warm-3)', background: filter === k ? 'var(--color-accent)' : 'var(--color-white)', color: filter === k ? 'var(--color-on-accent)' : 'var(--color-text-secondary)' }}>{label}</button>
          ))}
        </div>
        <button onClick={() => setForm({})} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 999, border: 'none', cursor: 'pointer', background: 'var(--color-accent)', color: 'var(--color-on-accent)', fontWeight: 700, fontSize: 13 }}><Plus size={15} />{t('Neue Challenge')}</button>
      </div>

      {loading ? null : shown.length === 0 ? (
        <p style={{ textAlign: 'center', color: 'var(--color-text-secondary)', fontSize: 13.5, marginTop: 40 }}>
          {items.length === 0 ? t('Noch keine Challenges. Lege die erste an!') : t('Nichts in dieser Ansicht')}
        </p>
      ) : (
        <div className="chal-grid">
          {shown.map(c => {
            const p = profileOf(c.owner_id)
            return (
              <button key={c.id} onClick={() => setOpenId(c.id)} style={{ ...card, padding: 12, textAlign: 'left', cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0, opacity: c.status === 'done' ? 0.72 : 1 }}>
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                  <span style={{ width: 22, height: 22, borderRadius: 7, flexShrink: 0, border: '2px solid var(--color-accent)', background: c.status === 'done' ? 'var(--color-accent)' : 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{c.status === 'done' && <Check size={13} color="var(--color-on-accent)" strokeWidth={3} />}</span>
                  <span style={{ flex: 1, fontFamily: 'var(--font-ui)', fontSize: 14.5, fontWeight: 700, color: 'var(--color-text)', textDecoration: c.status === 'done' ? 'line-through' : 'none', wordBreak: 'break-word' }}>{c.title}</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--color-text-secondary)' }}>
                  <Avatar profile={p} size={20} /><span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }}>{c.owner_id === user.id ? t('Du') : (nameOf(p) || t('Mitglied'))}</span>
                  {c.due_date && <span style={{ display: 'flex', alignItems: 'center', gap: 3, color: isOverdue(c) ? 'var(--color-error)' : undefined, flexShrink: 0 }}><CalendarDays size={12} />{fmtDue(c.due_date)}</span>}
                  {counts[c.id] > 0 && <span style={{ display: 'flex', alignItems: 'center', gap: 3, marginLeft: 'auto', flexShrink: 0 }}><MessageCircle size={12} />{counts[c.id]}</span>}
                </div>
              </button>
            )
          })}
        </div>
      )}

      {form && <ChallengeForm initial={form.id ? form : null} members={members} isAdmin={isAdmin} userId={user.id} onSave={save} onClose={() => setForm(null)} />}
      {opened && !form && <ChallengeDetail key={opened.id} challenge={opened} members={members} isAdmin={isAdmin} userId={user.id} onClose={() => setOpenId(null)} onChanged={load} onEdit={c => setForm(c)} />}
    </div>
  )
}
