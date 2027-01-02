import { useState } from 'react'
import { Trash2 } from 'lucide-react'
import Sheet from '../engage/Sheet'
import { useAuth } from '../../hooks/useAuth'
import { useToast } from '../../context/ToastContext'
import { deleteCreed } from '../../lib/creedConfessions'
import { useT } from '../../i18n'

const button = { height: 46, borderRadius: 14, fontSize: 15, fontWeight: 700 }

// Nachfrage vor dem Löschen eines eigenen Bekenntnisses: sagt, was mit verschwindet.
export default function CreedDeleteSheet({ creed, onClose, onDeleted }) {
  const { t } = useT()
  const { user } = useAuth()
  const { showToast } = useToast()
  const [busy, setBusy] = useState(false)

  async function remove() {
    setBusy(true)
    try {
      await deleteCreed(user.id, creed)
    } catch {
      showToast(t('Fehler beim Löschen'), 'error')
      setBusy(false)
      return
    }
    showToast(t('Bekenntnis gelöscht'))
    onDeleted(creed.id)
  }

  return (
    <Sheet onClose={onClose} label={t('Bekenntnis löschen?')} locked={busy}>
      <p style={{ fontSize: 19, fontWeight: 700, color: 'var(--color-text)' }}>{t('Bekenntnis löschen?')}</p>
      <p style={{ fontSize: 15, lineHeight: 1.5, marginTop: 8, color: 'var(--color-text)' }}>„{creed.title}“</p>
      <p style={{ fontSize: 14, lineHeight: 1.55, marginTop: 8, color: 'var(--color-text-secondary)' }}>
        {t('Text, Aufnahmen, Kommentare und dein Verlauf werden endgültig gelöscht.')}
        {creed.adoption_count > 0 && ' ' + t('Wer es angepinnt hat, sieht es dann nicht mehr. Eigene Kopien anderer bleiben.')}
      </p>
      <div className="flex gap-2" style={{ marginTop: 20 }}>
        <button onClick={onClose} disabled={busy} className="flex-1" style={{ ...button, backgroundColor: 'var(--color-fill)', color: 'var(--color-text)' }}>{t('Abbrechen')}</button>
        <button onClick={remove} disabled={busy} className="flex-1 flex items-center justify-center gap-2" style={{ ...button, backgroundColor: 'var(--color-error-bg)', color: 'var(--color-error-text)', border: '1px solid var(--color-error)' }}>
          <Trash2 size={17} /> {busy ? t('Lösche…') : t('Löschen')}
        </button>
      </div>
    </Sheet>
  )
}
