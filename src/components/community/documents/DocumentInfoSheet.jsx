import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { supabase } from '../../../lib/supabase'
import { useT } from '../../../i18n'
import BodyPortal from '../../common/BodyPortal'
import SheetHandle from '../../common/SheetHandle'

const LABEL = { created: 'hat das Dokument erstellt', edited: 'hat den Inhalt bearbeitet', renamed: 'hat umbenannt', moved: 'hat in einen anderen Ordner verschoben', visibility: 'hat die Freigabe geändert' }

// Details & Verlauf: erstellt von, zuletzt bearbeitet von, Liste der Änderungen
export default function DocumentInfoSheet({ doc, onClose }) {
  const { t } = useT()
  const [log, setLog] = useState(null)
  const [names, setNames] = useState({})

  useEffect(() => {
    let alive = true
    ;(async () => {
      const { data } = await supabase.from('community_document_activity').select('id, user_id, action, detail, created_at')
        .eq('document_id', doc.id).order('created_at', { ascending: false }).limit(50)
      const rows = data || []
      const ids = [...new Set([doc.created_by, doc.updated_by, ...rows.map(r => r.user_id)].filter(Boolean))]
      let map = {}
      if (ids.length) {
        const { data: ps } = await supabase.from('profiles').select('id, full_name, username').in('id', ids)
        for (const p of ps || []) map[p.id] = p.full_name || p.username
      }
      if (alive) { setNames(map); setLog(rows) }
    })()
    return () => { alive = false }
  }, [doc.id, doc.created_by, doc.updated_by])

  const nm = id => (id && names[id]) || t('Unbekannt')
  const fmt = d => new Date(d).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })
  const row = (label, value) => (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '7px 0', borderBottom: '1px solid var(--color-border)', fontSize: 13.5 }}>
      <span style={{ color: 'var(--color-text-muted)' }}>{label}</span>
      <span style={{ color: 'var(--color-text)', textAlign: 'right' }}>{value}</span>
    </div>
  )
  return (
    <BodyPortal>
      <div onClick={onClose} style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.45)', zIndex: 80 }} />
      <div style={{ position: 'fixed', left: '50%', transform: 'translateX(-50%)', bottom: 0, width: '100%', maxWidth: 480, maxHeight: '85dvh', zIndex: 81,
        backgroundColor: 'var(--color-bg)', borderRadius: '20px 20px 0 0', display: 'flex', flexDirection: 'column', boxShadow: '0 -8px 30px rgba(0,0,0,0.3)' }}>
          <SheetHandle onClose={onClose} margin="10px auto 0" />
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '16px 18px 8px' }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontFamily: 'var(--font-ui)', fontSize: 17, fontWeight: 700, color: 'var(--color-text)' }}>{t('Details & Verlauf')}</div>
            <div style={{ fontSize: 12.5, color: 'var(--color-text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{doc.title}</div>
          </div>
          <button onClick={onClose} aria-label={t('Schließen')} style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'var(--color-text)', padding: 6 }}><X size={20} /></button>
        </div>
        <div style={{ overflowY: 'auto', padding: '4px 18px calc(18px + env(safe-area-inset-bottom, 0px))' }}>
          {row(t('Erstellt von'), nm(doc.created_by))}
          {row(t('Erstellt am'), fmt(doc.created_at))}
          {row(t('Zuletzt bearbeitet von'), doc.updated_by ? nm(doc.updated_by) : '—')}
          {row(t('Zuletzt geändert'), fmt(doc.updated_at))}
          <div style={{ fontFamily: 'var(--font-ui)', fontSize: 14, fontWeight: 700, color: 'var(--color-text)', margin: '16px 0 6px' }}>{t('Verlauf')}</div>
          {log === null && <div style={{ fontSize: 13, color: 'var(--color-text-muted)' }}>{t('Lädt …')}</div>}
          {log && log.length === 0 && <div style={{ fontSize: 13, color: 'var(--color-text-muted)' }}>{t('Noch keine Einträge.')}</div>}
          {log && log.map(r => (
            <div key={r.id} style={{ padding: '7px 0', borderBottom: '1px solid var(--color-border)', fontSize: 13.5, color: 'var(--color-text)' }}>
              <b>{nm(r.user_id)}</b> {t(LABEL[r.action] || r.action)}{r.detail && r.action === 'renamed' ? `: ${r.detail}` : ''}
              <div style={{ fontSize: 12, color: 'var(--color-text-muted)' }}>{fmt(r.created_at)}</div>
            </div>
          ))}
          <div style={{ fontSize: 11.5, color: 'var(--color-text-muted)', marginTop: 12 }}>{t('Bearbeitungen werden pro Person zusammengefasst (alle 10 Minuten ein Eintrag). Welche Textstellen sich geändert haben, wird nicht gespeichert.')}</div>
        </div>
      </div>
    </BodyPortal>
  )
}
