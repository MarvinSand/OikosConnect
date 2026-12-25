import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { MessageSquarePlus } from 'lucide-react'
import { useT } from '../../i18n'
import FeedbackSheet from './FeedbackSheet'

// Schmale Zeile ganz oben im Aktuelles-Tab.
export default function FeedbackButton() {
  const { t } = useT()
  const [open, setOpen] = useState(false)
  const [params, setParams] = useSearchParams()
  useEffect(() => {
    if (params.get('feedback') === 'open') {
      setOpen(true)
      const next = new URLSearchParams(params); next.delete('feedback')
      setParams(next, { replace: true })
    }
  }, [params, setParams])
  return (
    <>
      <button onClick={() => setOpen(true)} style={{
        display: 'flex', alignItems: 'center', gap: 10, width: '100%', border: '1.5px solid var(--color-border)', cursor: 'pointer',
        padding: '11px 14px', borderRadius: 14, backgroundColor: 'var(--color-surface)', textAlign: 'left',
      }}>
        <MessageSquarePlus size={18} color="var(--color-text)" />
        <span style={{ flex: 1 }}>
          <span style={{ display: 'block', fontFamily: 'var(--font-ui)', fontSize: 14, fontWeight: 700, color: 'var(--color-text)' }}>{t('Feedback senden')}</span>
          <span style={{ display: 'block', fontFamily: 'var(--font-ui)', fontSize: 12, color: 'var(--color-text-muted)' }}>{t('Ideen, Verbesserungen oder Fehler melden')}</span>
        </span>
      </button>
      {open && <FeedbackSheet onClose={() => setOpen(false)} />}
    </>
  )
}
