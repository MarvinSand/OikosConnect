import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { CalendarDays, Plus, Trash2, Pencil, Globe, Users, Share2, Megaphone, Link2, Unlink, ChevronDown } from 'lucide-react'
import { useStudyRsvps } from '../../hooks/useStudyRsvps'
import { useIsAppAdmin } from '../../hooks/useIsAppAdmin'
import StudyShareSheet from './StudyShareSheet'
import { openHighlightComposer } from '../../lib/highlightComposer'
import StudyRsvpButton from './StudyRsvpButton'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../hooks/useAuth'
import { useCommunities } from '../../hooks/useCommunities'
import { useCallSession } from '../../lib/callSession'
import { nextStudyDate, isStudyLive, formatStudyDate } from '../../lib/studySchedule'
import { formatRecurrenceLabel } from '../../lib/recurrence'
import StudyCommunityFields, { sortCommunitiesForStudy } from './StudyCommunityFields'
import { useToast } from '../../context/ToastContext'
import StudyScheduleEditor, { emptySchedule, scheduleInvalid, scheduleToRow, rowToSchedule } from './StudyScheduleEditor'
import { useT } from '../../i18n'
import { useRefresh } from '../../lib/pullRefresh'

// Tab „Bibelstudium“ im Bibel-Tab: Räume mit Terminen (wie Events), Leitung und Raumchat.
// Sichtbarkeit: nur für eine Community oder öffentlich für alle. Auch öffentliche Studien
// können mit einer Community verbunden sein (`community_id`).
// Mit `community` ({ id, name }) = Tab „Bibelstudium“ dieser Community (nur verbundene Studien).
const SELECT = 'id, name, description, community_id, visibility, leader_id, created_by, schedule_weekday, schedule_time, schedule_tz, starts_at, ends_at, recurrence_freq, recurrence_interval, recurrence_weekdays, recurrence_end_date, recurrence_dates, communities(name)'

export default function BibleStudiesPanel({ community = null, isAdmin = false }) {
  const { user } = useAuth()
  const { t, lang } = useT()
  const navigate = useNavigate()
  const session = useCallSession()
  const { showToast } = useToast()
  const { myCommunities } = useCommunities()
  const communityId = community?.id || null
  const rootRef = useRef(null)
  // Neues Studium: in der Community diese, sonst die erste eigene Community vorschlagen
  const emptyForm = () => {
    const cid = communityId || sortCommunitiesForStudy(myCommunities)[0]?.id || ''
    return { name: '', description: '', communityId: cid, visibility: cid ? 'community' : 'public', withDate: true }
  }
  const [studies, setStudies] = useState([])
  const [loaded, setLoaded] = useState(false)
  const [creating, setCreating] = useState(false)
  const [editId, setEditId] = useState(null)
  const [form, setForm] = useState(emptyForm)
  const [sched, setSched] = useState(emptySchedule)
  const [busy, setBusy] = useState(false)
  const { isAppAdmin } = useIsAppAdmin()
  const rsvp = useStudyRsvps(studies)
  const [shareRoom, setShareRoom] = useState(null)
  const share = s => setShareRoom(s)

  const load = useCallback(async () => {
    const q = supabase.from('call_rooms').select(SELECT).eq('is_study', true)
    const { data } = await (communityId ? q.eq('community_id', communityId) : q)
    if (data) setStudies(data)
    setLoaded(true)
  }, [communityId])
  useEffect(() => { load() }, [load])
  useRefresh(load)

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
    scrollTop()
  }
  function scrollTop() {
    if (communityId) rootRef.current?.scrollTo(0, 0)
    else window.scrollTo?.(0, 0)
  }
  const editing = editId ? studies.find(s => s.id === editId) : null
  function closeForm() {
    setCreating(false); setEditId(null)
    setSched(emptySchedule())
  }
  const sec = { fontSize: 12, fontWeight: 700, letterSpacing: .8, textTransform: 'uppercase', color: 'var(--color-text-tertiary)', margin: '6px 2px 0' }
  const isLive = s => isStudyLive(s) || (presence[s.id] || []).length > 0
  const liveList = sorted.filter(isLive)
  const upcoming = sorted.filter(s => !isLive(s))
  const PALETTE = ['#F4B6C8', '#B8E0C0', '#BFD3F5', '#F6D9A8', '#CDB8F0']
  const chip = { display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11, fontWeight: 600, padding: '3px 8px', borderRadius: 999 }
  // „Öffentlich · Hauskreis“; in der Community selbst reicht die Sichtbarkeit
  const whereOf = s => {
    if (communityId) return s.visibility === 'public' ? t('Öffentlich') : t('Nur Community')
    return s.visibility === 'public' ? [t('Öffentlich'), s.communities?.name].filter(Boolean).join(' · ') : s.communities?.name
  }
  const canEdit = s => s.leader_id === user?.id || s.created_by === user?.id

  function renderCard(s, hero) {
    const live = isLive(s)
    const inRoom = session.roomId === s.id && session.status !== 'idle'
    const people = presence[s.id] || []
    const where = whereOf(s)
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
        <button aria-label={t('Löschen')} onClick={() => remove(s)} style={iconBtn}><Trash2 size={16} /></button>
        </>}
        {/* Community-Admins: fremde öffentliche Studien trennen, reine Community-Studien löschen */}
        {communityId && isAdmin && !canEdit(s) && (s.visibility === 'public'
          ? <button aria-label={t('Von der Community trennen')} title={t('Von der Community trennen')} onClick={() => unlink(s)} style={iconBtn}><Unlink size={16} /></button>
          : <button aria-label={t('Löschen')} onClick={() => remove(s)} style={iconBtn}><Trash2 size={16} /></button>)}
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
          <div onClick={() => navigate(`/study/${s.id}`)} style={{ fontFamily: 'var(--font-ui)', fontWeight: 700, fontSize: 20, lineHeight: 1.2, color: 'var(--color-text)', cursor: 'pointer' }}>{s.name}</div>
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
        <div style={{ width: 46, height: 46, borderRadius: 14, background: 'rgba(58,95,138,.22)', color: 'var(--color-accent-dark)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><CalendarDays size={22} /></div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--color-accent-dark)' }}>{when}</div>
          <div style={{ fontFamily: 'var(--font-ui)', fontWeight: 600, fontSize: 15, color: 'var(--color-text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.name}</div>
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
    if (!form.name.trim() || busy) return
    const linkedId = form.communityId || null
    const visibility = linkedId ? form.visibility : 'public'
    if (form.withDate && scheduleInvalid(sched)) return
    setBusy(true)
    if (editId) {
      const clear = { starts_at: null, ends_at: null, recurrence_freq: null, recurrence_interval: null, recurrence_weekdays: null, recurrence_end_date: null, recurrence_dates: null, schedule_weekday: null, schedule_time: null }
      const { error: err } = await supabase.from('call_rooms').update({
        community_id: linkedId, visibility, name: form.name.trim().slice(0, 60),
        description: form.description.trim() || null,
        ...(form.withDate ? { ...clear, ...scheduleToRow(sched) } : clear),
      }).eq('id', editId)
      setBusy(false)
      if (err) { showToast(t('Speichern fehlgeschlagen'), 'error'); return }
      closeForm(); load()
      return
    }
    const { error } = await supabase.from('call_rooms').insert({
      community_id: linkedId, visibility, name: form.name.trim().slice(0, 60), kind: 'video', created_by: user.id,
      is_study: true, leader_id: user.id, description: form.description.trim() || null,
      ...(form.withDate ? scheduleToRow(sched) : {}),
    })
    setBusy(false)
    if (error) { showToast(t('Speichern fehlgeschlagen'), 'error'); return }
    closeForm(); load()
  }
  async function remove(s) {
    if (!window.confirm(t('Bibelstudium „{name}“ mit Chat und Dokumenten löschen?', { name: s.name }))) return
    const { data, error } = await supabase.from('call_rooms').delete().eq('id', s.id).select('id')
    if (error || !data?.length) showToast(t('Löschen fehlgeschlagen'), 'error')
    load()
  }
  async function unlink(s) {
    if (!window.confirm(t('„{name}“ von dieser Community trennen? Das Bibelstudium selbst bleibt bestehen.', { name: s.name }))) return
    const { error } = await supabase.rpc('unlink_study_community', { p_room: s.id })
    if (error) showToast(t('Speichern fehlgeschlagen'), 'error')
    load()
  }

  // Eigene, noch nicht mit dieser Community verbundene Studien zum Verbinden anbieten
  const [linkable, setLinkable] = useState([])
  const [linkOpen, setLinkOpen] = useState(false)
  useEffect(() => {
    if (!communityId || !user?.id) return
    let alive = true
    supabase.from('call_rooms').select('id, name, visibility, community_id, communities(name)').eq('is_study', true)
      .or(`leader_id.eq.${user.id},created_by.eq.${user.id},leader_ids.cs.{${user.id}}`)
      .then(({ data }) => { if (alive) setLinkable((data || []).filter(x => x.community_id !== communityId)) })
    return () => { alive = false }
  }, [communityId, user?.id, studies])
  async function link(s) {
    if (busy) return
    setBusy(true)
    const { data, error } = await supabase.from('call_rooms').update({ community_id: communityId }).eq('id', s.id).select('id')
    setBusy(false)
    if (error || !data?.length) { showToast(t('Speichern fehlgeschlagen'), 'error'); return }
    showToast(t('Mit Community verbunden ✓'))
    setLinkOpen(false)
    load()
  }

  const field = { padding: '10px 12px', borderRadius: 12, border: '1px solid var(--color-border)', background: 'var(--color-bg)', color: 'var(--color-text)', fontSize: 16, width: '100%' }
  const card = { background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 16, padding: 14 }

  return (
    <div ref={rootRef} style={communityId
      ? { flex: 1, minHeight: 0, overflowY: 'auto', padding: '14px 12px calc(var(--bottom-nav-h, 64px) + 16px)', display: 'flex', flexDirection: 'column', gap: 12 }
      : { padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
      {!creating && (
        <button onClick={() => { setEditId(null); setForm(emptyForm()); setCreating(true) }} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, padding: '12px', borderRadius: 14, border: 'none', cursor: 'pointer', background: 'var(--color-accent)', color: 'var(--color-on-accent)', fontWeight: 600 }}>
          <Plus size={18} /> {t('Bibelstudium erstellen')}
        </button>
      )}
      {!creating && linkable.length > 0 && (
        <div style={{ ...card, padding: 0, overflow: 'hidden', flexShrink: 0 }}>
          <button onClick={() => setLinkOpen(o => !o)} aria-expanded={linkOpen} style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '12px 14px', border: 'none', background: 'none', cursor: 'pointer', color: 'var(--color-text)', fontSize: 14, fontWeight: 600, textAlign: 'left' }}>
            <Link2 size={18} color="var(--color-accent-dark)" />
            <span style={{ flex: 1 }}>{t('Bestehendes Bibelstudium verbinden')}</span>
            <ChevronDown size={18} color="var(--color-text-tertiary)" style={{ transform: linkOpen ? 'rotate(180deg)' : 'none', transition: 'transform .2s' }} />
          </button>
          {linkOpen && linkable.map(s => (
            <div key={s.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', borderTop: '1px solid var(--color-border)' }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontFamily: 'var(--font-ui)', fontWeight: 600, fontSize: 15, color: 'var(--color-text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.name}</div>
                <div style={{ fontSize: 12, color: 'var(--color-text-tertiary)' }}>
                  {s.visibility === 'public' ? t('Öffentlich') : t('Nur Community')}{s.community_id ? ` · ${t('bisher verbunden mit {name}', { name: s.communities?.name || t('einer anderen Community') })}` : ''}
                </div>
              </div>
              <button disabled={busy} onClick={() => link(s)} style={{ flexShrink: 0, padding: '8px 14px', borderRadius: 999, border: 'none', cursor: 'pointer', background: 'var(--color-accent)', color: 'var(--color-on-accent)', fontWeight: 600, fontSize: 13 }}>{t('Verbinden')}</button>
            </div>
          ))}
        </div>
      )}
      {creating && (
        <form onSubmit={create} style={{ ...card, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <input style={field} value={form.name} maxLength={60} placeholder={t('Name, z. B. Montags-Bibelstunde')} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} />
          <textarea style={{ ...field, minHeight: 60 }} value={form.description} maxLength={300} placeholder={t('Worum geht es? (optional)')} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} />
          <StudyCommunityFields
            value={{ communityId: form.communityId, visibility: form.visibility }}
            onChange={v => setForm(f => ({ ...f, ...v }))}
            current={editing?.community_id ? { id: editing.community_id, name: editing.communities?.name } : community}
          />
          <label style={{ display: 'flex', gap: 8, alignItems: 'center', color: 'var(--color-text)' }}>
            <input type="checkbox" checked={form.withDate} onChange={e => setForm(f => ({ ...f, withDate: e.target.checked }))} /> {t('Mit Termin')}
          </label>
          {form.withDate && <StudyScheduleEditor value={sched} onChange={setSched} />}
          <div style={{ fontSize: 12, color: 'var(--color-text-tertiary)' }}>{t('Du bist die Leitung und steuerst die Bibelstelle für alle.')}</div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" onClick={closeForm} style={{ flex: 1, padding: 10, borderRadius: 12, border: '1px solid var(--color-border)', background: 'none', color: 'var(--color-text)', cursor: 'pointer' }}>{t('Abbrechen')}</button>
            <button type="submit" disabled={!form.name.trim() || busy || (form.withDate && scheduleInvalid(sched))} style={{ flex: 1, padding: 10, borderRadius: 12, border: 'none', background: 'var(--color-accent)', color: 'var(--color-on-accent)', cursor: 'pointer', opacity: form.name.trim() && !(form.withDate && scheduleInvalid(sched)) ? 1 : .5 }}>{editId ? t('Speichern') : t('Erstellen')}</button>
          </div>
        </form>
      )}

      {loaded && sorted.length === 0 && (
        <div style={{ textAlign: 'center', padding: 32, color: 'var(--color-text-tertiary)' }}>
          {communityId ? t('Noch kein Bibelstudium in dieser Community. Erstelle das erste!') : t('Noch keine Bibelstudien. Erstelle das erste!')}
        </div>
      )}

      {liveList.length > 0 && <div style={sec}>{t('Jetzt live')}</div>}
      {liveList.map(s => renderCard(s, true))}
      {upcoming.length > 0 && <div style={sec}>{t('Demnächst')}</div>}
      {upcoming.map(s => renderCard(s, false))}
      {shareRoom && <StudyShareSheet room={shareRoom} onClose={() => setShareRoom(null)} />}
    </div>
  )
}
