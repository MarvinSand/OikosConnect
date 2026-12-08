import { useCallback, useEffect, useState } from 'react'
import { CheckCircle2, Trash2, RotateCcw } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../hooks/useAuth'
import { useToast } from '../../context/ToastContext'
import { useT, getLang } from '../../i18n'
import FeedbackThread from './FeedbackThread'
import { FEEDBACK_BUCKET, FEEDBACK_CATEGORIES } from './FeedbackSheet'

// Moderatorenbereich: alle Feedback-Einträge mit Absender und Bildern.
export default function FeedbackAdminList() {
  const { t } = useT()
  const { user } = useAuth()
  const { showToast } = useToast()
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [showDone, setShowDone] = useState(false)
  const [urls, setUrls] = useState({})

  const load = useCallback(async () => {
    setLoading(true)
    const { data, error } = await supabase.from('app_feedback')
      .select('id, user_id, category, message, image_paths, app_info, status, created_at')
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

  const shown = items.filter(i => showDone ? i.status === 'done' : i.status === 'open')
  const doneCount = items.filter(i => i.status === 'done').length

  if (loading) return <p style={{ textAlign: 'center', color: 'var(--color-text-secondary)' }}>{t('Laden…')}</p>

  return (
    <div>
      <div style={{ display: 'flex', gap: 6, marginBottom: 10 }}>
        {[[false, t('Offen ({n})', { n: items.length - doneCount })], [true, t('Erledigt ({n})', { n: doneCount })]].map(([v, label]) => (
          <button key={String(v)} onClick={() => setShowDone(v)} style={{ border: 'none', cursor: 'pointer', padding: '5px 12px', borderRadius: 20, fontSize: 12, fontWeight: 600, background: showDone === v ? 'var(--color-accent)' : 'var(--color-bg-secondary)', color: showDone === v ? 'white' : 'var(--color-text)' }}>{label}</button>
        ))}
      </div>
      {shown.length === 0 && <p style={{ textAlign: 'center', color: 'var(--color-text-secondary)', fontStyle: 'italic' }}>{t('Kein Feedback.')}</p>}
      {shown.map(item => {
        const cat = FEEDBACK_CATEGORIES.find(c => c.key === item.category)
        return (
          <div key={item.id} style={{ background: 'var(--color-white)', border: '1px solid var(--color-border)', borderRadius: 14, padding: 12, marginBottom: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'var(--color-text-secondary)', marginBottom: 6 }}>
              <span style={{ fontWeight: 700, padding: '2px 8px', borderRadius: 10, background: 'var(--color-accent-light)', color: 'var(--color-text)' }}>{t(cat?.label || 'Feedback')}</span>
              <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {item.author?.full_name || item.author?.username || t('Unbekannt')}{item.author?.username ? ` · @${item.author.username}` : ''}
              </span>
              <span>{new Date(item.created_at).toLocaleString(getLang() === 'en' ? 'en-US' : 'de-DE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>
            </div>
            <p style={{ fontSize: 14, color: 'var(--color-text)', margin: '0 0 8px', lineHeight: 1.5, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{item.message}</p>
            {item.image_paths?.length > 0 && (
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
                {item.image_paths.map(p => urls[p] && (
                  <a key={p} href={urls[p]} target="_blank" rel="noreferrer"><img src={urls[p]} alt="" loading="lazy" style={{ width: 84, height: 84, objectFit: 'cover', borderRadius: 10 }} /></a>
                ))}
              </div>
            )}
            {item.app_info && <p style={{ fontSize: 10, color: 'var(--color-text-tertiary)', margin: '0 0 8px', wordBreak: 'break-all' }}>{item.app_info}</p>}
            <FeedbackThread feedbackId={item.id} open={item.status === 'open'} />
            <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
              <button onClick={() => setStatus(item, item.status === 'open' ? 'done' : 'open')} style={{ display: 'flex', alignItems: 'center', gap: 5, border: 'none', cursor: 'pointer', padding: '6px 12px', borderRadius: 10, fontSize: 12, fontWeight: 600, background: 'var(--color-bg-secondary)', color: 'var(--color-text)' }}>
                {item.status === 'open' ? <><CheckCircle2 size={14} /> {t('Erledigt')}</> : <><RotateCcw size={14} /> {t('Wieder öffnen')}</>}
              </button>
              <button onClick={() => remove(item)} style={{ display: 'flex', alignItems: 'center', gap: 5, border: 'none', cursor: 'pointer', padding: '6px 12px', borderRadius: 10, fontSize: 12, fontWeight: 600, background: 'var(--color-bg-secondary)', color: 'var(--color-text)' }}>
                <Trash2 size={14} /> {t('Löschen')}
              </button>
            </div>
          </div>
        )
      })}
    </div>
  )
}
