import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Share2, Globe, Users, CalendarDays } from 'lucide-react'
import PageHeader from '../components/layout/PageHeader'
import { supabase } from '../lib/supabase'
import { nextStudyDate, formatStudyDate } from '../lib/studySchedule'
import { formatRecurrenceLabel } from '../lib/recurrence'
import { shareStudy } from '../lib/studyLinks'
import { useStudyRsvps } from '../hooks/useStudyRsvps'
import StudyRsvpButton from '../components/bible/StudyRsvpButton'
import { useToast } from '../context/ToastContext'
import { useT } from '../i18n'

// Ziel des Teilen-Links: /study/:roomId – Infos, Zusage, Beitreten.
export default function StudyDetail() {
  const { roomId } = useParams()
  const navigate = useNavigate()
  const { t, lang } = useT()
  const { showToast } = useToast()
  const [room, setRoom] = useState(undefined)
  useEffect(() => {
    supabase.from('call_rooms').select('*, communities(name)').eq('id', roomId).eq('is_study', true).maybeSingle()
      .then(({ data }) => setRoom(data || null))
  }, [roomId])
  const rsvp = useStudyRsvps(room ? [room] : [])

  async function share() {
    const r = await shareStudy(room, t('Komm zum Bibelstudium auf Oikos Connect'))
    if (r === 'copied') showToast(t('Link kopiert'))
  }
  const next = room ? nextStudyDate(room) : null
  return (
    <div className="bg-bg min-h-full pb-24 page-col">
      <PageHeader title={t('Bibelstudium')} />
      <div style={{ padding: 16 }}>
        {room === undefined && <p style={{ color: 'var(--color-text-tertiary)' }}>{t('Lade…')}</p>}
        {room === null && <p style={{ color: 'var(--color-text-secondary)' }}>{t('Bibelstudium nicht gefunden oder kein Zugriff.')}</p>}
        {room && (
          <div style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 20, padding: 18 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--color-text-secondary)' }}>
              {room.visibility === 'public' ? <Globe size={13} /> : <Users size={13} />}
              {room.visibility === 'public' ? t('Öffentlich') : room.communities?.name}
            </div>
            <div style={{ fontFamily: 'Lora, serif', fontWeight: 700, fontSize: 22, margin: '6px 0', color: 'var(--color-text)' }}>{room.name}</div>
            {room.description && <div style={{ fontSize: 14, color: 'var(--color-text-secondary)' }}>{room.description}</div>}
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 14, color: '#5BC0F8', fontWeight: 700, fontSize: 14 }}>
              <CalendarDays size={16} /> {next ? formatStudyDate(next, lang) : t('Kein fester Termin')}
            </div>
            {formatRecurrenceLabel(room) && <div style={{ fontSize: 12, color: 'var(--color-text-tertiary)', marginTop: 2 }}>{formatRecurrenceLabel(room)}</div>}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 18 }}>
              {next && <StudyRsvpButton going={rsvp.mine(room)} count={rsvp.count(room)} onToggle={() => rsvp.toggle(room)} />}
              <button onClick={() => navigate(`/call/${room.id}`)} style={{ padding: '10px 18px', borderRadius: 999, border: 'none', cursor: 'pointer', background: '#5BC0F8', color: '#06223A', fontWeight: 700, fontSize: 14 }}>{t('Beitreten')}</button>
              <button onClick={share} aria-label={t('Teilen')} style={{ padding: '10px 14px', borderRadius: 999, border: '1px solid var(--color-border)', background: 'var(--color-bg)', color: 'var(--color-text)', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 14, fontWeight: 600 }}><Share2 size={16} /> {t('Teilen')}</button>
            </div>
            {next && <div style={{ fontSize: 12, color: 'var(--color-text-tertiary)', marginTop: 12 }}>{t('Mit Zusage erinnern wir dich kurz vor Beginn (einstellbar in den Benachrichtigungen).')}</div>}
          </div>
        )}
      </div>
    </div>
  )
}
