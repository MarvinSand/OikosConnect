import { useCallback, useEffect, useRef, useState } from 'react'
import { Send } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../hooks/useAuth'
import { useToast } from '../../context/ToastContext'
import { useT } from '../../i18n'

// Kleiner Chat zu einem offenen Feedback – für Absender und Moderatoren.
// `staff` = Moderator-Ansicht (Antworten des Teams sind „Team“, nicht „Du“).
export default function FeedbackThread({ feedbackId, open = true, onSent = null, mailTo = null }) {
  const { t } = useT()
  const { user } = useAuth()
  const { showToast } = useToast()
  const [msgs, setMsgs] = useState([])
  const [names, setNames] = useState({})
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [alsoMail, setAlsoMail] = useState(true)
  const endRef = useRef(null)

  const load = useCallback(async () => {
    const { data } = await supabase.from('app_feedback_messages')
      .select('id, sender_id, body, created_at').eq('feedback_id', feedbackId)
      .order('created_at', { ascending: true }).limit(200)
    const rows = data || []
    setMsgs(rows)
    const ids = [...new Set(rows.map(r => r.sender_id))].filter(id => id !== user.id)
    if (ids.length) {
      const { data: p } = await supabase.from('profiles').select('id, username, full_name').in('id', ids)
      setNames(Object.fromEntries((p || []).map(x => [x.id, x.full_name || x.username])))
    }
  }, [feedbackId, user.id])

  useEffect(() => { load() }, [load])
  useEffect(() => { endRef.current?.scrollIntoView({ block: 'nearest' }) }, [msgs.length])

  async function send() {
    const body = text.trim()
    if (!body || sending) return
    setSending(true)
    const { error } = await supabase.from('app_feedback_messages').insert({ feedback_id: feedbackId, sender_id: user.id, body })
    setSending(false)
    if (error) { showToast(t('Nachricht konnte nicht gesendet werden'), 'error'); return }
    setText('')
    load()
    onSent?.()
    if (mailTo && alsoMail) {
      window.location.href = `mailto:${mailTo.email}?subject=${encodeURIComponent(mailTo.subject)}&body=${encodeURIComponent(body)}`
    }
  }

  return (
    <div style={{ marginTop: 8, padding: 8, borderRadius: 12, background: 'var(--color-bg-secondary)' }}>
      <div style={{ maxHeight: 220, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
        {msgs.length === 0 && <p style={{ fontSize: 12, color: 'var(--color-text-muted)', fontStyle: 'italic', margin: 0 }}>{t('Noch keine Antworten.')}</p>}
        {msgs.map(m => {
          const mine = m.sender_id === user.id
          return (
            <div key={m.id} style={{ alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '85%' }}>
              {!mine && <div style={{ fontSize: 10, color: 'var(--color-text-muted)', marginBottom: 1 }}>{names[m.sender_id] || t('Unbekannt')}</div>}
              <div style={{ padding: '6px 10px', borderRadius: 12, fontSize: 13, lineHeight: 1.4, whiteSpace: 'pre-wrap', wordBreak: 'break-word', background: mine ? 'var(--color-accent)' : 'var(--color-bg)', color: mine ? '#000' : 'var(--color-text)' }}>{m.body}</div>
            </div>
          )
        })}
        <div ref={endRef} />
      </div>
      {open && (
        <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
          <input value={text} onChange={e => setText(e.target.value.slice(0, 2000))} onKeyDown={e => e.key === 'Enter' && send()}
            placeholder={t('Antworten …')}
            style={{ flex: 1, minWidth: 0, padding: '8px 12px', borderRadius: 20, border: '1.5px solid var(--color-border)', background: 'var(--color-bg)', color: 'var(--color-text)', fontSize: 14 }} />
          <button onClick={send} disabled={!text.trim() || sending} aria-label={t('Senden')} style={{ width: 36, height: 36, borderRadius: 18, border: 'none', cursor: 'pointer', background: 'var(--color-accent)', color: '#000', display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: !text.trim() || sending ? 0.5 : 1 }}>
            <Send size={15} />
          </button>
        </div>
      )}
      {open && mailTo && (
        <label style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 6, fontSize: 12, color: 'var(--color-text-muted)', cursor: 'pointer' }}>
          <input type="checkbox" checked={alsoMail} onChange={e => setAlsoMail(e.target.checked)} /> {t('Antwort auch per E-Mail an {email}', { email: mailTo.email })}
        </label>
      )}
    </div>
  )
}
