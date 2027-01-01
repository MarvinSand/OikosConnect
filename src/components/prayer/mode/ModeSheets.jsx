import { useEffect, useRef, useState } from 'react'
import { Check, Globe, Lock, Mic, SendHorizontal, Square } from 'lucide-react'
import { supabase } from '../../../lib/supabase'
import { useT } from '../../../i18n'
import { useToast } from '../../../context/ToastContext'
import { useVoiceRecorder } from '../../../hooks/useVoiceRecorder'
import { noteColumn } from '../../../lib/prayerModel'
import { fmtDuration, mediaSupported, uploadMedia } from '../../../lib/media'
import { saveVoicePrayer } from '../../../lib/voicePrayers'
import { pauseWorshipForRecording } from '../../../lib/worship'
import { haptic } from '../../../lib/haptics'
import { personName } from '../../common/Avatar'
import MediaPlayer from '../../common/MediaPlayer'
import VoicePlayer from '../../common/VoicePlayer'
import { LiveWaveform } from '../../common/Waveform'
import Sheet from '../../engage/Sheet'
import { MINUTES, SECONDS, TOPICS } from './modeOptions'
import './mode.css'

// Alle Fenster liegen über dem Gebetsmodus (z 100)
const night = { night: true, layer: 200 }

function Seg({ label, options, value, onChange }) {
  return (
    <>
      <p className="pm-label">{label}</p>
      <div className="pm-seg" role="group" aria-label={label}>
        {options.map(o => <button key={String(o.key)} type="button" aria-pressed={value === o.key} onClick={() => { haptic('light'); onChange(o.key) }}>{o.label()}</button>)}
      </div>
    </>
  )
}

// ── Zeit, Reihenfolge, Themen ──
export function OptionsSheet({ options, onChange, sorts, onClose }) {
  const { t } = useT()
  const set = patch => onChange({ ...options, ...patch })
  const { topics } = options
  return (
    <Sheet {...night} label={t('Anpassen')} onClose={onClose}>
      <h2 className="pm-sh">{t('Anpassen')}</h2>
      <Seg label={t('Zeit je Anliegen')} options={SECONDS} value={options.seconds} onChange={seconds => set({ seconds })} />
      {options.seconds > 0 && sorts && <Seg label={t('Dauer insgesamt')} options={MINUTES} value={options.minutes} onChange={minutes => set({ minutes })} />}
      {sorts && <Seg label={t('Reihenfolge')} options={sorts} value={options.sort} onChange={sort => set({ sort })} />}
      {topics && (
        <>
          <p className="pm-label">{t('Themen')}</p>
          <div className="pm-topics">
            {TOPICS.map(x => {
              const on = topics.includes(x.key)
              return <button key={x.key} type="button" aria-pressed={on} onClick={() => { haptic('light'); set({ topics: on ? topics.filter(k => k !== x.key) : [...topics, x.key] }) }}>{x.label()}</button>
            })}
          </div>
        </>
      )}
      {options.seconds > 0 && (
        <button type="button" className="pm-switch" role="switch" aria-checked={options.auto} onClick={() => { haptic('light'); set({ auto: !options.auto }) }}>
          <span className="pm-main"><b>{t('Von selbst weiterblättern')}</b><small>{t('Ein leiser Ton sagt dir, dass das nächste Anliegen kommt. Gut mit geschlossenen Augen.')}</small></span>
          <i />
        </button>
      )}
      <button type="button" className="pm-btn" onClick={onClose}>{t('Fertig')}</button>
    </Sheet>
  )
}

// ── Liste, Map oder Community wählen ──
export function PickSheet({ title, options, value, onPick, onClose }) {
  return (
    <Sheet {...night} label={title} onClose={onClose}>
      <h2 className="pm-sh">{title}</h2>
      {options.map(o => (
        <button key={o.id} type="button" className={`pm-row${o.id === value ? ' sel' : ''}`} onClick={() => { haptic('light'); onPick(o.id); onClose() }}>
          <span className="pm-main"><b>{o.name}</b>{o.sub && <small>{o.sub}</small>}</span>
          <span className={`pm-radio${o.id === value ? ' on' : ''}`}>{o.id === value && <Check size={15} strokeWidth={3} />}</span>
        </button>
      ))}
    </Sheet>
  )
}

// Wer darf es sehen bzw. hören?
function Audience({ name, value, onChange, hear = false }) {
  const { t } = useT()
  const rows = [
    { key: false, icon: Lock, title: name ? t('Nur {name}', { name }) : t('Nur die Person, die es gepostet hat'), sub: hear ? t('Niemand sonst kann es hören') : t('Niemand sonst kann es lesen') },
    { key: true, icon: Globe, title: t('Für alle'), sub: t('Alle, die das Anliegen sehen können') },
  ]
  return (
    <div role="radiogroup" aria-label={hear ? t('Wer darf es hören?') : t('Wer darf es lesen?')}>
      {rows.map(({ key, icon: Icon, title, sub }) => (
        <button key={String(key)} type="button" role="radio" aria-checked={value === key} className={`pm-row${value === key ? ' sel' : ''}`} onClick={() => { haptic('light'); onChange(key) }}>
          <span className="pm-icon"><Icon size={19} /></span>
          <span className="pm-main"><b>{title}</b><small>{sub}</small></span>
          <span className={`pm-radio${value === key ? ' on' : ''}`}>{value === key && <Check size={15} strokeWidth={3} />}</span>
        </button>
      ))}
    </div>
  )
}

const addComment = (prayer, userId, row) => supabase.from('prayer_notes').insert({ [noteColumn(prayer.kind)]: prayer.id, author_id: userId, text: '', ...row })

// ── Gebet einsprechen: landet als Sprachnachricht in den Kommentaren ──
// prayer: { id, kind }, name: wer das Anliegen gepostet hat (oder null)
// personId: Person der eigenen Oikos Map (name = ihr Name). Dann bleibt die Aufnahme privat bei ihr, prayer ist freiwillig.
// dark = false außerhalb des Gebetsmodus. onSent(isPublic | Aufnahme)
export function VoicePrayerSheet({ prayer, personId, title, name, userId, onSent, onClose, dark = true }) {
  const { t } = useT()
  const { showToast } = useToast()
  const voice = useVoiceRecorder()
  const [isPublic, setIsPublic] = useState(false)
  const [busy, setBusy] = useState(false)
  const release = useRef(null)
  const { state, result } = voice
  const quiet = () => { release.current ||= pauseWorshipForRecording() }
  const loud = () => { release.current?.(); release.current = null }
  useEffect(() => loud, [])
  useEffect(() => { if (state === 'review') loud() }, [state])

  async function record() {
    if (!mediaSupported()) { showToast(t('Aufnahme wird auf diesem Gerät nicht unterstützt.'), 'error'); return }
    haptic('medium') // vor dem Öffnen des Mikrofons, siehe lib/haptics
    quiet()
    if (await voice.start() !== 'ok') { loud(); showToast(t('Kein Zugriff auf das Mikrofon. Bitte in den Einstellungen erlauben.'), 'error') }
  }
  function stop() {
    if (voice.secs < 1) { voice.cancel(); loud(); showToast(t('Aufnahme zu kurz'), 'info'); return }
    voice.finishToReview(); haptic('light')
  }
  async function send() {
    setBusy(true)
    try {
      if (personId) {
        const rec = await saveVoicePrayer({ userId, personId, prayer, recording: result })
        haptic('success'); onSent(rec); return
      }
      const up = await uploadMedia(result.blob, userId, 'comments', 'audio')
      const { error } = await addComment(prayer, userId, { is_public: isPublic, media_url: up.url, media_type: 'audio', media_duration: Math.max(1, Math.round(result.duration)) })
      if (error) throw error
      haptic('success'); onSent(isPublic)
    } catch { showToast(personId ? t('Das Gebet konnte nicht gespeichert werden.') : t('Das Gebet konnte nicht gesendet werden.'), 'error'); setBusy(false) }
  }

  return (
    // Eine laufende oder fertige Aufnahme geht nur über „Verwerfen“ verloren
    <Sheet {...(dark ? night : {})} label={t('Gebet einsprechen')} onClose={onClose} locked={state !== 'idle'}>
      <h2 className="pm-sh">{state === 'review' ? t('Dein Gebet') : name ? t('Bete laut für {name}', { name }) : t('Bete laut')}</h2>
      <p className="pm-sub">{state !== 'review' ? title : personId ? t('Es wird bei {name} in deiner Oikos Map gespeichert. Nur du kannst es hören.', { name }) : t('Hör es dir an und entscheide, wer es hören darf.')}</p>
      {state === 'review' ? (
        <>
          <div className="pm-voice"><VoicePlayer src={result.url} duration={result.duration} peaks={result.peaks} maxWidth="100%" /></div>
          {!personId && <Audience hear name={name} value={isPublic} onChange={setIsPublic} />}
          <button type="button" className="pm-btn pm-btn-icon" disabled={busy} onClick={send}>{personId ? <Check size={19} /> : <SendHorizontal size={19} />}{personId ? (busy ? t('Speichern…') : t('Speichern')) : busy ? t('Wird gesendet…') : t('Senden')}</button>
          <div className="pm-two">
            <button type="button" className="pm-textbtn" disabled={busy} onClick={() => { voice.cancel(); record() }}>{t('Neu aufnehmen')}</button>
            <button type="button" className="pm-textbtn" disabled={busy} onClick={onClose}>{t('Verwerfen')}</button>
          </div>
        </>
      ) : (
        <div className="pm-rec">
          <div className="pm-wave">{state === 'recording' && <LiveWaveform levelsRef={voice.levelsRef} color="var(--color-accent)" height={54} />}</div>
          <p role="timer" className="pm-rectime">{fmtDuration(voice.secs)}</p>
          <button type="button" className={`pm-mic${state === 'recording' ? ' rec' : ''}`} onClick={state === 'recording' ? stop : record} aria-label={state === 'recording' ? t('Aufnahme beenden') : t('Aufnahme starten')}>
            {state === 'recording' ? <Square size={28} fill="currentColor" strokeWidth={0} /> : <Mic size={34} />}
          </button>
          <p className="pm-sub" style={{ margin: '14px 0 4px' }}>{state === 'recording' ? t('Tippe, wenn du fertig bist') : t('Tippe zum Aufnehmen, bis zu 3 Minuten')}</p>
          {state === 'recording' && <button type="button" className="pm-textbtn" onClick={onClose}>{t('Verwerfen')}</button>}
        </div>
      )}
    </Sheet>
  )
}

// ── Kommentare lesen und schreiben ──
export function CommentSheet({ prayer, mine, name, userId, onClose, onSent }) {
  const { t } = useT()
  const { showToast } = useToast()
  const [rows, setRows] = useState(null)
  const [text, setText] = useState('')
  const [isPublic, setIsPublic] = useState(true)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let stop = false
    supabase.from('prayer_notes').select('id, text, is_public, author_id, photo_url, media_url, media_type, media_duration, profiles!author_id(id, username, full_name)')
      .eq(noteColumn(prayer.kind), prayer.id).order('created_at').then(({ data }) => { if (!stop) setRows(data || []) })
    return () => { stop = true }
  }, [prayer.id, prayer.kind])
  async function send() {
    setBusy(true)
    const { error } = await addComment(prayer, userId, { text: text.trim(), is_public: mine || isPublic })
    if (error) { showToast(t('Fehler beim Kommentieren'), 'error'); setBusy(false); return }
    haptic('success'); onSent()
  }
  return (
    <Sheet {...night} label={t('Kommentar')} onClose={onClose}>
      <h2 className="pm-sh" style={{ marginBottom: 12 }}>{t('Kommentar')}</h2>
      {rows?.length > 0 && (
        <div className="pm-comments hide-scrollbar">
          {rows.map(n => (
            <div key={n.id} className="pm-comment">
              <b>{n.author_id === userId ? t('Du') : personName(n.profiles) || t('Unbekannt')}{n.is_public === false && ` · ${t('nicht öffentlich')}`}</b>
              {n.text}
              {n.media_url && <MediaPlayer src={n.media_url} kind={n.media_type} duration={n.media_duration} maxWidth="100%" />}
              {n.photo_url && <img src={n.photo_url} alt="" loading="lazy" style={{ display: 'block', maxWidth: '100%', maxHeight: 180, marginTop: 6, borderRadius: 12 }} />}
            </div>
          ))}
        </div>
      )}
      <textarea className="pm-input" rows={3} maxLength={2000} value={text} onChange={e => setText(e.target.value)} placeholder={mine ? t('Schreib, wie es weitergeht') : t('Schreib etwas Ermutigendes')} />
      {!mine && <div style={{ marginTop: 6 }}><Audience name={name} value={isPublic} onChange={setIsPublic} /></div>}
      <button type="button" className="pm-btn" disabled={busy || !text.trim()} onClick={send}>{busy ? t('Wird gesendet…') : t('Senden')}</button>
    </Sheet>
  )
}

// ── Neues Anliegen für eine Person aus der Oikos Map ──
export function RequestSheet({ personId, name, userId, onSent, onClose }) {
  const { t } = useT()
  const { showToast } = useToast()
  const [title, setTitle] = useState('')
  const [text, setText] = useState('')
  const [isPublic, setIsPublic] = useState(false)
  const [busy, setBusy] = useState(false)
  async function save() {
    setBusy(true)
    const { error } = await supabase.from('prayer_requests').insert({ person_id: personId, owner_id: userId, title: title.trim(), description: text.trim() || null, is_public: isPublic })
    if (error) { showToast(t('Das hat nicht geklappt. Versuche es noch einmal.'), 'error'); setBusy(false); return }
    haptic('success'); onSent()
  }
  return (
    <Sheet {...night} label={t('Neues Anliegen')} onClose={onClose}>
      <h2 className="pm-sh" style={{ marginBottom: 12 }}>{name ? t('Neues Anliegen für {name}', { name }) : t('Neues Anliegen')}</h2>
      <input className="pm-input" autoFocus maxLength={120} value={title} onChange={e => setTitle(e.target.value)} placeholder={t('Worum geht es?')} />
      <textarea className="pm-input" rows={3} maxLength={2000} value={text} onChange={e => setText(e.target.value)} placeholder={t('Mehr dazu (optional)')} style={{ marginTop: 10 }} />
      <Seg label={t('Wer darf es sehen?')} options={[{ key: false, label: () => t('Nur ich') }, { key: true, label: () => t('Öffentlich') }]} value={isPublic} onChange={setIsPublic} />
      <button type="button" className="pm-btn" disabled={busy || !title.trim()} onClick={save}>{busy ? t('Speichern…') : t('Speichern')}</button>
    </Sheet>
  )
}
