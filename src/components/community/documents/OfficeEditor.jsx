import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { supabase } from '../../../lib/supabase'
import { useT } from '../../../i18n'

// Vollbild-Editor für Word/Excel/PowerPoint-Dateien (Collabora Online per iframe, WOPI über Edge Function `office-wopi`).
export default function OfficeEditor({ doc, onClose }) {
  const { t } = useT()
  const [url, setUrl] = useState(null)
  const [error, setError] = useState(null)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    let alive = true
    supabase.functions.invoke('office-wopi/session', { body: { documentId: doc.id } }).then(({ data, error: err }) => {
      if (!alive) return
      if (err || !data?.url) setError(err?.context?.status === 415 ? 'unsupported' : 'failed')
      else setUrl(data.url)
    })
    return () => { alive = false }
  }, [doc.id])

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 90, backgroundColor: 'var(--color-bg)', display: 'flex', flexDirection: 'column', paddingTop: 'env(safe-area-inset-top)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px', borderBottom: '1px solid var(--color-border)' }}>
        <button onClick={onClose} aria-label={t('Schließen')} style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'var(--color-text)', padding: 4, display: 'flex' }}><X size={22} /></button>
        <div style={{ flex: 1, minWidth: 0, fontFamily: 'var(--font-ui)', fontSize: 15, fontWeight: 700, color: 'var(--color-text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{doc.title}</div>
      </div>
      <div style={{ flex: 1, minHeight: 0, position: 'relative' }}>
        {url && <iframe title={doc.title} src={url} onLoad={() => setTimeout(() => setReady(true), 2500)} allow="clipboard-read; clipboard-write" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', border: 'none' }} />}
        {url && !ready && !error && (
          <div style={{ position: 'absolute', inset: 0, zIndex: 1, backgroundColor: 'var(--color-bg)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24, textAlign: 'center', pointerEvents: 'none' }}>
            <div style={{ width: 30, height: 30, borderRadius: '50%', border: '3px solid var(--color-border)', borderTopColor: 'var(--color-accent)', animation: 'oikos-spin 0.9s linear infinite' }} />
            <div style={{ fontFamily: 'var(--font-ui)', fontSize: 14, color: 'var(--color-text-secondary)' }}>{t('Dokument wird geöffnet …')}<br /><span style={{ fontSize: 12, color: 'var(--color-text-muted)' }}>{t('Beim ersten Mal kann das einige Sekunden dauern.')}</span></div>
          </div>
        )}
        {!url && !error && <div style={{ padding: 24, textAlign: 'center', color: 'var(--color-text-secondary)', fontSize: 14 }}>{t('Editor wird geladen …')}</div>}
        {error && <div style={{ padding: 24, textAlign: 'center', color: 'var(--color-text-secondary)', fontSize: 14 }}>{error === 'unsupported' ? t('Dieser Dateityp kann nicht bearbeitet werden.') : t('Editor konnte nicht geöffnet werden.')}</div>}
      </div>
    </div>
  )
}
