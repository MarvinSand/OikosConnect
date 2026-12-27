import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Globe, Loader2, Mic, UserCheck, X } from 'lucide-react'
import Sheet from './Sheet'
import VoiceRecorderBar from '../common/VoiceRecorderBar'
import VoicePlayer from '../common/VoicePlayer'
import { useVoiceRecorder } from '../../hooks/useVoiceRecorder'
import { patchHomeEngagement, refreshHomeEngagement } from '../../hooks/useHomeEngagement'
import { createFeedPost } from '../../hooks/useFeed'
import { useAuth } from '../../hooks/useAuth'
import { useToast } from '../../context/ToastContext'
import { mediaSupported } from '../../lib/media'
import { questionText } from '../../lib/dailyQuestion'
import { haptic } from '../../lib/haptics'
import { useT } from '../../i18n'
import './engage.css'

const MAX = 280

// Antwort auf die „Frage des Tages“: ein Satz oder eine Sprachnachricht. Wird ein Beitrag im Feed.
export default function AnswerSheet({ question, autoVoice = false, onClose }) {
  const { t } = useT()
  const { user } = useAuth()
  const { showToast } = useToast()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [text, setText] = useState('')
  const [who, setWho] = useState('public')
  const [audio, setAudio] = useState(null) // { blob, duration, peaks, url }
  const [busy, setBusy] = useState(false)
  const voice = useVoiceRecorder()
  const recording = voice.state !== 'idle'
  const inputRef = useRef(null)

  async function record() {
    if (!mediaSupported()) { showToast(t('Aufnahme wird auf diesem Gerät nicht unterstützt.'), 'error'); return }
    haptic('medium') // vor dem Öffnen des Mikrofons, siehe lib/haptics
    if (await voice.start() === 'denied') showToast(t('Kein Zugriff auf das Mikrofon. Bitte in den Einstellungen erlauben.'), 'error')
  }
  async function stop() {
    const r = voice.state === 'review' ? voice.takeResult() : await voice.finish()
    if (!r) return
    if (r.duration < 0.8) { haptic('warning'); showToast(t('Aufnahme zu kurz'), 'info'); return }
    haptic('success')
    setAudio({ ...r, url: URL.createObjectURL(r.blob) })
  }
  useEffect(() => { if (autoVoice) record() }, []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { if (audio) URL.revokeObjectURL(audio.url) }, [audio])

  // Textfeld wächst mit
  useEffect(() => {
    const el = inputRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 220)}px`
  }, [text, recording])

  const ready = (text.trim() || audio) && !recording && !busy

  async function send() {
    if (!ready || !user) return
    setBusy(true)
    const post = await createFeedPost(user.id, {
      body: text.trim(),
      category: 'sonstiges',
      visibilityMode: who,
      mediaDraft: audio && { blob: audio.blob, kind: 'audio', duration: Math.max(1, Math.round(audio.duration)) },
      question: { id: question.id, day: question.day },
    })
    setBusy(false)
    if (!post) { showToast(t('Fehler beim Posten'), 'error'); return }
    haptic('success')
    patchHomeEngagement(s => (s.question?.id === question.id
      ? { ...s, question: { ...s.question, mine: post.id, answers: (s.question.answers || 0) + 1, people: [post.profiles, ...(s.question.people || []).filter(p => p.id !== user.id)].filter(Boolean).slice(0, 6) } }
      : s))
    refreshHomeEngagement()
    showToast(t('Danke für deine Antwort 🙌'))
    onClose()
    if (pathname !== '/question') navigate('/question')
  }

  return (
    <Sheet onClose={onClose} label={t('Frage des Tages')}>
      <p className="eg-label" style={{ margin: 0 }}>{t('Frage des Tages')}</p>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, margin: '8px 0 16px' }}>
        <span aria-hidden="true" style={{ fontSize: 34, lineHeight: 1.1 }}>{question.emoji}</span>
        <h3 className="q-title" style={{ margin: 0, flex: 1, minWidth: 0 }}>{questionText(question)}</h3>
      </div>

      {!recording && (
        <div style={{ position: 'relative' }}>
          <textarea ref={inputRef} className="eg-input" rows={3} maxLength={MAX} value={text} autoFocus={!autoVoice}
            onChange={e => setText(e.target.value)} placeholder={audio ? t('Etwas dazu schreiben (optional)') : t('Ein Satz reicht …')} style={{ paddingRight: audio ? 14 : 64 }} />
          {!audio && (
            <button type="button" className="eg-round press-scale" onClick={record} aria-label={t('Sprachnachricht aufnehmen')}
              style={{ position: 'absolute', right: 10, bottom: 10, background: 'var(--color-accent-light)', color: 'var(--color-accent-dark)' }}>
              <Mic size={21} />
            </button>
          )}
        </div>
      )}
      {!recording && text.length > MAX - 60 && (
        <p style={{ margin: '5px 4px 0', fontSize: 12, textAlign: 'right', color: 'var(--color-text-secondary)' }}>{text.length}/{MAX}</p>
      )}
      {recording && <VoiceRecorderBar voice={voice} onCancel={() => { voice.cancel(); haptic('warning') }} onStop={stop} onDone={stop} />}
      {audio && !recording && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 10, padding: '6px 6px 6px 10px', borderRadius: 18, backgroundColor: 'var(--color-fill)' }}>
          <div style={{ flex: 1, minWidth: 0 }}><VoicePlayer src={audio.url} duration={audio.duration} peaks={audio.peaks} maxWidth="100%" /></div>
          <button type="button" onClick={() => setAudio(null)} aria-label={t('Entfernen')} style={{ width: 36, height: 36, flexShrink: 0, border: 'none', borderRadius: '50%', background: 'none', color: 'var(--color-text-secondary)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><X size={17} /></button>
        </div>
      )}

      <div className="eg-seg" role="group" aria-label={t('Wer soll es sehen?')} style={{ marginTop: 14, flexWrap: 'wrap' }}>
        <button type="button" aria-pressed={who === 'public'} onClick={() => setWho('public')}><Globe size={15} /> {t('Alle')}</button>
        <button type="button" aria-pressed={who === 'siblings'} onClick={() => setWho('siblings')}><UserCheck size={15} /> {t('Meine Geschwister')}</button>
      </div>

      <button type="button" className="eg-btn wide press-scale" disabled={!ready} onClick={send} style={{ marginTop: 16 }}>
        {busy ? <Loader2 size={20} style={{ animation: 'spin 1s linear infinite' }} /> : t('Antwort teilen')}
      </button>
    </Sheet>
  )
}
