import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { CalendarDays, Plus, Trash2, Pencil, Globe, Users, Share2, Megaphone } from 'lucide-react'
import { useStudyRsvps } from '../../hooks/useStudyRsvps'
import { useIsAppAdmin } from '../../hooks/useIsAppAdmin'
import { shareStudy } from '../../lib/studyLinks'
import { openHighlightComposer } from '../../lib/highlightComposer'
import { useToast } from '../../context/ToastContext'
import StudyRsvpButton from './StudyRsvpButton'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../hooks/useAuth'
import { useCommunities } from '../../hooks/useCommunities'
import { useCallSession } from '../../lib/callSession'
import { nextStudyDate, isStudyLive, formatStudyDate } from '../../lib/studySchedule'
import { formatRecurrenceLabel } from '../../lib/recurrence'
import StudyScheduleEditor, { emptySchedule, scheduleInvalid, scheduleToRow, rowToSchedule } from './StudyScheduleEditor'
import { useT } from '../../i18n'

// Tab „Bibelstudium“ im Bibel-Tab: Räume mit Terminen (wie Events), Leitung und Raumchat.
// Sichtbarkeit: nur für eine Community oder öffentlich für alle.
const SELECT = 'id, name, description, community_id, visibility, leader_id, created_by, schedule_weekday, schedule_time, schedule_tz, starts_at, ends_at, recurrence_freq, recurrence_interval, recurrence_weekdays, recurrence_end_date, recurrence_dates, communities(name)'

export default function BibleStudiesPanel() {
  const { user } = useAuth()
  const { t, lang } = useT()
  const navigate = useNavigate()
  const session = useCallSession()
  const { myCommunities } = useCommunities()
  const [studies, setStudies] = useState([])
  const [loaded, setLoaded] = useState(false)
  const [creating, setCreating] = useState(false)
  const [editId, setEditId] = useState(null)
  const [form, setForm] = useState({ name: '', description: '', communityId: '', visibility: 'community', withDate: true })
  const [sched, setSched] = useState(emptySchedule)
  const [busy, setBusy] = useState(false)
  const { isAppAdmin } = useIsAppAdmin()
  const { showToast } = useToast()
  const rsvp = useStudyRsvps(studies)
  async function share(s) {
    const r = await shareStudy(s, t('Komm zum Bibelstudium auf Oikos Connect'))
    if (r === 'copied') showToast(t('Link kopiert'))
  }

  const load = useCallback(async () => {
    const { data } = await supabase.from('call_rooms').select(SELECT).eq('is_study', true)
    if (data) setStudies(data)
    setLoaded(true)
  }, [])
  useEffect(() => { load() }, [load])

  // Anwesenheit (wer ist gerade im Raum) – alle 20 s, nur bei sichtbarem Tab
  const [presence, setPresence] = useState({})
  const idsKey = studies.map(x => x.id).join(',')
  useEffect(() => {
    if (!idsKey) return
    let stop = false
    const poll = async () => {
      if (document.hidden) return
      const { data } = await supabase.functions.invoke('livekit-token', { body: { rooms: idsKey.split(',') } })
      if (!stop && data?.presence) setPresence(data.presence)
    }
    poll()
    const iv = setInterval(poll, 20000)
    return () => { stop = true; clearInterval(iv) }
  }, [idsKey])

  const sorted = useMemo(() => {
    const now = new Date()
    return studies.map(s => ({ ...s, next: nextStudyDate(s, now) }))
      .sort((a, b) => (a.next?.getTime() ?? Infinity) - (b.next?.getTime() ?? Infinity))
  }, [studies])

  function startEdit(s) {
    setEditId(s.id)
    setForm({ name: s.name, description: s.description || '', communityId: s.community_id || '', visibility: s.visibility === 'public' ? 'public' : 'community', withDate: !!s.starts_at })
    setSched(rowToSchedule(s))
    setCreating(true)
    window.scrollTo?.(0, 0)
  }
  function closeForm() {
    setCreating(false); setEditId(null)
    setForm({ name: '', description: '', communityId: '', visibility: 'community', withDate: true }); setSched(emptySchedule())
  }
  const sec = { fontSize: 12, fontWeight: 700, letterSpacing: .8, textTransform: 'uppercase', color: 'var(--color-text-tertiary)', margin: '6px 2px 0' }
  const isLive = s => isStudyLive(s) || (presence[s.id] || []).length > 0
  const liveList = sorted.filter(isLive)
  const upcoming = sorted.filter(s => !isLive(s))
  const PALETTE = ['#F4B6C8', '#B8E0C0', '#BFD3F5', '#F6D9A8', '#CDB8F0']
  const chip = { display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11, fontWeight: 600, padding: '3px 8px', borderRadius: 999 }
  const canEdit = s => s.leader_id === user?.id || s.created_by === user?.id

  function renderCard(s, hero) {
    const live = isLive(s)
    const inRoom = session.roomId === s.id && session.status !== 'idle'
    const people = presence[s.id] || []
    const where = s.visibility === 'public' ? t('Öffentlich') : s.communities?.name
    const when = s.next ? formatStudyDate(s.next, lang) : t('Kein fester Termin')
    const iconBtn = { background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-text-tertiary)', padding: 4 }
    const actions = (
      <div style={{ display: 'flex', gap: 2, flexShrink: 0 }}>
        <button aria-label={t('Teilen')} onClick={() => share(s)} style={iconBtn}><Share2 size={16} /></button>
        {isAppAdmin && s.visibility === 'public' && (
          <button aria-label={t('In Aktuelles anzeigen (Moderation)')} onClick={() => openHighlightComposer({ kind: 'study', refId: s.id, label: s.name })} style={iconBtn}><Megaphone size={16} /></button>
        )}
        {canEdit(s) && <>
        <button aria-label={t('Bearbeiten')} onClick={() => startEdit(s)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-text-tertiary)', padding: 4 }}><Pencil size={16} /></button>
        <button aria-label={t('Löschen')} onClick={() => remove(s.id)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-text-tertiary)', padding: 4 }}><Trash2 size={16} /></button>
        </>}
      </div>
    )
    const going = s.next && !live && <StudyRsvpButton compact going={rsvp.mine(s)} count={rsvp.count(s)} onToggle={() => rsvp.toggle(s)} />
    if (hero) {
      return (
        <div key={s.id} style={{ ...card, borderRadius: 20, padding: 16, border: '1px solid #3A5F8A', background: 'linear-gradient(160deg, rgba(58,95,138,.28), var(--color-surface) 70%)', boxShadow: '0 0 0 1px rgba(58,95,138,.25), 0 8px 24px rgba(0,0,0,.18)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 10 }}>
            <span style={{ ...chip, background: 'rgba(214,69,69,.18)', color: '#E65A5A' }}><span style={{ width: 6, height: 6, borderRadius: '50%', background: '#E65A5A' }} />LIVE</span>
            <span style={{ ...chip, background: 'var(--color-bg-secondary)', color: 'var(--color-text-secondary)' }}>{s.visibility === 'public' ? <Globe size={11} /> : <Users size={11} />}{where}</span>
            <span style={{ flex: 1 }} />{actions}
          </div>
          <div onClick={() => navigate(`/study/${s.id}`)} style={{ fontFamily: 'Lora, serif', fontWeight: 700, fontSize: 20, lineHeight: 1.2, color: 'var(--color-text)', cursor: 'pointer' }}>{s.name}</div>
          {s.description && <div style={{ fontSize: 13, color: 'var(--color-text-secondary)', marginTop: 4 }}>{s.description}</div>}
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', minWidth: 0, flex: 1 }}>
              {people.slice(0, 5).map((p, i) => (
                <div key={p.identity} title={p.name} style={{ width: 32, height: 32, borderRadius: '50%', marginLeft: i ? -8 : 0, border: '2px solid var(--color-surface)', overflow: 'hidden', background: PALETTE[i % PALETTE.length], color: '#222', fontWeight: 700, fontSize: 13, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  {p.avatar ? <img src={p.avatar} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : (p.name || '?').trim().charAt(0).toUpperCase()}
                </div>
              ))}
              {people.length > 5 && <span style={{ fontSize: 12, color: 'var(--color-text-secondary)', marginLeft: 6 }}>+{people.length - 5}</span>}
              {people.length > 0 && <span style={{ fontSize: 12, color: 'var(--color-text-secondary)', marginLeft: 8, whiteSpace: 'nowrap' }}>{people.length} {t('im Raum')}</span>}
            </div>
            <button onClick={() => navigate(`/call/${s.id}`)} style={{ padding: '10px 18px', borderRadius: 999, border: 'none', cursor: 'pointer', background: '#5BC0F8', color: '#06223A', fontWeight: 700, fontSize: 14, flexShrink: 0 }}>
              {inRoom ? t('Zum Raum') : t('Beitreten')}
            </button>
          </div>
        </div>
      )
    }
    return (
      <div key={s.id} onClick={() => navigate(`/study/${s.id}`)} style={{ ...card, display: 'flex', alignItems: 'center', gap: 12, padding: 12, cursor: 'pointer' }}>
        <div style={{ width: 46, height: 46, borderRadius: 14, background: 'rgba(58,95,138,.22)', color: '#5BC0F8', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><CalendarDays size={22} /></div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: '#5BC0F8' }}>{when}</div>
          <div style={{ fontFamily: 'Lora, serif', fontWeight: 600, fontSize: 15, color: 'var(--color-text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.name}</div>
          <div style={{ fontSize: 12, color: 'var(--color-text-tertiary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {s.description || where}{s.description ? ` · ${where}` : ''}{formatRecurrenceLabel(s) ? ` · ${formatRecurrenceLabel(s)}` : ''}
          </div>
          {going && <div style={{ marginTop: 6 }}>{going}</div>}
        </div>
        <span onClick={e => e.stopPropagation()}>{actions}</span>
      </div>
    )
  }

  async function create(e) {
    e.preventDefault()
    const isPublic = form.visibility === 'public' || myCommunities.length === 0
    const communityId = isPublic ? null : (form.communityId || myCommunities[0]?.id)
    if (!form.name.trim() || (!isPublic && !communityId) || busy) return
    if (form.withDate && scheduleInvalid(sched)) return
    setBusy(true)
    if (editId) {
      const clear = { starts_at: null, ends_at: null, recurrence_freq: null, recurrence_interval: null, recurrence_weekdays: null, recurrence_end_date: null, recurrence_dates: null, schedule_weekday: null, schedule_time: null }
      const { error: err } = await supabase.from('call_rooms').update({
        community_id: communityId, visibility: isPublic ? 'public' : 'community', name: form.name.trim().slice(0, 60),
        description: form.description.trim() || null,
        ...(form.withDate ? { ...clear, ...scheduleToRow(sched) } : clear),
      }).eq('id', editId)
      setBusy(false)
      if (!err) { closeForm(); load() }
      return
    }
    const { error } = await supabase.from('call_rooms').insert({
      community_id: communityId, visibility: isPublic ? 'public' : 'community', name: form.name.trim().slice(0, 60), kind: 'video', created_by: user.id,
      is_study: true, leader_id: user.id, description: form.description.trim() || null,
      ...(form.withDate ? scheduleToRow(sched) : {}),
    })
    setBusy(false)
    if (!error) { closeForm(); load() }
  }
  async function remove(id) {
    await supabase.from('call_rooms').delete().eq('id', id)
    load()
  }

  const field = { padding: '10px 12px', borderRadius: 12, border: '1px solid var(--color-border)', background: 'var(--color-bg)', color: 'var(--color-text)', fontSize: 16, width: '100%' }
  const card = { background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 16, padding: 14 }

  return (
    <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
      {!creating && (
        <button onClick={() => { setEditId(null); setCreating(true) }} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, padding: '12px', borderRadius: 14, border: 'none', cursor: 'pointer', background: '#3A5F8A', color: '#fff', fontWeight: 600 }}>
          <Plus size={18} /> {t('Bibelstudium erstellen')}
        </button>
      )}
      {creating && (
        <form onSubmit={create} style={{ ...card, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <input style={field} value={form.name} maxLength={60} placeholder={t('Name, z. B. Montags-Bibelstunde')} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} />
          <textarea style={{ ...field, minHeight: 60 }} value={form.description} maxLength={300} placeholder={t('Worum geht es? (optional)')} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} />
          <div style={{ display: 'flex', gap: 6 }}>
            {[['community', t('Nur Community'), Users], ['public', t('Öffentlich für alle'), Globe]].map(([k, label, Icon]) => {
              const disabled = k === 'community' && myCommunities.length === 0
              const on = (myCommunities.length === 0 ? 'public' : form.visibility) === k
              return (
                <button key={k} type="button" disabled={disabled} onClick={() => setForm(f => ({ ...f, visibility: k }))} style={{
                  flex: 1, padding: '10px 6px', borderRadius: 12, cursor: disabled ? 'default' : 'pointer', opacity: disabled ? .4 : 1,
                  border: `1.5px solid ${on ? 'var(--color-accent)' : 'var(--color-border)'}`, background: on ? 'var(--color-accent)' : 'var(--color-bg)',
                  color: on ? '#fff' : 'var(--color-text)', fontSize: 13, fontWeight: on ? 700 : 500, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
                }}><Icon size={15} /> {label}</button>
              )
            })}
          </div>
          <div style={{ fontSize: 12, color: 'var(--color-text-tertiary)' }}>
            {form.visibility === 'public' || myCommunities.length === 0
              ? t('Jeder in Oikos kann beitreten – auch ohne Community.') : t('Nur Mitglieder der gewählten Community sehen und betreten das Bibelstudium.')}
          </div>
          {form.visibility === 'community' && myCommunities.length > 0 && (
            <select style={field} value={form.communityId || myCommunities[0]?.id || ''} onChange={e => setForm(f => ({ ...f, communityId: e.target.value }))}>
              {myCommunities.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          )}
          <label style={{ display: 'flex', gap: 8, alignItems: 'center', color: 'var(--color-text)' }}>
            <input type="checkbox" checked={form.withDate} onChange={e => setForm(f => ({ ...f, withDate: e.target.checked }))} /> {t('Mit Termin')}
          </label>
          {form.withDate && <StudyScheduleEditor value={sched} onChange={setSched} />}
          <div style={{ fontSize: 12, color: 'var(--color-text-tertiary)' }}>{t('Du bist die Leitung und steuerst die Bibelstelle für alle.')}</div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" onClick={closeForm} style={{ flex: 1, padding: 10, borderRadius: 12, border: '1px solid var(--color-border)', background: 'none', color: 'var(--color-text)', cursor: 'pointer' }}>{t('Abbrechen')}</button>
            <button type="submit" disabled={!form.name.trim() || busy || (form.withDate && scheduleInvalid(sched))} style={{ flex: 1, padding: 10, borderRadius: 12, border: 'none', background: '#3A5F8A', color: '#fff', cursor: 'pointer', opacity: form.name.trim() && !(form.withDate && scheduleInvalid(sched)) ? 1 : .5 }}>{editId ? t('Speichern') : t('Erstellen')}</button>
          </div>
        </form>
      )}

      {loaded && sorted.length === 0 && (
        <div style={{ textAlign: 'center', padding: 32, color: 'var(--color-text-tertiary)' }}>
          {t('Noch keine Bibelstudien. Erstelle das erste!')}
        </div>
      )}

      {liveList.length > 0 && <div style={sec}>{t('Jetzt live')}</div>}
      {liveList.map(s => renderCard(s, true))}
      {upcoming.length > 0 && <div style={sec}>{t('Demnächst')}</div>}
      {upcoming.map(s => renderCard(s, false))}
    </div>
  )
}
