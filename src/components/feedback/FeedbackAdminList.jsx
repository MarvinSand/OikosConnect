import { useCallback, useEffect, useState } from 'react'
import { CheckCircle2, Trash2, RotateCcw, Mail, Inbox } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../hooks/useAuth'
import { useToast } from '../../context/ToastContext'
import { useT, getLang, getLocale } from '../../i18n'
import FeedbackThread from './FeedbackThread'
import { FEEDBACK_BUCKET, FEEDBACK_CATEGORIES } from './FeedbackSheet'
import { isRefreshing, useRefresh } from '../../lib/pullRefresh'

// Moderatorenbereich: alle Feedback-Einträge mit Absender und Bildern.
export default function FeedbackAdminList() {
  const { t } = useT()
  const { user } = useAuth()
  const { showToast } = useToast()
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [showDone, setShowDone] = useState(false)
  const [urls, setUrls] = useState({})
  const [catFilter, setCatFilter] = useState('all') // all | contact | feedback

  const load = useCallback(async () => {
    if (!isRefreshing()) setLoading(true)
    const { data, error } = await supabase.from('app_feedback')
      .select('id, user_id, category, message, image_paths, app_info, status, created_at, subject, contact_email, email_reply')
      .order('created_at', { ascending: false }).limit(200)
    if (error) { showToast(t('Feedback laden fehlgeschlagen'), 'error'); setLoading(false); return }
    const rows = data || []
    const ids = [...new Set(rows.map(r => r.user_id))]
    let profs = {}
    if (ids.length) {
      const { data: p } = await supabase.from('profiles').select('id, username, full_name').in('id', ids)
      profs = Object.fromEntries((p || []).map(x => [x.id, x]))
    }
    setItems(rows.map(r => ({ ...r, author: profs[r.user_id] })))
    const paths = rows.flatMap(r => r.image_paths || [])
    if (paths.length) {
      const { data: signed } = await supabase.storage.from(FEEDBACK_BUCKET).createSignedUrls(paths, 3600)
      setUrls(Object.fromEntries((signed || []).filter(s => s.signedUrl).map(s => [s.path, s.signedUrl])))
    }
    setLoading(false)
  }, [showToast, t])

  useEffect(() => { load() }, [load])
  useRefresh(load)

  async function setStatus(item, status) {
    const { error } = await supabase.from('app_feedback')
      .update({ status, handled_by: status === 'done' ? user.id : null, handled_at: status === 'done' ? new Date().toISOString() : null })
      .eq('id', item.id)
    if (error) { showToast(t('Aktion fehlgeschlagen'), 'error'); return }
    setItems(prev => prev.map(i => i.id === item.id ? { ...i, status } : i))
  }

  async function remove(item) {
    if (!window.confirm(t('Feedback endgültig löschen?'))) return
    const { error } = await supabase.from('app_feedback').delete().eq('id', item.id)
    if (error) { showToast(t('Löschen fehlgeschlagen'), 'error'); return }
    if (item.image_paths?.length) supabase.storage.from(FEEDBACK_BUCKET).remove(item.image_paths).catch(() => {})
    setItems(prev => prev.filter(i => i.id !== item.id))
  }

  const byCat = items.filter(i => catFilter === 'all' || (catFilter === 'contact') === (i.category === 'contact'))
  const shown = byCat.filter(i => showDone ? i.status === 'done' : i.status === 'open')
  const doneCount = byCat.filter(i => i.status === 'done').length
  const openContact = items.filter(i => i.category === 'contact' && i.status === 'open').length

  if (loading) return <p style={{ textAlign: 'center', color: 'var(--color-text-secondary)' }}>{t('Laden…')}</p>

  const pill = (active) => ({ border: 'none', cursor: 'pointer', padding: '6px 13px', borderRadius: 999, fontSize: 12.5, fontWeight: 600, whiteSpace: 'nowrap', background: active ? 'var(--color-accent)' : 'var(--color-bg-secondary)', color: active ? '#000' : 'var(--color-text-secondary)' })
  const btn = { display: 'flex', alignItems: 'center', gap: 5, border: 'none', cursor: 'pointer', padding: '7px 12px', borderRadius: 10, fontSize: 12.5, fontWeight: 600, background: 'var(--color-bg-secondary)', color: 'var(--color-text)' }
  const locale = getLocale()

  return (
    <div>
      <div style={{ display: 'flex', gap: 6, marginBottom: 8, flexWrap: 'wrap' }}>
        {[['all', t('Alle')], ['contact', openContact > 0 ? `${t('Kontakt')} (${openContact})` : t('Kontakt')], ['feedback', t('Feedback')]].map(([v, label]) => (
          <button key={v} onClick={() => setCatFilter(v)} style={pill(catFilter === v)}>{label}</button>
        ))}
      </div>
      <div style={{ display: 'flex', gap: 6, marginBottom: 12, flexWrap: 'wrap' }}>
        {[[false, t('Offen ({n})', { n: byCat.length - doneCount })], [true, t('Erledigt ({n})', { n: doneCount })]].map(([v, label]) => (
          <button key={String(v)} onClick={() => setShowDone(v)} style={{ ...pill(showDone === v), background: showDone === v ? 'var(--color-accent-light)' : 'transparent', color: showDone === v ? 'var(--color-text)' : 'var(--color-text-secondary)', border: '1px solid var(--color-border)' }}>{label}</button>
        ))}
      </div>
      {shown.length === 0 && (
        <div style={{ textAlign: 'center', color: 'var(--color-text-secondary)', padding: '32px 0' }}>
          <Inbox size={28} style={{ opacity: 0.5 }} />
          <p style={{ margin: '8px 0 0', fontSize: 13 }}>{t('Keine Nachrichten.')}</p>
        </div>
      )}
      {shown.map(item => {
        const cat = FEEDBACK_CATEGORIES.find(c => c.key === item.category)
        const isContact = item.category === 'contact'
        const name = item.author?.full_name || item.author?.username || t('Unbekannt')
        return (
          <div key={item.id} style={{ background: 'var(--color-white)', border: '1px solid var(--color-border)', borderRadius: 16, padding: 14, marginBottom: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
              <span style={{ flexShrink: 0, fontSize: 11, fontWeight: 700, padding: '3px 9px', borderRadius: 999, background: isContact ? 'var(--color-accent)' : 'var(--color-accent-light)', color: isContact ? '#000' : 'var(--color-text)' }}>{t(cat?.label || 'Feedback')}</span>
              <span style={{ flex: 1, minWidth: 0, fontSize: 13, fontWeight: 600, color: 'var(--color-text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {name}{item.author?.username ? <span style={{ fontWeight: 400, color: 'var(--color-text-secondary)' }}> · @{item.author.username}</span> : null}
              </span>
              <span style={{ flexShrink: 0, fontSize: 11, color: 'var(--color-text-tertiary)' }}>{new Date(item.created_at).toLocaleString(locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>
            </div>
            {item.subject && <p style={{ fontSize: 15, fontWeight: 700, color: 'var(--color-text)', margin: '0 0 4px', wordBreak: 'break-word' }}>{item.subject}</p>}
            <p style={{ fontSize: 14, color: 'var(--color-text)', margin: '0 0 10px', lineHeight: 1.5, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{item.message}</p>
            {item.contact_email && (
              <a href={`mailto:${item.contact_email}`} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, maxWidth: '100%', fontSize: 12.5, color: 'var(--color-accent-dark)', textDecoration: 'none', margin: '0 0 10px', wordBreak: 'break-all' }}>
                <Mail size={13} style={{ flexShrink: 0 }} /> {item.contact_email}
              </a>
            )}
            {item.image_paths?.length > 0 && (
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
                {item.image_paths.map(p => urls[p] && (
                  <a key={p} href={urls[p]} target="_blank" rel="noreferrer"><img src={urls[p]} alt="" loading="lazy" style={{ width: 84, height: 84, objectFit: 'cover', borderRadius: 10 }} /></a>
                ))}
              </div>
            )}
            {item.app_info && <p style={{ fontSize: 10, color: 'var(--color-text-tertiary)', margin: '0 0 8px', wordBreak: 'break-all' }}>{item.app_info}</p>}
            <FeedbackThread feedbackId={item.id} open={item.status === 'open'} mailTo={item.email_reply && item.contact_email ? { email: item.contact_email, subject: `Re: ${item.subject || 'Oikos Connect'}` } : null} />
            <div style={{ display: 'flex', gap: 8, marginTop: 12, paddingTop: 10, borderTop: '1px solid var(--color-border)' }}>
              <button onClick={() => setStatus(item, item.status === 'open' ? 'done' : 'open')} style={btn}>
                {item.status === 'open' ? <><CheckCircle2 size={14} /> {t('Erledigt')}</> : <><RotateCcw size={14} /> {t('Wieder öffnen')}</>}
              </button>
              <button onClick={() => remove(item)} style={{ ...btn, color: 'var(--color-error)' }}>
                <Trash2 size={14} /> {t('Löschen')}
              </button>
            </div>
          </div>
        )
      })}
    </div>
  )
}
