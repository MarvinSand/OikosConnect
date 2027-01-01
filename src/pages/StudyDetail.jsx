import { useCallback, useEffect, useMemo, useState, lazy, Suspense } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Share2, Globe, Users, CalendarDays, MessageCircle, Flag, ScrollText, FolderOpen, LayoutGrid, ChevronRight, BookOpen, Video, Link2 } from 'lucide-react'
import NotFoundState from '../components/common/NotFoundState'
import PageHeader from '../components/layout/PageHeader'
import CommunityTabs from '../components/community/CommunityTabs'
import ChallengesPanel from '../components/community/ChallengesPanel'
import StudyLogPanel, { useStudyLog, passageLabel } from '../components/bible/StudyLogPanel'
import { supabase } from '../lib/supabase'
import { useAuth } from '../hooks/useAuth'
import { nextStudyDate, isStudyLive, formatStudyDate } from '../lib/studySchedule'
import { formatRecurrenceLabel } from '../lib/recurrence'
import StudyCommunitySheet from '../components/bible/StudyCommunitySheet'
import StudyShareSheet from '../components/bible/StudyShareSheet'
import { buildBibleLink } from '../lib/bibleLink'
import { useStudyRsvps } from '../hooks/useStudyRsvps'
import StudyRsvpButton from '../components/bible/StudyRsvpButton'
import { useT } from '../i18n'
import { loadFailed, useRefresh } from '../lib/pullRefresh'

const DocumentsPanel = lazy(() => import('../components/community/documents/DocumentsPanel'))
const ChatPanel = lazy(() => import('./ConversationView'))
const card = { background: 'var(--color-white)', border: '1px solid var(--color-warm-3)', borderRadius: 16 }

function msgPreview(m, t) {
  if (!m) return null
  if (m.is_deleted) return t('(Nachricht gelöscht)')
  if (m.type === 'prayer_request') return '🙏 ' + t('Gebetsanliegen')
  if (m.type === 'bible_verse') return '📖 ' + t('Bibelvers')
  if (m.type === 'audio') return t('🎤 Sprachnachricht')
  if (m.type === 'video') return '🎬 ' + t('Videonachricht')
  if (m.type === 'photo') return '📷 ' + t('Foto')
  if (m.type === 'file') return '📎 ' + t('Dokument')
  return m.text || null
}

// /study/:roomId – Übersicht eines Bibelstudiums: Infos, Chat, Challenges, Meetings.
export default function StudyDetail() {
  const { roomId } = useParams()
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const { user } = useAuth()
  const { t, lang } = useT()
  const [room, setRoom] = useState(undefined)
  const [convId, setConvId] = useState(null)
  const [members, setMembers] = useState([])
  const [chatInfo, setChatInfo] = useState({ last: null, unread: 0 })
  const [openChallenges, setOpenChallenges] = useState(null)
  const [docCount, setDocCount] = useState(null)
  // Unbekannte Reiter (alter Link) → Übersicht statt leerer Seite
  const rawTab = params.get('tab') === 'documents' ? 'docs' : params.get('tab')
  const tab = ['chat', 'challenges', 'docs', 'meetings'].includes(rawTab) ? rawTab : 'home'
  const setTab = k => setParams(k === 'home' ? {} : { tab: k }, { replace: true })
  const log = useStudyLog(roomId)

  const loadRoom = useCallback(() => (
    supabase.from('call_rooms').select('*, communities(name)').eq('id', roomId).eq('is_study', true).maybeSingle()
      .then(({ data, error }) => { if (!loadFailed(error)) setRoom(data || null) })
  ), [roomId])
  useEffect(() => { loadRoom() }, [loadRoom])
  useRefresh(loadRoom) // Chat, Challenges und Dokumente folgen dem neuen `room`
  const rsvp = useStudyRsvps(room ? [room] : [])

  // Gruppenchat anlegen/holen (Beitritt für Ungelesen-Zähler) + Mitglieder
  const loadChat = useCallback(async () => {
    if (!room) return
    const { data: id } = await supabase.rpc('get_or_create_study_chat', { p_room: room.id })
    if (!id) return
    setConvId(id)
    const [{ data: last }, { data: cm }, { data: mem }] = await Promise.all([
      supabase.from('messages').select('text, type, is_deleted, created_at, sender_id').eq('conversation_id', id).order('created_at', { ascending: false }).limit(1),
      supabase.from('conversation_members').select('last_read_at').eq('conversation_id', id).eq('user_id', user.id).maybeSingle(),
      supabase.from('conversation_members').select('user_id').eq('conversation_id', id),
    ])
    const lastMsg = last?.[0] || null
    let unread = 0
    if (lastMsg && lastMsg.sender_id !== user.id && (!cm?.last_read_at || new Date(lastMsg.created_at) > new Date(cm.last_read_at))) {
      const q = supabase.from('messages').select('id', { count: 'exact', head: true }).eq('conversation_id', id).neq('sender_id', user.id)
      const { count } = cm?.last_read_at ? await q.gt('created_at', cm.last_read_at) : await q
      unread = count || 0
    }
    if (lastMsg?.sender_id) {
      if (lastMsg.sender_id === user.id) lastMsg.senderName = t('Du')
      else {
        const { data: pr } = await supabase.from('profiles').select('full_name, username').eq('id', lastMsg.sender_id).maybeSingle()
        lastMsg.senderName = (pr?.full_name || pr?.username || '').split(' ')[0]
      }
    }
    setChatInfo({ last: lastMsg, unread })
    const ids = [...new Set([...(mem || []).map(m => m.user_id), room.leader_id, room.created_by, ...(room.leader_ids || [])].filter(Boolean))]
    const { data: profs } = await supabase.from('profiles').select('id, full_name, username, avatar_url').in('id', ids)
    setMembers((profs || []).map(p => ({ user_id: p.id, profile: p })))
  }, [room, user.id, t])
  useEffect(() => { loadChat() }, [loadChat, tab === 'home'])

  const loadChallenges = useCallback(async () => {
    if (!room) return
    const { data } = await supabase.from('community_challenges').select('id, title, owner_id').eq('call_room_id', room.id).eq('status', 'open').order('created_at', { ascending: false }).limit(100)
    setOpenChallenges(data || [])
  }, [room])
  useEffect(() => { loadChallenges() }, [loadChallenges, tab === 'home'])

  useEffect(() => {
    if (!room) return
    supabase.from('community_documents').select('id', { count: 'exact', head: true }).eq('call_room_id', room.id).then(({ count }) => setDocCount(count || 0))
  }, [room, tab === 'home', tab === 'docs'])

  const isManager = !!room && (room.created_by === user.id || room.leader_id === user.id || (room.leader_ids || []).includes(user.id))
  const next = room ? nextStudyDate(room) : null
  const live = room ? isStudyLive(room) : false

  const [sharing, setSharing] = useState(false)
  const share = () => setSharing(true)
  const [linking, setLinking] = useState(false)
  const visLabel = room?.visibility === 'public' ? t('Öffentlich') : t('Nur Community')

  const tabs = [
    { key: 'home', label: t('Übersicht'), icon: LayoutGrid },
    { key: 'chat', label: t('Chat'), icon: MessageCircle, badge: tab === 'chat' ? 0 : chatInfo.unread },
    { key: 'challenges', label: t('Challenges'), icon: Flag },
    { key: 'docs', label: t('Dokumente'), icon: FolderOpen },
    { key: 'meetings', label: t('Meetings'), icon: ScrollText },
  ]
  const passages = useMemo(() => (log.entries || []).filter(e => e.kind === 'passage'), [log.entries])
  const lastNote = useMemo(() => (log.entries || []).find(e => e.kind === 'note'), [log.entries])

  const tiles = room && [
    { key: 'chat', Icon: MessageCircle, label: t('Chat'), wide: true, badge: chatInfo.unread,
      text: msgPreview(chatInfo.last, t) ? (chatInfo.last.senderName ? `${chatInfo.last.senderName}: ` : '') + msgPreview(chatInfo.last, t) : t('Noch keine Nachrichten'), strong: chatInfo.unread > 0 },
    { key: 'challenges', Icon: Flag, label: t('Challenges'),
      text: openChallenges == null ? '…' : openChallenges.length === 0 ? t('Keine offenen Challenges') : `${openChallenges.length} ${t('offen')} · ${openChallenges.find(c => c.owner_id === user.id) ? t('Deine') + ': ' : ''}${(openChallenges.find(c => c.owner_id === user.id) || openChallenges[0]).title}`,
      strong: !!openChallenges?.some(c => c.owner_id === user.id) },
    { key: 'docs', Icon: FolderOpen, label: t('Dokumente'), text: docCount == null ? '…' : docCount === 0 ? t('Noch keine Dokumente') : `${docCount} ${docCount === 1 ? t('Dokument') : t('Dokumente')}` },
    { key: 'meetings', Icon: ScrollText, label: t('Meetings'),
      text: passages[0] ? `${passageLabel(passages[0].passage, lang)}${passages.length > 1 ? ` · +${passages.length - 1}` : ''}` : lastNote ? lastNote.body : t('Noch nichts festgehalten') },
  ]

  if (room === null) return <NotFoundState title={t('Bibelstudium')} text={t('Bibelstudium nicht gefunden')} />

  return (
    <div className="flex flex-col bg-bg page-col" style={{ height: '100%', paddingBottom: 'var(--bottom-nav-h, 64px)' }}>
      <PageHeader title={room?.name || t('Bibelstudium')} subtitle={room ? (room.communities?.name || visLabel) : undefined} right={room && (
        <button onClick={share} aria-label={t('Teilen')} style={{ width: 40, height: 40, border: 'none', background: 'none', cursor: 'pointer', color: 'var(--color-text)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Share2 size={19} /></button>
      )} />
      {room === undefined && <p style={{ padding: 16, color: 'var(--color-text-tertiary)' }}>{t('Lade…')}</p>}
      {room && (
        <>
          <div style={{ padding: '8px 16px 6px' }}><CommunityTabs tabs={tabs} active={tab} onSelect={setTab} /></div>
          <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
            {tab === 'home' && (
              <div style={{ flex: 1, overflowY: 'auto', padding: '8px 12px 16px' }}>
                <div style={{ ...card, padding: 14, marginBottom: 12 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--color-text-secondary)' }}>
                    {room.visibility === 'public' ? <Globe size={13} /> : <Users size={13} />}
                    {visLabel}
                    {live && <span style={{ marginLeft: 6, color: '#E65A5A', fontWeight: 700 }}>● LIVE</span>}
                  </div>
                  {(room.communities?.name || isManager) && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 10 }}>
                      {room.communities?.name && (
                        <button onClick={() => navigate(`/community/${room.community_id}?tab=studies`)} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, maxWidth: '100%', padding: '7px 12px', borderRadius: 999, border: '1px solid var(--color-warm-3)', background: 'var(--color-accent-light)', color: 'var(--color-accent-dark)', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>
                          <Users size={14} style={{ flexShrink: 0 }} /><span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{room.communities.name}</span><ChevronRight size={14} style={{ flexShrink: 0 }} />
                        </button>
                      )}
                      {isManager && (
                        <button onClick={() => setLinking(true)} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '7px 12px', borderRadius: 999, border: '1px solid var(--color-warm-3)', background: 'none', color: 'var(--color-text-secondary)', fontWeight: 600, fontSize: 13, cursor: 'pointer' }}>
                          <Link2 size={14} />{room.community_id ? t('Verbindung ändern') : t('Mit Community verbinden')}
                        </button>
                      )}
                    </div>
                  )}
                  {room.description && <div style={{ fontSize: 14, color: 'var(--color-text-secondary)', marginTop: 6 }}>{room.description}</div>}
                  <h4 style={{ fontFamily: 'var(--font-ui)', fontSize: 14, fontWeight: 700, color: 'var(--color-text)', margin: '12px 0 4px' }}>{t('Nächster Termin')}</h4>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--color-accent-dark)', fontWeight: 700, fontSize: 14 }}>
                    <CalendarDays size={16} /> {next ? formatStudyDate(next, lang) : t('Kein fester Termin')}
                  </div>
                  {formatRecurrenceLabel(room) && <div style={{ fontSize: 12, color: 'var(--color-text-tertiary)', marginTop: 2 }}>{formatRecurrenceLabel(room)}</div>}
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 14 }}>
                    {next && <StudyRsvpButton going={rsvp.mine(room)} count={rsvp.count(room)} onToggle={() => rsvp.toggle(room)} />}
                    <button onClick={() => navigate(`/call/${room.id}`)} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '10px 18px', borderRadius: 999, border: 'none', cursor: 'pointer', background: '#5BC0F8', color: '#06223A', fontWeight: 700, fontSize: 14 }}><Video size={16} />{t('Beitreten')}</button>
                  </div>
                  {next && <div style={{ fontSize: 12, color: 'var(--color-text-tertiary)', marginTop: 10 }}>{t('Mit Zusage erinnern wir dich kurz vor Beginn (einstellbar in den Benachrichtigungen).')}</div>}
                </div>

                {passages.length > 0 && (
                  <div style={{ ...card, padding: 14, marginBottom: 12 }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                      <h4 style={{ fontFamily: 'var(--font-ui)', fontSize: 14, fontWeight: 700, color: 'var(--color-text)', margin: 0 }}>{t('Zuletzt besprochen')}</h4>
                      <button onClick={() => setTab('meetings')} style={{ border: 'none', background: 'none', color: 'var(--color-accent-dark)', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>{t('Alle')}</button>
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                      {passages.slice(0, 6).map(e => (
                        <button key={e.id} onClick={() => navigate(buildBibleLink(e.passage))} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '7px 12px', borderRadius: 999, border: '1px solid var(--color-warm-3)', background: 'var(--color-accent-light)', color: 'var(--color-accent-dark)', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>
                          <BookOpen size={14} />{passageLabel(e.passage, lang)}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="tile-grid">
                  {tiles.map(({ key, Icon, label, text, badge, strong, wide }) => (
                    <button key={key} onClick={() => setTab(key)} className={wide ? 'tile-wide' : undefined} style={{ ...card, padding: 12, textAlign: 'left', cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: 8, minHeight: wide ? 0 : 104, minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span style={{ width: 32, height: 32, borderRadius: 10, background: 'var(--color-accent-light)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><Icon size={16} color="var(--color-accent-dark)" /></span>
                        <span style={{ flex: 1, fontFamily: 'var(--font-ui)', fontSize: 14, fontWeight: 700, color: 'var(--color-text)' }}>{label}</span>
                        {badge > 0 && <span style={{ minWidth: 20, height: 20, padding: '0 6px', borderRadius: 10, background: 'var(--color-accent)', color: 'var(--color-on-accent)', fontSize: 11, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{badge}</span>}
                        <ChevronRight size={14} color="var(--color-text-secondary)" />
                      </div>
                      <p style={{ margin: 0, fontSize: 12.5, lineHeight: 1.35, color: strong ? 'var(--color-text)' : 'var(--color-text-secondary)', fontWeight: strong ? 600 : 400, display: '-webkit-box', WebkitLineClamp: wide ? 2 : 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{text}</p>
                    </button>
                  ))}
                </div>
              </div>
            )}
            {tab === 'chat' && (convId ? (
              <Suspense fallback={null}><ChatPanel embedded conversationId={convId} /></Suspense>
            ) : <p style={{ padding: 16, color: 'var(--color-text-tertiary)' }}>{t('Lade…')}</p>)}
            {tab === 'challenges' && <ChallengesPanel room={room} members={members} isAdmin={isManager} focusId={params.get('challenge')} />}
            {tab === 'docs' && <Suspense fallback={null}><DocumentsPanel room={room} members={members} isAdmin={isManager} canAdd={isManager || room.visibility !== 'public'} /></Suspense>}
            {tab === 'meetings' && <StudyLogPanel roomId={room.id} canWrite={isManager} log={log} />}
          </div>
        </>
      )}
      {linking && room && <StudyCommunitySheet room={room} onClose={() => setLinking(false)} onSaved={loadRoom} />}
      {sharing && room && <StudyShareSheet room={room} onClose={() => setSharing(false)} />}
    </div>
  )
}
