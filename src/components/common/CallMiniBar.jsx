import { useEffect, useRef } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Mic, MicOff, PhoneOff, Maximize2 } from 'lucide-react'
import { useCallSession, getCallRoom, toggleMic, leaveCall } from '../../lib/callSession'
import { formatReferenceLabel, buildBibleLink } from '../../lib/bibleLink'
import { useToast } from '../../context/ToastContext'
import { useT } from '../../i18n'

// Hält den Raum sichtbar, solange man woanders (z. B. im Bibel-Tab) unterwegs ist,
// und öffnet die vom Leiter gesendete Bibelstelle bei allen, die „Folgen“ aktiv haben.
export default function CallMiniBar() {
  const s = useCallSession()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const { showToast } = useToast()
  const { t } = useT()
  const lastSeq = useRef(0)

  useEffect(() => {
    const p = s.passage
    if (!p || !p.seq || p.seq === lastSeq.current) return
    lastSeq.current = p.seq
    if (!p.own && !s.follow) return
    // Im Raum zeigt CallRoom die Stelle selbst (unten, Meeting bleibt sichtbar).
    if (pathname.startsWith('/call/')) return
    const inBible = pathname.startsWith('/bible')
    if (p.own) { if (inBible) navigate(buildBibleLink(p)); return }
    showToast(`${t('Leitung öffnet')}: ${formatReferenceLabel({ book: p.book, chapter: p.chapter, verseStart: p.verseStart, verseEnd: p.verseEnd })}`)
    // Wer gerade liest, bleibt im Bibel-Vollbild; sonst zurück zum Raum mit eingeblendeter Stelle.
    navigate(inBible ? buildBibleLink(p) : `/call/${s.roomId}`)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.passage?.seq])

  // Im Live-Gebet hat der Sprachraum seine eigene Leiste
  if (s.status === 'idle' || pathname.startsWith('/call/') || pathname === '/live') return null
  const mic = getCallRoom()?.localParticipant?.isMicrophoneEnabled
  const b = { width: 36, height: 36, borderRadius: 18, border: 'none', cursor: 'pointer', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }
  return (
    <div style={{
      position: 'fixed', left: 12, right: 12, bottom: 'calc(var(--bottom-nav-h, 64px) + 8px)', zIndex: 55,
      maxWidth: 480, margin: '0 auto', background: '#0E151D', color: '#fff', borderRadius: 999, padding: '6px 8px 6px 16px',
      display: 'flex', alignItems: 'center', gap: 8, boxShadow: '0 6px 20px rgba(0,0,0,.35)',
    }}>
      <span style={{ width: 8, height: 8, borderRadius: 4, background: s.status === 'connected' ? '#4CD964' : '#E0A800', flexShrink: 0 }} />
      <span style={{ flex: 1, minWidth: 0, fontSize: 14, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.meta?.name || t('Raum')}</span>
      <button aria-label="Mikrofon" onClick={toggleMic} style={{ ...b, background: mic ? '#3A4A5C' : '#6B7785' }}>{mic ? <Mic size={16} /> : <MicOff size={16} />}</button>
      <button aria-label={t('Zum Raum')} onClick={() => navigate(`/call/${s.roomId}`)} style={{ ...b, background: '#3A5F8A' }}><Maximize2 size={16} /></button>
      <button aria-label="Auflegen" onClick={leaveCall} style={{ ...b, background: '#D64545' }}><PhoneOff size={16} /></button>
    </div>
  )
}
