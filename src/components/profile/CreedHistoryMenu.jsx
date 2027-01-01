import { Globe, Lock, Trash2 } from 'lucide-react'
import { useT, getLocale } from '../../i18n'
import './creedRow.css'

function formatConfessedAt(iso) {
  const d = new Date(iso)
  return `${d.toLocaleDateString(getLocale(), { day: 'numeric', month: 'short', year: 'numeric' })} · ${d.toLocaleTimeString(getLocale(), { hour: '2-digit', minute: '2-digit' })}`
}

const OPTIONS = [
  { key: false, label: 'Privat', icon: Lock },
  { key: true, label: 'Öffentlich', icon: Globe },
]

// Menü am Pfeil neben „12× bekannt“: wer mein Bekennen sieht, darunter der eigene Verlauf.
// Andere sehen höchstens, dass, wie oft und wann zuletzt. Der ganze Verlauf bleibt immer bei mir.
export default function CreedHistoryMenu({ history, shown, onToggleShown, creedPrivate, onDelete }) {
  const { t } = useT()
  const open = shown && !creedPrivate
  return (
    <div className="cr-menu">
      <p className="cr-menu-h">{t('Wer sieht dein Bekennen?')}</p>
      {!creedPrivate && (
        <div className="cr-seg" role="group" aria-label={t('Wer sieht dein Bekennen?')}>
          {OPTIONS.map(({ key, label, icon: Icon }) => (
            <button key={label} type="button" aria-pressed={open === key} onClick={() => { if (open !== key) onToggleShown() }}>
              <Icon size={13} /> {t(label)}
            </button>
          ))}
        </div>
      )}
      <p className="cr-menu-t">
        {creedPrivate ? t('Nur du, weil dieses Bekenntnis privat ist.')
          : open ? t('Andere sehen, dass du es bekennst, wie oft und wann zuletzt.')
            : t('Nur du siehst, ob, wie oft und wann du es bekennst.')}
      </p>

      <p className="cr-menu-h line">{t('Dein Verlauf')} <span>{t('siehst nur du')}</span></p>
      <div className="cr-log">
        {!history && <p>{t('Lädt…')}</p>}
        {history?.length === 0 && <p>{t('Noch nicht abgehakt.')}</p>}
        {history?.map(h => (
          <div key={h.id}>
            <p>{formatConfessedAt(h.confessed_at)}</p>
            <button type="button" onClick={() => onDelete?.(h.id)} title={t('Eintrag entfernen')} aria-label={t('Eintrag entfernen')}><Trash2 size={14} /></button>
          </div>
        ))}
      </div>
    </div>
  )
}
