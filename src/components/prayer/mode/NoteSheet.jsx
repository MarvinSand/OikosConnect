import { useState } from 'react'
import { Lock } from 'lucide-react'
import { useT } from '../../../i18n'
import { useToast } from '../../../context/ToastContext'
import { NOTE_MAX } from '../../../lib/privateNotes'
import { haptic } from '../../../lib/haptics'
import Sheet from '../../engage/Sheet'
import './mode.css'

// Private Notiz zu einem Gebet schreiben. dark = false außerhalb des Gebetsmodus.
export default function NoteSheet({ title, initial = '', onSave, onClose, dark = true }) {
  const { t } = useT()
  const { showToast } = useToast()
  const [text, setText] = useState(initial)
  const [busy, setBusy] = useState(false)
  async function save(value) {
    setBusy(true)
    try { await onSave(value); haptic('success'); onClose() } catch { showToast(t('Die Notiz konnte nicht gespeichert werden.'), 'error'); setBusy(false) }
  }
  return (
    <Sheet {...(dark ? { night: true, layer: 200 } : {})} label={t('Deine Notiz')} onClose={onClose}>
      <h2 className="pm-sh">{t('Deine Notiz')}</h2>
      <p className="pm-sub lock"><Lock size={14} style={{ flexShrink: 0 }} /><span>{t('Nur du siehst sie.')}{title ? ` ${t('Zu „{title}“', { title })}` : ''}</span></p>
      <textarea className="pm-input" autoFocus onFocus={e => e.target.setSelectionRange(e.target.value.length, e.target.value.length)} rows={6} maxLength={NOTE_MAX} value={text} onChange={e => setText(e.target.value)} placeholder={t('Was hat Gott dir gezeigt? Was möchtest du dir merken?')} />
      <button type="button" className="pm-btn" disabled={busy || !text.trim() || text === initial} onClick={() => save(text)}>{busy ? t('Speichern…') : t('Speichern')}</button>
      {initial && <button type="button" className="pm-textbtn" disabled={busy} onClick={() => save('')}>{t('Notiz löschen')}</button>}
    </Sheet>
  )
}
