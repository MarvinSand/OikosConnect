import { useCallback, useEffect, useRef, useState } from 'react'
import { Bell } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useToast } from '../../context/ToastContext'
import { useT, tr, getLocale } from '../../i18n'

// Push-Rundruf an alle Geräte (RPC admin_send_push, Verlauf in push_broadcasts).

const TARGETS = [
  { value: '/', get label() { return tr('Startseite') } },
  { value: '/prayers', get label() { return tr('Gebete') } },
  { value: '/bible', get label() { return tr('Bibel') } },
  { value: '/worldmap', get label() { return tr('Weltkarte') } },
  { value: '/notifications', get label() { return tr('Benachrichtigungen') } },
]

const fieldStyle = {
  width: '100%', boxSizing: 'border-box', padding: '10px 12px', borderRadius: 10,
  border: '1px solid var(--color-border)', background: 'var(--color-white)',
  color: 'var(--color-text)', fontSize: 14,
}
const labelStyle = { display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--color-text-secondary)', margin: '12px 0 4px' }

export default function PushBroadcastPanel() {
  const { t } = useT()
  const { showToast } = useToast()
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [url, setUrl] = useState('/')
  const [confirming, setConfirming] = useState(false)
  const [sending, setSending] = useState(false)
  const [history, setHistory] = useState(null)
  const [historyError, setHistoryError] = useState(false)
  const reloadTimer = useRef(null)

  const loadHistory = useCallback(async () => {
    const { data, error } = await supabase
      .from('push_broadcasts')
      .select('id, title, body, url, recipients, sent, created_at')
      .order('created_at', { ascending: false })
      .limit(20)
    setHistoryError(!!error)
    if (!error) setHistory(data || [])
  }, [])

  useEffect(() => {
    loadHistory()
    return () => clearTimeout(reloadTimer.current)
  }, [loadHistory])

  async function send() {
    if (!title.trim() || sending) return
    setSending(true)
    const { error } = await supabase.rpc('admin_send_push', {
      p_title: title.trim(), p_body: body.trim() || null, p_url: url,
    })
    setSending(false)
    setConfirming(false)
    if (error) {
      console.error('[PushBroadcast]', error)
      showToast(t('Push konnte nicht gesendet werden'), 'error')
      return
    }
    showToast(t('Push wird gesendet ✓'))
    setTitle('')
    setBody('')
    setUrl('/')
    loadHistory()
    // Die Zahlen trägt die Edge Function erst nach dem Versand ein.
    clearTimeout(reloadTimer.current)
    reloadTimer.current = setTimeout(loadHistory, 5000)
  }

  const targetLabel = value => TARGETS.find(x => x.value === value)?.label || value

  return (
    <div>
      <p style={{ fontSize: 13, color: 'var(--color-text-secondary)', margin: 0 }}>
        {t('Schickt eine Mitteilung als Push an alle Geräte. Wer Ankündigungen abgeschaltet hat, bekommt sie nicht.')}
      </p>

      <label style={labelStyle} htmlFor="push-title">{t('Titel')}</label>
      <input
        id="push-title"
        value={title}
        maxLength={80}
        disabled={confirming}
        onChange={e => setTitle(e.target.value)}
        placeholder={t('z. B. Neues Update ist da')}
        style={fieldStyle}
      />

      <label style={labelStyle} htmlFor="push-body">{t('Text (optional)')}</label>
      <textarea
        id="push-body"
        value={body}
        maxLength={300}
        rows={3}
        disabled={confirming}
        onChange={e => setBody(e.target.value)}
        style={{ ...fieldStyle, resize: 'vertical' }}
      />
      <div style={{ fontSize: 11, color: 'var(--color-text-tertiary)', textAlign: 'right' }}>{body.length}/300</div>

      <label style={labelStyle} htmlFor="push-target">{t('Ziel in der App')}</label>
      <select id="push-target" value={url} disabled={confirming} onChange={e => setUrl(e.target.value)} style={fieldStyle}>
        {TARGETS.map(x => <option key={x.value} value={x.value}>{x.label}</option>)}
      </select>

      {!confirming ? (
        <button
          disabled={!title.trim()}
          onClick={() => setConfirming(true)}
          style={{
            width: '100%', marginTop: 14, padding: '11px 0', borderRadius: 10, border: 'none',
            background: 'var(--color-accent)', color: '#000', fontSize: 14, fontWeight: 700,
            cursor: title.trim() ? 'pointer' : 'default', opacity: title.trim() ? 1 : 0.5,
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
          }}
        ><Bell size={16} /> {t('Weiter')}</button>
      ) : (
        <div style={{ marginTop: 14, padding: 12, borderRadius: 12, background: 'var(--color-bg-secondary)' }}>
          <div style={{ fontSize: 13, color: 'var(--color-text)', marginBottom: 10 }}>
            {t('Wirklich an alle senden? Ein Push lässt sich nicht zurückholen.')}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              disabled={sending}
              onClick={() => setConfirming(false)}
              style={{ flex: 1, padding: '10px 0', borderRadius: 10, border: '1px solid var(--color-border)', background: 'var(--color-white)', color: 'var(--color-text)', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}
            >{t('Abbrechen')}</button>
            <button
              disabled={sending}
              onClick={send}
              style={{ flex: 1, padding: '10px 0', borderRadius: 10, border: 'none', background: 'var(--color-accent)', color: '#000', fontSize: 13, fontWeight: 700, cursor: sending ? 'wait' : 'pointer' }}
            >{sending ? t('Laden…') : t('Jetzt senden')}</button>
          </div>
        </div>
      )}

      <div style={{ fontWeight: 700, color: 'var(--color-text)', margin: '22px 0 8px' }}>{t('Verlauf')}</div>
      {historyError ? (
        <p style={{ fontSize: 13, color: 'var(--color-error)' }}>{t('Verlauf konnte nicht geladen werden.')}</p>
      ) : history === null ? (
        <p style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>{t('Laden…')}</p>
      ) : history.length === 0 ? (
        <p style={{ fontSize: 13, color: 'var(--color-text-secondary)', fontStyle: 'italic' }}>{t('Noch kein Push gesendet.')}</p>
      ) : history.map(h => (
        <div key={h.id} style={{ marginBottom: 8, padding: 12, borderRadius: 12, border: '1px solid var(--color-border)', background: 'var(--color-white)' }}>
          <div style={{ fontWeight: 700, fontSize: 14, color: 'var(--color-text)' }}>{h.title}</div>
          {h.body && <div style={{ fontSize: 13, color: 'var(--color-text)', marginTop: 2, whiteSpace: 'pre-wrap' }}>{h.body}</div>}
          <div style={{ fontSize: 11, color: 'var(--color-text-tertiary)', marginTop: 6 }}>
            {new Date(h.created_at).toLocaleString(getLocale())} · {targetLabel(h.url || '/')} · {h.recipients == null
              ? t('Zahlen folgen')
              : t('{sent} von {recipients} Geräten', { sent: h.sent ?? 0, recipients: h.recipients })}
          </div>
        </div>
      ))}
    </div>
  )
}
