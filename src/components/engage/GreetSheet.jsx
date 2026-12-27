import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Loader2, SendHorizontal, UserPlus } from 'lucide-react'
import Sheet from './Sheet'
import Avatar, { firstName, personName } from '../common/Avatar'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../hooks/useAuth'
import { useToast } from '../../context/ToastContext'
import { markGreeted } from '../../lib/greeted'
import { haptic } from '../../lib/haptics'
import { useT } from '../../i18n'
import './engage.css'

// „Sag Hallo“: neue Person mit einem Tipp begrüßen (Direktnachricht).
// Wer nur Nachrichten von Geschwistern erlaubt, bekommt stattdessen eine Anfrage.
export default function GreetSheet({ person, onClose }) {
  const { t } = useT()
  const { user } = useAuth()
  const { showToast } = useToast()
  const navigate = useNavigate()
  const name = firstName(person)
  const presets = [
    t('Hey {name}, schön, dass du da bist! 👋', { name }),
    t('Willkommen, {name}! Wo kommst du her?', { name }),
    t('Hi {name}! Wofür darf ich diese Woche für dich beten? 🙏', { name }),
  ]
  const [text, setText] = useState(presets[0])
  const [busy, setBusy] = useState(null)
  const canWrite = person.can_message !== false

  async function send() {
    if (!text.trim() || busy) return
    setBusy('msg')
    const { data: conv, error } = await supabase.rpc('start_direct_chat', { other_user_id: person.id })
    const { error: msgErr } = error || !conv ? { error: error || true } : await supabase.from('messages').insert({ conversation_id: conv, sender_id: user.id, type: 'text', text: text.trim() })
    setBusy(null)
    if (msgErr) { showToast(t('Nachricht konnte nicht gesendet werden'), 'error'); return }
    haptic('success')
    markGreeted(user.id, person.id)
    showToast(t('{name} freut sich bestimmt 👋', { name }))
    onClose()
  }

  async function add() {
    if (busy) return
    setBusy('add')
    const { error } = await supabase.from('friendships').insert({ requester_id: user.id, addressee_id: person.id })
    setBusy(null)
    if (error) { showToast(t('Anfrage konnte nicht gesendet werden'), 'error'); return }
    haptic('success')
    markGreeted(user.id, person.id)
    showToast(t('Anfrage gesendet ✓'))
    if (!canWrite) onClose()
  }

  return (
    <Sheet onClose={onClose} label={t('{name} begrüßen', { name })}>
      <button type="button" onClick={() => { onClose(); navigate(`/user/${person.id}`) }} style={{ display: 'flex', alignItems: 'center', gap: 13, width: '100%', padding: 0, border: 'none', background: 'none', cursor: 'pointer', textAlign: 'left', color: 'inherit', fontFamily: 'var(--font-ui)' }}>
        <Avatar person={person} size={54} />
        <span style={{ minWidth: 0 }}>
          <span className="eg-title" style={{ display: 'block' }}>{t('{name} ist neu dabei', { name: personName(person) })}</span>
          <span className="eg-text" style={{ display: 'block' }}>{person.city ? t('aus {city}', { city: person.city }) : t('Profil ansehen')}</span>
        </span>
      </button>

      {canWrite ? (
        <>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 8, margin: '18px 0 12px' }}>
            {presets.map(p => <button key={p} type="button" className="eg-chip" aria-pressed={text === p} onClick={() => { haptic('light'); setText(p) }}>{p}</button>)}
          </div>
          <textarea className="eg-input" rows={2} maxLength={500} value={text} onChange={e => setText(e.target.value)} aria-label={t('Deine Nachricht')} style={{ fontSize: 16 }} />
          <button type="button" className="eg-btn wide press-scale" disabled={!text.trim() || !!busy} onClick={send} style={{ marginTop: 14 }}>
            {busy === 'msg' ? <Loader2 size={20} style={{ animation: 'spin 1s linear infinite' }} /> : <><SendHorizontal size={19} /> {t('Hallo sagen')}</>}
          </button>
        </>
      ) : (
        <p className="eg-text" style={{ margin: '16px 0 4px' }}>{t('{name} bekommt Nachrichten nur von Geschwistern. Schick zuerst eine Anfrage.', { name })}</p>
      )}
      <button type="button" className={`eg-btn wide press-scale ${canWrite ? 'soft' : ''}`} disabled={!!busy} onClick={add} style={{ marginTop: 10 }}>
        <UserPlus size={19} /> {t('Als Geschwister hinzufügen')}
      </button>
    </Sheet>
  )
}
