import { useState } from 'react'
import BodyPortal from '../common/BodyPortal'
import StudyCommunityFields from './StudyCommunityFields'
import SheetHandle from '../common/SheetHandle'
import { useToast } from '../../context/ToastContext'
import { supabase } from '../../lib/supabase'
import { useT } from '../../i18n'

// Leitung: Bibelstudium mit einer Community verbinden, wechseln oder trennen.
export default function StudyCommunitySheet({ room, onClose, onSaved }) {
  const { t } = useT()
  const { showToast } = useToast()
  const [value, setValue] = useState({ communityId: room.community_id || '', visibility: room.visibility === 'public' ? 'public' : 'community' })
  const [busy, setBusy] = useState(false)

  async function save() {
    if (busy) return
    setBusy(true)
    const { data, error } = await supabase.from('call_rooms')
      .update({ community_id: value.communityId || null, visibility: value.communityId ? value.visibility : 'public' })
      .eq('id', room.id).select('id')
    setBusy(false)
    if (error || !data?.length) { showToast(t('Speichern fehlgeschlagen'), 'error'); return }
    showToast(value.communityId ? t('Mit Community verbunden ✓') : t('Gespeichert ✓'))
    onSaved?.()
    onClose()
  }

  return (
    <BodyPortal>
      <div onClick={onClose} style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.4)', zIndex: 60 }} />
      <div role="dialog" aria-label={t('Mit Community verbinden')} style={{ position: 'fixed', bottom: 0, left: '50%', transform: 'translateX(-50%)', width: '100%', maxWidth: 480, maxHeight: '90vh', overflowY: 'auto', backgroundColor: 'var(--color-white)', borderRadius: '20px 20px 0 0', zIndex: 70, padding: '16px 20px calc(24px + env(safe-area-inset-bottom, 0px))', animation: 'sheetSlideUp 0.25s ease-out', display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div data-sheet-drag style={{ touchAction: 'none', margin: '-16px -20px 0', padding: '16px 20px 0' }}>
          <SheetHandle onClose={onClose} margin="0 auto 16px" />
          <h3 style={{ fontFamily: 'var(--font-ui)', fontSize: 18, fontWeight: 700, color: 'var(--color-text)', margin: 0 }}>{t('Mit Community verbinden')}</h3>
          <p style={{ fontSize: 13, color: 'var(--color-text-secondary)', margin: '4px 0 0' }}>{t('Das Bibelstudium erscheint dann im Tab „Bibelstudium“ der Community.')}</p>
        </div>
        <StudyCommunityFields value={value} onChange={setValue} current={room.community_id ? { id: room.community_id, name: room.communities?.name } : null} />
        <button onClick={save} disabled={busy} style={{ width: '100%', padding: '13px 0', borderRadius: 14, border: 'none', background: 'var(--color-accent)', color: 'var(--color-on-accent)', fontFamily: 'var(--font-ui)', fontSize: 15, fontWeight: 600, cursor: 'pointer', opacity: busy ? .6 : 1 }}>{t('Speichern')}</button>
      </div>
    </BodyPortal>
  )
}
