import { RECURRENCE_FREQ_OPTIONS, WEEKDAY_OPTIONS, intervalUnitLabel } from '../../lib/recurrence'
import CustomDatesEditor, { datesToIso, hasInvalidSlot } from '../worldmap/CustomDatesEditor'
import { useT } from '../../i18n'

// Termin-Einstellung eines Bibelstudiums – gleiche Optionen wie beim Event auf der Karte
// (Beginn/Ende, Wiederholung, Intervall, Wochentage, Serienende, Einzeltermine).
const C = {
  accent: 'var(--color-accent)', accentDark: 'var(--color-accent-dark)', text: 'var(--color-text)',
  textSec: 'var(--color-text-secondary)', textTer: 'var(--color-text-tertiary)', border: 'var(--color-border)',
  bg: 'var(--color-bg)', bgSec: 'var(--color-bg-secondary)',
}
const inp = {
  width: '100%', padding: '12px 13px', borderRadius: 12, border: `1.5px solid ${C.border}`,
  backgroundColor: C.bgSec, fontSize: 14, color: C.text, display: 'block', boxSizing: 'border-box',
}
const stepBtn = {
  width: 26, height: 26, borderRadius: 8, cursor: 'pointer', border: `1.5px solid ${C.border}`,
  background: C.bg, color: C.text, fontSize: 16, fontWeight: 700, lineHeight: 1,
  display: 'flex', alignItems: 'center', justifyContent: 'center',
}
const smallToggle = active => ({
  flex: 1, padding: '8px 0', borderRadius: 10, cursor: 'pointer',
  border: `1.5px solid ${active ? C.accent : C.border}`, background: active ? C.accent : C.bg,
  color: active ? 'var(--color-on-accent)' : C.textSec, fontSize: 12, fontWeight: active ? 700 : 500,
})

function toLocalInput(d) {
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}

export function emptySchedule() {
  const d = new Date(Date.now() + 86400000)
  d.setHours(20, 0, 0, 0)
  const e = new Date(d.getTime() + 90 * 60000)
  return {
    starts_at: toLocalInput(d), ends_at: toLocalInput(e),
    recurrence_freq: 'weekly', recurrence_interval: 1, recurrence_weekdays: [d.getDay()],
    recurrence_end_date: '', recurrence_dates: [],
  }
}

export function scheduleInvalid(s) {
  if (!s.starts_at) return true
  if (s.ends_at && new Date(s.ends_at) <= new Date(s.starts_at)) return true
  if (s.recurrence_freq === 'weekly' && s.recurrence_weekdays.length === 0) return true
  return s.recurrence_freq === 'custom' && hasInvalidSlot(s.recurrence_dates)
}

// DB-Zeile → Formular (zum Bearbeiten)
export function rowToSchedule(r) {
  if (!r?.starts_at) return emptySchedule()
  const loc = v => v ? toLocalInput(new Date(v)) : ''
  return {
    starts_at: loc(r.starts_at), ends_at: loc(r.ends_at),
    recurrence_freq: r.recurrence_freq || '', recurrence_interval: r.recurrence_interval || 1,
    recurrence_weekdays: r.recurrence_weekdays || [], recurrence_end_date: r.recurrence_end_date || '',
    recurrence_dates: Array.isArray(r.recurrence_dates)
      ? r.recurrence_dates.map(d => typeof d === 'string' ? { start: loc(d), end: '' } : { start: loc(d.start), end: loc(d.end) }) : [],
  }
}

// Formular → DB-Spalten von call_rooms (gleiche Regeln wie bei Karten-Events)
export function scheduleToRow(s) {
  const f = s.recurrence_freq
  return {
    starts_at: new Date(s.starts_at).toISOString(),
    ends_at: s.ends_at ? new Date(s.ends_at).toISOString() : null,
    recurrence_freq: f || null,
    recurrence_interval: f && f !== 'custom' ? (Number(s.recurrence_interval) || 1) : null,
    recurrence_weekdays: f === 'weekly' ? s.recurrence_weekdays : null,
    recurrence_end_date: f && f !== 'custom' ? (s.recurrence_end_date || null) : null,
    recurrence_dates: f === 'custom' ? datesToIso(s.recurrence_dates) : null,
  }
}

export default function StudyScheduleEditor({ value: s, onChange }) {
  const { t } = useT()
  const set = (k, v) => onChange({ ...s, [k]: v })

  function selectFreq(key) {
    if (!key) return onChange({ ...s, recurrence_freq: null, recurrence_interval: 1, recurrence_weekdays: [], recurrence_end_date: '', recurrence_dates: [] })
    const next = { ...s, recurrence_freq: key }
    if (key === 'weekly' && s.recurrence_weekdays.length === 0 && s.starts_at) next.recurrence_weekdays = [new Date(s.starts_at).getDay()]
    onChange(next)
  }
  function toggleDay(v) {
    set('recurrence_weekdays', s.recurrence_weekdays.includes(v) ? s.recurrence_weekdays.filter(d => d !== v) : [...s.recurrence_weekdays, v])
  }

  return (
    <div>
      <div style={{ display: 'flex', gap: 10 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <p style={{ fontSize: 11, color: C.textSec, margin: '0 0 4px' }}>{t('Start *')}</p>
          <input type="datetime-local" value={s.starts_at} onChange={e => set('starts_at', e.target.value)} style={inp} />
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <p style={{ fontSize: 11, color: C.textSec, margin: '0 0 4px' }}>{t('Ende')}</p>
          <input type="datetime-local" value={s.ends_at} min={s.starts_at || undefined} onChange={e => set('ends_at', e.target.value)} style={inp} />
        </div>
      </div>

      <p style={{ fontSize: 12, fontWeight: 600, color: C.textSec, margin: '14px 0 6px' }}>{t('Wiederholung')}</p>
      <div className="hide-scrollbar" style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 4 }}>
        {RECURRENCE_FREQ_OPTIONS.map(opt => {
          const active = s.recurrence_freq === opt.key
          return (
            <button key={opt.key ?? 'none'} type="button" onClick={() => selectFreq(opt.key)} style={{
              padding: '8px 14px', borderRadius: 999, whiteSpace: 'nowrap', flexShrink: 0, cursor: 'pointer',
              border: `1.5px solid ${active ? C.accent : C.border}`, background: active ? C.accent : C.bg,
              color: active ? 'var(--color-on-accent)' : C.text, fontSize: 13, fontWeight: active ? 700 : 500,
            }}>{t(opt.label)}</button>
          )
        })}
      </div>

      {s.recurrence_freq === 'custom' && (
        <CustomDatesEditor dates={s.recurrence_dates} onChange={v => set('recurrence_dates', v)}
          startsAt={s.starts_at} endsAt={s.ends_at} C={C} inputStyle={inp} />
      )}

      {s.recurrence_freq && s.recurrence_freq !== 'custom' && (
        <div style={{ marginTop: 10, padding: 12, borderRadius: 12, background: C.bgSec, border: `1px solid ${C.border}` }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ fontSize: 13, color: C.text }}>{t('Alle ')}</span>
            <button type="button" style={stepBtn} onClick={() => set('recurrence_interval', Math.max(1, (Number(s.recurrence_interval) || 1) - 1))}>−</button>
            <span style={{ fontSize: 14, fontWeight: 700, color: C.text, minWidth: 18, textAlign: 'center' }}>{s.recurrence_interval || 1}</span>
            <button type="button" style={stepBtn} onClick={() => set('recurrence_interval', Math.min(30, (Number(s.recurrence_interval) || 1) + 1))}>+</button>
            <span style={{ fontSize: 13, color: C.text }}>{t(intervalUnitLabel(s.recurrence_freq, s.recurrence_interval))}</span>
          </div>
          {s.recurrence_freq === 'weekly' && (
            <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginTop: 12 }}>
              {WEEKDAY_OPTIONS.map(w => {
                const sel = s.recurrence_weekdays.includes(w.value)
                return (
                  <button key={w.value} type="button" onClick={() => toggleDay(w.value)} style={{
                    width: 34, height: 34, borderRadius: 9, fontSize: 12, fontWeight: 700, cursor: 'pointer',
                    border: `1.5px solid ${sel ? C.accent : C.border}`, background: sel ? C.accent : C.bg, color: sel ? 'var(--color-on-accent)' : C.textSec,
                  }}>{t(w.label)}</button>
                )
              })}
            </div>
          )}
          <div style={{ marginTop: 12 }}>
            <span style={{ fontSize: 12, color: C.textSec, display: 'block', marginBottom: 6 }}>{t('Endet')}</span>
            <div style={{ display: 'flex', gap: 6 }}>
              <button type="button" onClick={() => set('recurrence_end_date', '')} style={smallToggle(!s.recurrence_end_date)}>{t('Nie')}</button>
              <button type="button" onClick={() => set('recurrence_end_date', s.recurrence_end_date || (s.starts_at ? s.starts_at.slice(0, 10) : ''))} style={smallToggle(!!s.recurrence_end_date)}>{t('An einem Datum')}</button>
            </div>
            {s.recurrence_end_date && (
              <input type="date" value={s.recurrence_end_date} min={s.starts_at ? s.starts_at.slice(0, 10) : undefined}
                onChange={e => set('recurrence_end_date', e.target.value)} style={{ ...inp, marginTop: 8 }} />
            )}
          </div>
        </div>
      )}
    </div>
  )
}
