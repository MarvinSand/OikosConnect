import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { X, ImagePlus, Send, ChevronDown, Mail } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../hooks/useAuth'
import { useToast } from '../../context/ToastContext'
import { useT } from '../../i18n'
import { compressImage } from '../../lib/image'
import FeedbackThread from './FeedbackThread'

export const FEEDBACK_BUCKET = 'feedback-images'
const MAX_IMAGES = 4

export const FEEDBACK_CATEGORIES = [
  { key: 'feedback', label: 'Feedback' },
  { key: 'idea', label: 'Idee' },
  { key: 'improvement', label: 'Verbesserung' },
  { key: 'bug', label: 'Fehler' },
  { key: 'contact', label: 'Kontakt' },
]
const FEEDBACK_CHOICES = FEEDBACK_CATEGORIES.filter(c => c.key !== 'contact')

const fieldStyle = { width: '100%', padding: '11px 13px', borderRadius: 12, border: '1.5px solid var(--color-border)', backgroundColor: 'var(--color-bg)', fontFamily: 'Lora, serif', fontSize: 14, color: 'var(--color-text)', display: 'block', boxSizing: 'border-box' }

// Feedback / Ideen / Verbesserungen / Fehlermeldungen an die Moderatoren, optional mit Bildern.
// `contact` = Kontaktformular (Einstellungen): Betreff + Antwort-E-Mail, Kategorie 'contact'.
export default function FeedbackSheet({ onClose, contact = false, contactEmail = null }) {
  const { t } = useT()
  const { user } = useAuth()
  const { showToast } = useToast()
  const fileRef = useRef(null)
  const [category, setCategory] = useState(contact ? 'contact' : 'feedback')
  const [subject, setSubject] = useState('')
  const [emailReply, setEmailReply] = useState(false)
  const [replyEmail, setReplyEmail] = useState(user.email || '')
  const [tab, setTab] = useState('new') // contact: new | tickets
  const [tickets, setTickets] = useState([])
  const [message, setMessage] = useState('')
  const [images, setImages] = useState([]) // { blob, contentType, ext, preview }
  const [sending, setSending] = useState(false)
  const [openItems, setOpenItems] = useState([])
  const [expanded, setExpanded] = useState(null)

  const loadTickets = useCallback(() => {
    supabase.from('app_feedback').select('id, category, subject, message, status, created_at')
      .eq('user_id', user.id).eq('category', 'contact').order('created_at', { ascending: false }).limit(50)
      .then(({ data }) => setTickets(data || []))
  }, [user.id])

  useEffect(() => {
    if (contact) { loadTickets(); return }
    supabase.from('app_feedback').select('id, category, message, created_at')
      .eq('user_id', user.id).eq('status', 'open').order('created_at', { ascending: false }).limit(20)
      .then(({ data }) => setOpenItems(data || []))
  }, [user.id, contact, loadTickets])

  async function pick(e) {
    const files = Array.from(e.target.files || []).slice(0, MAX_IMAGES - images.length)
    e.target.value = ''
    const added = []
    for (const file of files) {
      try {
        const c = await compressImage(file, 1080, 0.8)
        added.push({ ...c, preview: URL.createObjectURL(c.blob) })
      } catch { showToast(t('Bild konnte nicht verarbeitet werden'), 'error') }
    }
    setImages(prev => [...prev, ...added])
  }

  function removeImage(i) {
    setImages(prev => { URL.revokeObjectURL(prev[i].preview); return prev.filter((_, j) => j !== i) })
  }

  async function send() {
    if (!message.trim() || sending) return
    setSending(true)
    const paths = []
    try {
      for (const img of images) {
        const path = `${user.id}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${img.ext}`
        const { error } = await supabase.storage.from(FEEDBACK_BUCKET).upload(path, img.blob, { contentType: img.contentType, upsert: false, cacheControl: '31536000' })
        if (error) throw error
        paths.push(path)
      }
      const { error } = await supabase.from('app_feedback').insert({
        user_id: user.id, category, message: message.trim(), image_paths: paths,
        ...(contact ? { subject: subject.trim() || null, contact_email: emailReply ? (replyEmail.trim() || null) : null, email_reply: emailReply && !!replyEmail.trim() } : {}),
        app_info: `${navigator.userAgent}`.slice(0, 300),
      })
      if (error) throw error
      showToast(contact ? t('Danke für deine Nachricht!') : t('Danke für dein Feedback!'))
      if (contact) {
        setMessage(''); setSubject(''); setImages([]); setSending(false); setTab('tickets'); loadTickets()
        return
      }
      onClose()
    } catch (err) {
      console.error('feedback failed', err)
      if (paths.length) supabase.storage.from(FEEDBACK_BUCKET).remove(paths).catch(() => {})
      showToast(contact ? t('Nachricht konnte nicht gesendet werden') : t('Feedback konnte nicht gesendet werden'), 'error')
      setSending(false)
    }
  }

  return createPortal(
    <div style={{ position: 'fixed', inset: 0, zIndex: 9999 }}>
      <div onClick={onClose} style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.45)' }} />
      <div style={{
        position: 'absolute', bottom: 0, left: '50%', transform: 'translateX(-50%)',
        width: '100%', maxWidth: 480, background: 'var(--color-bg)',
        borderRadius: '20px 20px 0 0', padding: '16px 20px calc(24px + env(safe-area-inset-bottom, 0px))',
        maxHeight: '90%', overflowY: 'auto', animation: 'worldSheetUp 0.25s ease-out',
      }}>
        <div style={{ width: 36, height: 4, borderRadius: 2, background: 'var(--color-border)', margin: '0 auto 14px' }} />
        <div style={{ display: 'flex', alignItems: 'center', marginBottom: 6 }}>
          <h3 style={{ flex: 1, fontFamily: 'Lora, serif', fontSize: 18, fontWeight: 700, color: 'var(--color-text)', margin: 0 }}>{contact ? t('Kontakt & Hilfe') : t('Feedback senden')}</h3>
          <button onClick={onClose} aria-label={t('Schließen')} style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'var(--color-text-muted)', padding: 4, display: 'flex' }}><X size={18} /></button>
        </div>
        <p style={{ fontFamily: 'Lora, serif', fontSize: 13, color: 'var(--color-text-muted)', margin: '0 0 12px', lineHeight: 1.5 }}>
          {contact
            ? t('Fragen, Hilfe oder ein anderes Anliegen? Schreib uns – wir melden uns bei dir.')
            : t('Teile uns Feedback, Ideen oder Verbesserungsvorschläge mit – oder melde, wenn etwas nicht funktioniert.')}
        </p>
        {contact && contactEmail && (
          <a href={`mailto:${contactEmail}`} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, margin: '0 0 12px', fontFamily: 'Lora, serif', fontSize: 13, color: 'var(--color-accent-dark)', textDecoration: 'none' }}>
            <Mail size={14} /> {t('Oder per E-Mail:')} {contactEmail}
          </a>
        )}

        {!contact && openItems.length > 0 && (
          <div style={{ marginBottom: 14 }}>
            <p style={{ fontFamily: 'Lora, serif', fontSize: 11, fontWeight: 600, color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px', margin: '0 0 6px' }}>{t('Offene Anfragen')}</p>
            {openItems.map(it => (
              <div key={it.id} style={{ border: '1px solid var(--color-border)', borderRadius: 12, padding: '8px 10px', marginBottom: 6 }}>
                <button onClick={() => setExpanded(expanded === it.id ? null : it.id)} style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%', border: 'none', background: 'none', cursor: 'pointer', padding: 0, textAlign: 'left', color: 'var(--color-text)' }}>
                  <span style={{ flex: 1, minWidth: 0, fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t(FEEDBACK_CATEGORIES.find(c => c.key === it.category)?.label || 'Feedback')}: {it.message}</span>
                  <ChevronDown size={16} style={{ transform: expanded === it.id ? 'rotate(180deg)' : 'none' }} />
                </button>
                {expanded === it.id && <FeedbackThread feedbackId={it.id} />}
              </div>
            ))}
          </div>
        )}

        {contact && (
          <div style={{ display: 'flex', gap: 6, marginBottom: 14 }}>
            {[['new', t('Neue Nachricht')], ['tickets', `${t('Meine Anfragen')} (${tickets.length})`]].map(([k, label]) => (
              <button key={k} onClick={() => setTab(k)} style={{ flex: 1, border: 'none', cursor: 'pointer', padding: '8px 6px', borderRadius: 10, fontFamily: 'Lora, serif', fontSize: 13, fontWeight: 600, backgroundColor: tab === k ? 'var(--color-accent)' : 'var(--color-bg-secondary)', color: tab === k ? '#000' : 'var(--color-text-secondary)' }}>{label}</button>
            ))}
          </div>
        )}

        {contact && tab === 'tickets' && (
          <div>
            {tickets.length === 0 && <p style={{ textAlign: 'center', fontSize: 13, color: 'var(--color-text-muted)', fontStyle: 'italic' }}>{t('Noch keine Anfragen.')}</p>}
            {tickets.map(it => (
              <div key={it.id} style={{ border: '1px solid var(--color-border)', borderRadius: 12, padding: '10px 12px', marginBottom: 8 }}>
                <button onClick={() => setExpanded(expanded === it.id ? null : it.id)} style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%', border: 'none', background: 'none', cursor: 'pointer', padding: 0, textAlign: 'left', color: 'var(--color-text)' }}>
                  <span style={{ flexShrink: 0, fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 999, background: it.status === 'open' ? 'var(--color-accent)' : 'var(--color-bg-secondary)', color: it.status === 'open' ? '#000' : 'var(--color-text-secondary)' }}>{it.status === 'open' ? t('Offen') : t('Erledigt')}</span>
                  <span style={{ flex: 1, minWidth: 0, fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{it.subject || it.message}</span>
                  <ChevronDown size={16} style={{ flexShrink: 0, transform: expanded === it.id ? 'rotate(180deg)' : 'none' }} />
                </button>
                {expanded === it.id && (
                  <>
                    {it.subject && <p style={{ fontSize: 13, margin: '8px 0 0', color: 'var(--color-text)', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{it.message}</p>}
                    {it.status === 'done' && <p style={{ fontSize: 11, margin: '8px 0 0', color: 'var(--color-text-muted)' }}>{t('Erledigt – wenn du schreibst, wird die Anfrage wieder geöffnet.')}</p>}
                    <FeedbackThread feedbackId={it.id} onSent={loadTickets} />
                  </>
                )}
              </div>
            ))}
          </div>
        )}

        {contact && tab === 'new' && (
          <input value={subject} onChange={e => setSubject(e.target.value.slice(0, 120))} placeholder={t('Betreff (optional)')}
            style={{ ...fieldStyle, marginBottom: 10 }} />
        )}
        {!contact && <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 12 }}>
          {FEEDBACK_CHOICES.map(c => (
            <button key={c.key} onClick={() => setCategory(c.key)} style={{
              border: 'none', cursor: 'pointer', padding: '6px 14px', borderRadius: 20, fontFamily: 'Lora, serif', fontSize: 13, fontWeight: 600,
              backgroundColor: category === c.key ? 'var(--color-accent)' : 'var(--color-accent-light)', color: category === c.key ? '#000' : 'var(--color-text)',
            }}>{t(c.label)}</button>
          ))}
        </div>}

        {(!contact || tab === 'new') && <textarea value={message} onChange={e => setMessage(e.target.value.slice(0, 4000))} rows={5}
          placeholder={category === 'bug' ? t('Was hat nicht funktioniert? Was hast du gerade gemacht?') : t('Deine Nachricht …')}
          style={{ ...fieldStyle, resize: 'vertical' }} />}

        {(!contact || tab === 'new') && (<>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
          {images.map((img, i) => (
            <div key={img.preview} style={{ position: 'relative', width: 72, height: 72 }}>
              <img src={img.preview} alt="" style={{ width: 72, height: 72, objectFit: 'cover', borderRadius: 10 }} />
              <button onClick={() => removeImage(i)} aria-label={t('Entfernen')} style={{ position: 'absolute', top: -6, right: -6, width: 22, height: 22, borderRadius: 11, border: 'none', cursor: 'pointer', background: '#000', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><X size={12} /></button>
            </div>
          ))}
          {images.length < MAX_IMAGES && (
            <button onClick={() => fileRef.current?.click()} style={{ width: 72, height: 72, borderRadius: 10, border: '1.5px dashed var(--color-border)', background: 'none', cursor: 'pointer', color: 'var(--color-text-muted)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 2, fontSize: 11 }}>
              <ImagePlus size={20} />{t('Bild')}
            </button>
          )}
          <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={pick} />
        </div>

        {contact && (
          <div style={{ marginTop: 14 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontFamily: 'Lora, serif', fontSize: 13, color: 'var(--color-text)', cursor: 'pointer' }}>
              <input type="checkbox" checked={emailReply} onChange={e => setEmailReply(e.target.checked)} style={{ width: 18, height: 18, accentColor: 'var(--color-accent)' }} />
              {t('Antwort zusätzlich per E-Mail erhalten')}
            </label>
            {emailReply && <input type="email" value={replyEmail} onChange={e => setReplyEmail(e.target.value.slice(0, 200))} placeholder={t('E-Mail-Adresse')} style={{ ...fieldStyle, marginTop: 8 }} />}
          </div>
        )}

        <button onClick={send} disabled={!message.trim() || sending} style={{
          marginTop: 16, width: '100%', padding: '12px 0', border: 'none', borderRadius: 12, cursor: 'pointer',
          backgroundColor: 'var(--color-accent)', color: '#000', fontFamily: 'Lora, serif', fontSize: 14, fontWeight: 700,
          opacity: !message.trim() || sending ? 0.5 : 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
        }}>
          <Send size={15} /> {sending ? t('Senden …') : t('Senden')}
        </button>
        </>)}
      </div>
    </div>,
    document.body,
  )
}
