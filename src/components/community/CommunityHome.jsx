import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { MessageCircle, CalendarDays, HandHeart, Video, Library, Network, HelpCircle, Shield, Flag, ChevronRight, BookOpen } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../hooks/useAuth'
import { useT } from '../../i18n'
import { nextStudyDate, isStudyLive } from '../../lib/studySchedule'
import CommunityChains from '../prayer/me/CommunityChains'
import { useRefreshTick } from '../../lib/pullRefresh'

const ICONS = { chat: MessageCircle, events: CalendarDays, prayers: HandHeart, rooms: Video, studies: BookOpen, documents: Library, groups: Network, questions: HelpCircle, reports: Shield, challenges: Flag }

function fmtDate(d) {
  return d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' }) + ', ' +
    d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
}

function msgPreview(m, t) {
  if (!m) return null
  if (m.type === 'prayer_request') return '🙏 ' + t('Gebetsanliegen')
  if (m.type === 'bible_verse') return '📖 ' + t('Bibelvers')
  if (m.type === 'audio') return t('🎤 Sprachnachricht')
  if (m.type === 'video') return '🎬 ' + t('Videonachricht')
  if (m.type === 'image' || m.type === 'photo') return '📷 ' + t('Foto')
  return m.text || null
}

// Startseite einer Community: Termine oben, darunter Kacheln mit Vorschau.
export default function CommunityHome({ community, conversationId, tabs, upcomingEvents, evNext, prayers, onOpen, focusChain }) {
  const { user } = useAuth()
  const { t } = useT()
  const navigate = useNavigate()
  const [info, setInfo] = useState({ lastMsg: null, unread: 0, rooms: [], docs: null, challenges: null })

  const tick = useRefreshTick()
  useEffect(() => {
    let alive = true
    async function load() {
      const out = {} // nur, was angekommen ist: Scheitert eine Abfrage, bleibt der alte Stand
      const jobs = []
      if (conversationId && user) {
        jobs.push((async () => {
          const [{ data: last, error }, { data: cm }] = await Promise.all([
            supabase.from('messages').select('text, type, created_at, sender_id').eq('conversation_id', conversationId).order('created_at', { ascending: false }).limit(1),
            supabase.from('conversation_members').select('last_read_at').eq('conversation_id', conversationId).eq('user_id', user.id).maybeSingle(),
          ])
          if (error) return
          out.lastMsg = last?.[0] || null
          out.unread = 0
          if (out.lastMsg?.sender_id) {
            if (out.lastMsg.sender_id === user.id) out.lastMsg.senderName = t('Du')
            else {
              const { data: pr } = await supabase.from('profiles').select('full_name, username').eq('id', out.lastMsg.sender_id).maybeSingle()
              out.lastMsg.senderName = (pr?.full_name || pr?.username || '').split(' ')[0]
            }
          }
          if (out.lastMsg && out.lastMsg.sender_id !== user.id && (!cm?.last_read_at || new Date(out.lastMsg.created_at) > new Date(cm.last_read_at))) {
            const q = supabase.from('messages').select('id', { count: 'exact', head: true }).eq('conversation_id', conversationId).neq('sender_id', user.id)
            const { count } = cm?.last_read_at ? await q.gt('created_at', cm.last_read_at) : await q
            out.unread = count || 0
          }
        })())
      }
      jobs.push((async () => {
        const { data, error } = await supabase.from('call_rooms').select('id, name, kind, is_study, schedule_weekday, schedule_time, schedule_tz, starts_at, ends_at, recurrence_freq, recurrence_interval, recurrence_weekdays, recurrence_end_date, recurrence_dates').eq('community_id', community.id).order('created_at', { ascending: false }).limit(50)
        if (!error) out.rooms = data || []
      })())
      {
        jobs.push((async () => {
          const { count, error } = await supabase.from('community_documents').select('id', { count: 'exact', head: true }).eq('community_id', community.id)
          if (!error) out.docs = count ?? 0
        })())
      }
      jobs.push((async () => {
        const { data, error } = await supabase.from('community_challenges').select('id, title, owner_id').eq('community_id', community.id).eq('status', 'open').order('created_at', { ascending: false }).limit(100)
        if (!error) out.challenges = data || []
      })())
      await Promise.all(jobs)
      if (alive) setInfo(prev => ({ ...prev, ...out }))
    }
    load().catch(() => {})
    return () => { alive = false }
  }, [community.id, community.documents_enabled, conversationId, user?.id, tick])

  const now = new Date()
  // Bibelstudien inkl. Wiederholungen (gleiche Terminlogik wie im Bibel-Tab)
  const plainRooms = info.rooms.filter(r => !r.is_study)
  const studies = info.rooms.filter(r => r.is_study)
  const liveStudy = studies.find(r => isStudyLive(r, now))
  const nextStudy = studies.map(r => ({ ...r, next: nextStudyDate(r, now) })).filter(r => r.next).sort((a, b) => a.next - b.next)[0]
  const lastPrayer = prayers?.[0]

  const previews = {
    chat: { text: msgPreview(info.lastMsg, t) ? (info.lastMsg.senderName ? `${info.lastMsg.senderName}: ` : '') + msgPreview(info.lastMsg, t) : t('Noch keine Nachrichten'), badge: info.unread, strong: info.unread > 0 },
    events: { text: upcomingEvents[0] ? upcomingEvents[0].title : t('Keine Termine geplant') },
    prayers: { text: lastPrayer ? lastPrayer.title : t('Noch keine Gebetsanliegen') },
    studies: liveStudy ? { text: '🔴 ' + liveStudy.name + ' – ' + t('läuft jetzt'), strong: true }
      : nextStudy ? { text: nextStudy.name + ' · ' + fmtDate(nextStudy.next) }
      : { text: studies.length ? studies.map(s => s.name).join(', ') : t('Noch kein Bibelstudium') },
    rooms: { text: plainRooms.length ? `${plainRooms.length} ${plainRooms.length === 1 ? t('Raum') : t('Räume')}` : t('Noch keine Räume') },
    challenges: (() => {
      const open = info.challenges
      if (open == null) return { text: '…' }
      if (open.length === 0) return { text: t('Keine offenen Challenges') }
      const mine = open.filter(c => c.owner_id === user?.id)
      const lead = mine[0] ? `${t('Deine')}: ${mine[0].title}` : open[0].title
      return { text: `${open.length} ${t('offen')} · ${lead}`, strong: mine.length > 0 }
    })(),
    documents: { text: info.docs == null ? '…' : info.docs === 0 ? t('Noch keine Dokumente') : `${info.docs} ${info.docs === 1 ? t('Dokument') : t('Dokumente')}` },
  }

  const card = { background: 'var(--color-white)', border: '1px solid var(--color-warm-3)', borderRadius: 16 }

  return (
    <div style={{ flex: 1, overflowY: 'auto', padding: '14px 12px calc(var(--bottom-nav-h, 64px) + 16px)' }}>
      {/* Nächste Termine */}
      <div style={{ ...card, padding: 14, marginBottom: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
          <h4 style={{ fontFamily: 'var(--font-ui)', fontSize: 14, fontWeight: 700, color: 'var(--color-text)', margin: 0 }}>{t('Nächste Termine')}</h4>
          <button onClick={() => onOpen('events')} style={{ border: 'none', background: 'none', color: 'var(--color-accent-dark)', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>{t('Alle')}</button>
        </div>
        {upcomingEvents.length === 0 && !liveStudy && !nextStudy ? (
          <p style={{ fontSize: 13, color: 'var(--color-text-secondary)', margin: 0 }}>{t('Keine Termine geplant')}</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {upcomingEvents.slice(0, 3).map(ev => {
              const d = evNext(ev)
              return (
                <button key={ev.id} onClick={() => onOpen('events')} style={{ display: 'flex', alignItems: 'center', gap: 10, border: 'none', background: 'none', padding: 0, textAlign: 'left', cursor: 'pointer' }}>
                  <span style={{ width: 36, height: 36, borderRadius: 10, background: 'var(--color-accent-light)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><CalendarDays size={16} color="var(--color-accent-dark)" /></span>
                  <span style={{ minWidth: 0 }}>
                    <span style={{ display: 'block', fontSize: 13, fontWeight: 600, color: 'var(--color-text)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{ev.title}</span>
                    <span style={{ display: 'block', fontSize: 12, color: 'var(--color-text-secondary)' }}>{d ? fmtDate(d) : ''}</span>
                  </span>
                </button>
              )
            })}
            {(liveStudy || nextStudy) && (() => {
              const r = liveStudy || nextStudy
              return (
                <button onClick={() => navigate(`/study/${r.id}`)} style={{ display: 'flex', alignItems: 'center', gap: 10, border: 'none', background: 'none', padding: 0, textAlign: 'left', cursor: 'pointer' }}>
                  <span style={{ width: 36, height: 36, borderRadius: 10, background: 'var(--color-accent-light)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><BookOpen size={16} color="var(--color-accent-dark)" /></span>
                  <span style={{ minWidth: 0 }}>
                    <span style={{ display: 'block', fontSize: 13, fontWeight: 600, color: 'var(--color-text)' }}>{r.name}</span>
                    <span style={{ display: 'block', fontSize: 12, color: 'var(--color-text-secondary)' }}>{liveStudy ? t('läuft jetzt') : fmtDate(r.next)}</span>
                  </span>
                </button>
              )
            })()}
          </div>
        )}
      </div>

      <CommunityChains community={community} focusId={focusChain} style={{ marginBottom: 12 }} />

      {/* Kacheln */}
      <div className="tile-grid">
        {tabs.filter(x => x.key !== 'home').map(tab => {
          const Icon = ICONS[tab.key] || tab.icon
          const p = previews[tab.key]
          const badge = tab.key === 'chat' ? info.unread : tab.badge
          return (
            <button key={tab.key} onClick={() => onOpen(tab.key)} style={{ ...card, padding: 12, textAlign: 'left', cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: 8, minHeight: tab.key === 'chat' ? 0 : 104, minWidth: 0 }} className={tab.key === 'chat' ? 'tile-wide' : undefined}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ width: 32, height: 32, borderRadius: 10, background: 'var(--color-accent-light)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><Icon size={16} color="var(--color-accent-dark)" /></span>
                <span style={{ flex: 1, fontFamily: 'var(--font-ui)', fontSize: 14, fontWeight: 700, color: 'var(--color-text)' }}>{tab.label}</span>
                {badge > 0 && <span style={{ minWidth: 20, height: 20, padding: '0 6px', borderRadius: 10, background: 'var(--color-accent)', color: 'var(--color-on-accent)', fontSize: 11, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{badge}</span>}
                <ChevronRight size={14} color="var(--color-text-secondary)" />
              </div>
              {p && (
                <p style={{ margin: 0, fontSize: 12.5, lineHeight: 1.35, color: p.strong ? 'var(--color-text)' : 'var(--color-text-secondary)', fontWeight: p.strong ? 600 : 400, display: '-webkit-box', WebkitLineClamp: tab.key === 'chat' ? 2 : 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{p.text}</p>
              )}
            </button>
          )
        })}
      </div>
    </div>
  )
}
