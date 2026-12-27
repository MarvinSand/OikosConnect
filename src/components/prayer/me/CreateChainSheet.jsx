import { useState } from 'react'
import Sheet from '../../engage/Sheet'
import ChainLinks from './ChainLinks'
import { useT } from '../../../i18n'
import { useToast } from '../../../context/ToastContext'
import { haptic } from '../../../lib/haptics'
import { CHAIN_GOALS, CHAIN_IDEAS, chainError, createChain } from '../../../lib/chains'
import '../../engage/engage.css'
import './me.css'

// Neue Gebetskette starten. communities: [{ id, name }] – bei nur einer entfällt die Auswahl.
export default function CreateChainSheet({ communities = [], onCreated, onClose }) {
  const { t } = useT()
  const { showToast } = useToast()
  const [community, setCommunity] = useState(communities.length === 1 ? communities[0].id : null)
  const [emoji, setEmoji] = useState('⛪')
  const [title, setTitle] = useState('')
  const [text, setText] = useState('')
  const [goal, setGoal] = useState(7)
  const [busy, setBusy] = useState(false)
  const ready = community && title.trim().length >= 2

  async function start() {
    if (!ready || busy) return
    setBusy(true)
    try {
      const chain = await createChain({ communityId: community, title: title.trim(), description: text.trim(), emoji, goal })
      haptic('success')
      showToast(t('Gebetskette gestartet. Die anderen bekommen eine Nachricht.'))
      onCreated?.(chain)
      onClose()
    } catch (e) { showToast(chainError(e), 'error'); setBusy(false) }
  }

  const label = { display: 'block', margin: '18px 0 8px', fontSize: 13, fontWeight: 700, color: 'var(--color-text-secondary)' }
  return (
    <Sheet onClose={onClose} label={t('Gebetskette starten')}>
      <h2 style={{ margin: '4px 0 6px', fontSize: 22, fontWeight: 800, letterSpacing: '-.02em' }}>{t('Gebetskette starten')}</h2>
      <p style={{ margin: 0, fontSize: 14.5, lineHeight: 1.45, color: 'var(--color-text-secondary)' }}>{t('Jeden Tag betet mindestens einer von euch, dann wächst die Kette. Vergesst ihr einen Tag, beginnt sie von vorn.')}</p>

      {communities.length > 1 && (
        <>
          <span style={label}>{t('In welcher Community?')}</span>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {communities.map(c => <button key={c.id} type="button" className="eg-chip" aria-pressed={community === c.id} onClick={() => setCommunity(c.id)}>{c.name}</button>)}
          </div>
        </>
      )}

      <span style={label}>{t('Wofür betet ihr?')}</span>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span className="chain-emoji" aria-hidden="true" style={{ width: 50, height: 50 }}>{emoji}</span>
        <input className="eg-input" value={title} maxLength={80} onChange={e => setTitle(e.target.value)} placeholder={t('Zum Beispiel: Für unsere Stadt')} aria-label={t('Wofür betet ihr?')} style={{ flex: 1, minWidth: 0, padding: '13px 15px', fontSize: 16 }} />
      </div>
      <div className="hide-scrollbar" style={{ display: 'flex', gap: 8, margin: '10px -20px 0', padding: '0 20px', overflowX: 'auto' }}>
        {CHAIN_IDEAS.map(([e, name]) => (
          <button key={name} type="button" className="eg-chip" aria-pressed={title === t(name)} style={{ flexShrink: 0, whiteSpace: 'nowrap' }} onClick={() => { haptic('light'); setEmoji(e); setTitle(t(name)) }}>{e} {t(name)}</button>
        ))}
      </div>
      <textarea className="eg-input" rows={2} maxLength={400} value={text} onChange={e => setText(e.target.value)} placeholder={t('Ein paar Worte dazu (freiwillig)')} aria-label={t('Beschreibung')} style={{ marginTop: 10, fontSize: 15.5 }} />

      <span style={label}>{t('Wie viele Tage?')}</span>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 8 }}>
        {CHAIN_GOALS.map(n => <button key={n} type="button" className="eg-chip" aria-pressed={goal === n} aria-label={t('{n} Tage', { n })} style={{ textAlign: 'center', fontSize: 16, fontWeight: 700, padding: '10px 4px' }} onClick={() => { haptic('light'); setGoal(n) }}>{n}</button>)}
      </div>
      <div style={{ margin: '16px 0 18px' }}><ChainLinks total={goal} done={0} todayOpen size={goal > 14 ? 28 : 32} /></div>
      <button type="button" className="eg-btn wide" disabled={!ready || busy} onClick={start}>{busy ? t('Wird gestartet …') : t('Kette starten')}</button>
    </Sheet>
  )
}
