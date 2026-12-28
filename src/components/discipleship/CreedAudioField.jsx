import { useEffect, useRef } from 'react'
import { Mic, Upload, Trash2 } from 'lucide-react'
import VoicePlayer from '../common/VoicePlayer'
import VoiceRecorderBar from '../common/VoiceRecorderBar'
import { useVoiceRecorder } from '../../hooks/useVoiceRecorder'
import { useToast } from '../../context/ToastContext'
import { MAX_CREED_AUDIO_SEC, MAX_MEDIA_BYTES, mediaSupported, mediaUrl, probeDuration, toBucketAudio } from '../../lib/media'
import { useT } from '../../i18n'

const choice = { display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, padding: '10px 12px', borderRadius: 10, border: '1px dashed var(--color-border)', background: 'var(--color-bg-secondary)', color: 'var(--color-text-secondary)', fontSize: 13, fontWeight: 600, cursor: 'pointer', flex: 1, minWidth: 0 }

// Vorlese-Audio eines Bekenntnisses: selbst aufnehmen oder eine Datei wählen.
// Hochgeladen wird erst beim Speichern (CreedEditorSheet).
// `audio` = null | { path, duration } | { blob, url, duration }
export default function CreedAudioField({ audio, onChange, onRecordingChange }) {
  const { t } = useT()
  const { showToast } = useToast()
  const voice = useVoiceRecorder({ maxSec: MAX_CREED_AUDIO_SEC })
  const fileRef = useRef(null)
  const busy = voice.state !== 'idle'

  useEffect(() => { onRecordingChange?.(busy) }, [busy]) // eslint-disable-line
  useEffect(() => () => { if (audio?.url) URL.revokeObjectURL(audio.url) }, [audio])

  async function record() {
    if (await voice.start() === 'denied') showToast(t('Mikrofon nicht verfügbar'), 'error')
  }

  function takeRecording() {
    const r = voice.takeResult()
    if (r) onChange({ blob: r.blob, url: URL.createObjectURL(r.blob), duration: r.duration })
  }

  async function pickFile(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    const blob = toBucketAudio(file)
    if (!blob) { showToast(t('Dieses Format geht nicht. Bitte MP3 oder M4A wählen.'), 'error'); return }
    if (blob.size > MAX_MEDIA_BYTES) { showToast(t('Die Datei ist zu groß (max. 15 MB).'), 'error'); return }
    const duration = await probeDuration(blob, 'audio')
    onChange({ blob, url: URL.createObjectURL(blob), duration: Number.isFinite(duration) ? duration : null })
  }

  return (
    <div className="mb-4">
      <p className="text-xs font-bold uppercase mb-2" style={{ color: 'var(--color-text-tertiary)', letterSpacing: '0.4px' }}>{t('Vorlese-Audio')}</p>
      {busy ? (
        <>
          <VoiceRecorderBar voice={voice} maxSec={MAX_CREED_AUDIO_SEC} onCancel={voice.cancel} onStop={voice.finishToReview} onDone={takeRecording} />
          <p className="text-xs mt-1.5" style={{ color: 'var(--color-text-tertiary)' }}>{t('Übernimm oder verwirf die Aufnahme, um zu speichern.')}</p>
        </>
      ) : audio ? (
        <div className="flex items-center gap-2 rounded-xl px-3 py-2" style={{ backgroundColor: 'var(--color-bg-secondary)', color: 'var(--color-text)' }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <VoicePlayer key={audio.url || audio.path} src={audio.url || mediaUrl(audio.path)} duration={audio.duration} maxWidth="100%" />
          </div>
          <button type="button" onClick={() => onChange(null)} aria-label={t('Audio entfernen')} className="p-1 flex-shrink-0">
            <Trash2 size={16} style={{ color: 'var(--color-text-tertiary)' }} />
          </button>
        </div>
      ) : (
        <div className="flex gap-2">
          {mediaSupported() && (
            <button type="button" onClick={record} style={choice}><Mic size={15} /> {t('Aufnehmen')}</button>
          )}
          <button type="button" onClick={() => fileRef.current?.click()} style={choice}><Upload size={15} /> {t('Audio-Datei wählen')}</button>
        </div>
      )}
      <input ref={fileRef} type="file" accept="audio/*" onChange={pickFile} hidden />
    </div>
  )
}
