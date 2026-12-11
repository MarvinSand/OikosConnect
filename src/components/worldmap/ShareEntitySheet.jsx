import { useState } from 'react'
import { X, Link2, Send, Check, Newspaper } from 'lucide-react'
import BodyPortal from '../common/BodyPortal'
import ForwardSheet from '../prayer/ForwardSheet'
import { useToast } from '../../context/ToastContext'
import { shareExternal } from '../../lib/shareLinks'
import { useT } from '../../i18n'

// Teilen-Sheet für Events/Gemeinden: in der App (Geschwister + Communities)
// oder als Link außerhalb (System-Teilen / kopieren).
export default function ShareEntitySheet({ title, heading, text, url, onClose, onFeed }) {
  const { t } = useT()
  const { showToast } = useToast()
  const [forward, setForward] = useState(false)
  const [copied, setCopied] = useState(false)

  if (forward) {
    return (
      <ForwardSheet
        previewTitle={title}
        withCommunities
        layer={10000}
        buildMessage={() => ({ type: 'text', text: `${text}\n\n${url}` })}
        onClose={onClose}
      />
    )
  }

  async function system() {
    const r = await shareExternal({ title, text, url })
    if (r === 'copied') showToast(t('Link kopiert ✓'))
    if (r !== 'cancelled') onClose()
  }
  async function copy() {
    try { await navigator.clipboard.writeText(url); setCopied(true); showToast(t('Link kopiert ✓')); setTimeout(onClose, 700) }
    catch { showToast(t('Link konnte nicht kopiert werden'), 'error') }
  }
  const row = { display: 'flex', alignItems: 'center', gap: 12, width: '100%', padding: '13px 14px', borderRadius: 14, border: '1.5px solid var(--color-warm-3)', background: 'var(--color-bg)', cursor: 'pointer', textAlign: 'left' }
  const icon = bg => ({ width: 36, height: 36, borderRadius: '50%', backgroundColor: bg, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 })
  const h = { fontFamily: 'Lora, serif', fontSize: 14, fontWeight: 700, color: 'var(--color-text)', margin: 0 }
  const sub = { fontFamily: 'Lora, serif', fontSize: 12, color: 'var(--color-text-muted)', margin: 0 }

  return (
    <BodyPortal>
      <div onClick={onClose} style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.4)', zIndex: 10000 }} />
      <div style={{
        position: 'fixed', bottom: 0, left: '50%', transform: 'translateX(-50%)', width: '100%', maxWidth: 480,
        backgroundColor: 'var(--color-white)', borderRadius: '20px 20px 0 0', zIndex: 10001,
        padding: '16px 20px calc(24px + env(safe-area-inset-bottom, 0px))', animation: 'sheetSlideUp 0.3s ease-out',
      }}>
        <div style={{ width: 36, height: 4, borderRadius: 2, backgroundColor: 'var(--color-warm-3)', margin: '0 auto 16px' }} />
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
          <h3 style={{ fontFamily: 'Lora, serif', fontSize: 19, fontWeight: 700, color: 'var(--color-text)', margin: 0 }}>{heading}</h3>
          <button onClick={onClose} aria-label={t('Schließen')} style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'var(--color-text-muted)', padding: 4 }}><X size={18} /></button>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <button onClick={() => setForward(true)} style={row}>
            <div style={icon('var(--color-accent-light)')}><Send size={16} color="var(--color-accent-dark)" /></div>
            <div style={{ flex: 1 }}><p style={h}>{t('In der App teilen')}</p><p style={sub}>{t('An Geschwister oder in Communities senden')}</p></div>
          </button>
          {onFeed && (
            <button onClick={onFeed} style={row}>
              <div style={icon('var(--color-accent-light)')}><Newspaper size={16} color="var(--color-accent-dark)" /></div>
              <div style={{ flex: 1 }}><p style={h}>{t('Im Feed teilen')}</p><p style={sub}>{t('Als Beitrag für deine Geschwister')}</p></div>
            </button>
          )}
          <button onClick={system} style={row}>
            <div style={icon('var(--color-warm-4)')}><Link2 size={16} color="var(--color-warm-1)" /></div>
            <div style={{ flex: 1 }}><p style={h}>{t('Außerhalb teilen')}</p><p style={sub}>{t('Link per Messenger, E-Mail … senden – auch an Leute ohne App')}</p></div>
          </button>
          <button onClick={copy} style={row}>
            <div style={icon('var(--color-warm-4)')}>{copied ? <Check size={16} color="var(--color-warm-1)" /> : <Link2 size={16} color="var(--color-warm-1)" />}</div>
            <div style={{ flex: 1, minWidth: 0 }}><p style={h}>{t('Link kopieren')}</p><p style={{ ...sub, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{url}</p></div>
          </button>
        </div>
      </div>
    </BodyPortal>
  )
}
