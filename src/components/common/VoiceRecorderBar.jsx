import { Trash2, Square, SendHorizontal, Loader2, Check } from 'lucide-react'
import { fmtDuration, MAX_AUDIO_SEC } from '../../lib/media'
import { useT } from '../../i18n'
import { LiveWaveform } from './Waveform'
import VoicePlayer from './VoicePlayer'

const RED = '#FF453A'

// Leiste für die laufende bzw. fertige Sprachaufnahme (Chat, Kommentare, Beitrag):
// Verwerfen · Zeit + Live-Wellenform bzw. Anhören · Stopp · Senden.
// `voice` = useVoiceRecorder(). Mit `onDone` statt `onSend` (Beitrag erstellen) wird nur
// übernommen: Stopp bzw. – nach Erreichen der Höchstlänge – ein Haken.
export default function VoiceRecorderBar({ voice, onCancel, onStop, onSend, onDone, sending = false, maxSec = MAX_AUDIO_SEC }) {
  const { t } = useT()
  const review = voice.state === 'review' && voice.result
  const warn = maxSec - voice.secs <= 10
  const round = { width: 40, height: 40, borderRadius: '50%', border: 'none', background: 'transparent', cursor: 'pointer', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }
  return (
    <div className="voice-bar" data-no-pager-swipe="" data-no-swipe-back="" style={{ display: 'flex', alignItems: 'center', gap: 6, width: '100%', minWidth: 0 }}>
      <button type="button" onClick={onCancel} disabled={sending} aria-label={t('Aufnahme verwerfen')} style={{ ...round, color: RED }}><Trash2 size={21} strokeWidth={1.9} /></button>
      <div style={{ flex: 1, minWidth: 0, height: review ? 'auto' : 42, minHeight: 42, padding: review ? '2px 10px 4px 4px' : '0 14px 0 12px', borderRadius: 22, backgroundColor: 'var(--color-bg-secondary)', color: 'var(--color-text)', display: 'flex', alignItems: 'center', gap: 10 }}>
        {review ? (
          <VoicePlayer src={voice.result.url} duration={voice.result.duration} peaks={voice.result.peaks} maxWidth="100%" />
        ) : (
          <>
            <span className="voice-dot" style={{ width: 9, height: 9, borderRadius: '50%', backgroundColor: RED, flexShrink: 0 }} />
            <span role="timer" style={{ fontSize: 15, fontWeight: 600, fontVariantNumeric: 'tabular-nums', color: warn ? RED : 'var(--color-text)', flexShrink: 0 }}>
              {warn ? `-${fmtDuration(maxSec - voice.secs)}` : fmtDuration(voice.secs)}
            </span>
            <div style={{ flex: 1, minWidth: 0 }}><LiveWaveform levelsRef={voice.levelsRef} color="var(--color-accent-dark)" height={26} /></div>
          </>
        )}
      </div>
      {!review && onStop && (
        <button type="button" onClick={onStop} aria-label={t('Aufnahme beenden')} style={{ ...round, border: `2px solid ${RED}`, color: RED }}><Square size={14} fill={RED} strokeWidth={0} /></button>
      )}
      {review && onDone && (
        <button type="button" onClick={onDone} aria-label={t('Übernehmen')} className="press-scale"
          style={{ ...round, width: 42, height: 42, backgroundColor: 'var(--color-accent)', color: 'var(--color-on-accent)' }}><Check size={20} /></button>
      )}
      {onSend && (
        <button type="button" onClick={onSend} disabled={sending} aria-label={t('Senden')} className="press-scale"
          style={{ ...round, width: 42, height: 42, backgroundColor: 'var(--color-accent)', color: 'var(--color-on-accent)' }}>
          {sending ? <Loader2 size={19} style={{ animation: 'spin 1s linear infinite' }} /> : <SendHorizontal size={20} />}
        </button>
      )}
    </div>
  )
}
