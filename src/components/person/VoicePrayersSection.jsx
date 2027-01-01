import { lazy, Suspense, useEffect, useState } from 'react'
import { Lock, Mic, Trash2 } from 'lucide-react'
import { useAuth } from '../../hooks/useAuth'
import { useToast } from '../../context/ToastContext'
import { getLocale, tr, useT } from '../../i18n'
import { haptic } from '../../lib/haptics'
import { deleteVoicePrayer, loadVoicePrayers } from '../../lib/voicePrayers'
import VoicePlayer from '../common/VoicePlayer'
import './voicePrayers.css'

const VoicePrayerSheet = lazy(() => import('../prayer/mode/ModeSheets').then(m => ({ default: m.VoicePrayerSheet })))
const FIRST = 5

const dayKey = d => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`
function dayLabel(d) {
  const now = new Date()
  if (dayKey(d) === dayKey(now)) return tr('Heute')
  if (dayKey(d) === dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1))) return tr('Gestern')
  return d.toLocaleDateString(getLocale(), { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' })
}
// [{ key, label, items }], neueste zuerst
function byDay(rows) {
  const days = []
  for (const r of rows) {
    const at = new Date(r.at); const key = dayKey(at)
    if (days.at(-1)?.key !== key) days.push({ key, label: dayLabel(at), items: [] })
    days.at(-1).items.push({ ...r, time: at.toLocaleTimeString(getLocale(), { hour: '2-digit', minute: '2-digit' }) })
  }
  return days
}

// Eingesprochene Gebete für eine Person der eigenen Oikos Map, nach Tagen sortiert
export default function VoicePrayersSection({ personId, personName }) {
  const { t } = useT()
  const { user } = useAuth()
  const { showToast } = useToast()
  const [rows, setRows] = useState(null)
  const [failed, setFailed] = useState(false)
  const [all, setAll] = useState(false)
  const [recording, setRecording] = useState(false)

  useEffect(() => {
    let off = false
    setRows(null); setFailed(false); setAll(false)
    loadVoicePrayers(personId).then(r => { if (!off) setRows(r) }).catch(() => { if (!off) { setRows([]); setFailed(true) } })
    return () => { off = true }
  }, [personId])

  async function remove(row) {
    if (!window.confirm(t('Dieses gesprochene Gebet löschen?'))) return
    try { await deleteVoicePrayer(row); setRows(list => list.filter(r => r.id !== row.id)) } catch { showToast(t('Löschen fehlgeschlagen'), 'error') }
  }

  const shown = all ? rows : rows?.slice(0, FIRST)
  return (
    <section className="vp">
      <div className="vp-head">
        <h4>{t('Gesprochene Gebete')}{rows?.length > 0 && <span>{rows.length}</span>}</h4>
        <button type="button" onClick={() => { haptic('light'); setRecording(true) }}><Mic size={14} />{t('Aufnehmen')}</button>
      </div>
      <p className="vp-private"><Lock size={12} />{t('Nur du kannst sie hören.')}</p>

      {!rows ? <div className="vp-skel" /> : rows.length === 0 ? (
        <p className="vp-empty">{failed ? t('Die Aufnahmen konnten nicht geladen werden.') : t('Sprich ein Gebet für {name} ein. Hier findest du es mit Datum und Uhrzeit wieder.', { name: personName })}</p>
      ) : byDay(shown).map(day => (
        <div key={day.key} className="vp-day">
          <h5>{day.label}</h5>
          {day.items.map(r => (
            <div key={r.id} className="vp-item">
              <div className="vp-line">
                <time dateTime={r.at}>{t('{time} Uhr', { time: r.time })}</time>
                <span>{r.title || t('Freies Gebet')}</span>
                <button type="button" onClick={() => remove(r)} aria-label={t('Gebet von {time} Uhr löschen', { time: r.time })}><Trash2 size={15} /></button>
              </div>
              <VoicePlayer src={r.url} duration={r.duration} maxWidth="100%" />
            </div>
          ))}
        </div>
      ))}
      {rows?.length > FIRST && !all && <button type="button" className="vp-all" onClick={() => setAll(true)}>{t('Alle anzeigen ({n})', { n: rows.length })}</button>}

      {recording && (
        <Suspense fallback={null}>
          <VoicePrayerSheet dark={false} personId={personId} name={personName} userId={user?.id} title={t('Dein Gebet bleibt bei dir.')} onClose={() => setRecording(false)}
            onSent={rec => { setRecording(false); setRows(list => [rec, ...(list || [])]); showToast(t('Bei {name} gespeichert', { name: personName }), 'success') }} />
        </Suspense>
      )}
    </section>
  )
}
