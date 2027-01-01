import { useState, useRef, useEffect, lazy, Suspense } from 'react'
import { SendHorizontal, Image as ImageIcon, Mic, BookOpen, HandHeart, X, Loader2, Check } from 'lucide-react'
import { useToast } from '../../context/ToastContext'
import { useT, tr } from '../../i18n'
import BibleReferenceChip from '../bible/BibleReferenceChip'
import VersePickerSheet from '../bible/VersePickerSheet'
import VoiceRecorderBar from '../common/VoiceRecorderBar'
import MediaPlayer from '../common/MediaPlayer'
import BodyPortal from '../common/BodyPortal'
import { useVoiceRecorder } from '../../hooks/useVoiceRecorder'
import { mediaSupported } from '../../lib/media'
import { haptic } from '../../lib/haptics'
import { insertVerseIntoText, setVerseQuoteInText, removeVerseFromText } from '../../lib/bibleLink'

const PrayerAttachSheet = lazy(() =>
  import('../../pages/ConversationView').then(m => ({ default: m.PrayerAttachSheet })))

const MAX_LEN = 2000

// Kommentar-Eingabe unter einer Gebets-Karte (auch zum Bearbeiten).
// onSubmit({ text, isPublic, photoFile, mediaDraft, bibleVerses, prayerRef })
// „Nur Ersteller" schreibt den Kommentar als nicht-öffentliche Notiz.
export default function CommentInput({
  onSubmit, placeholder = tr('Kommentar schreiben…'),
  initial = null, onCancel = null, hideVisibility = false,
  // Als feste Leiste unten: geschlossen nur eine Zeile, Werkzeuge erst beim Schreiben
  compact = false, inputRef = null,
}) {
  const { t } = useT()
  const { showToast } = useToast()
  const editing = !!initial
  const [text, setText] = useState(initial?.text || '')
  const [isPublic, setIsPublic] = useState(initial ? initial.is_public !== false : true)
  const [verses, setVerses] = useState(() => (initial?.bible_verses || []).map(att => ({ att, quote: !!initial.text?.includes(`${att.referenceLabel} „`) })))
  const [prayerRef, setPrayerRef] = useState(initial?.prayer_ref || null)
  const [photoFile, setPhotoFile] = useState(null)
  const [photoUrl, setPhotoUrl] = useState(initial?.photo_url || null)
  const [mediaDraft, setMediaDraft] = useState(null)
  const [existingMedia, setExistingMedia] = useState(initial?.media_url
    ? { url: initial.media_url, kind: initial.media_type, duration: initial.media_duration } : null)
  const voice = useVoiceRecorder()
  const recording = voice.state !== 'idle'
  const [showVerse, setShowVerse] = useState(false)
  const [showPrayer, setShowPrayer] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [focused, setFocused] = useState(editing)
  const [preview, setPreview] = useState(null)
  const taRef = useRef(null)
  const fileRef = useRef(null)
  const cursorRef = useRef(null)

  useEffect(() => {
    if (!photoFile) { setPreview(null); return }
    const url = URL.createObjectURL(photoFile)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [photoFile])

  // Textfeld wächst mit dem Inhalt (Leerzeilen bleiben sichtbar).
  useEffect(() => {
    const el = taRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = Math.min(el.scrollHeight, 220) + 'px'
  }, [text, focused])

  const hasAttachment = !!(photoFile || photoUrl || mediaDraft || existingMedia || verses.length || prayerRef)
  const canSend = (text.trim().length > 0 || hasAttachment) && !submitting
  const open = focused || text || hasAttachment || recording

  function attachVerse(att) {
    if (verses.some(v => v.att.referenceLabel === att.referenceLabel)) return
    setVerses(prev => [...prev, { att, quote: false }])
    setText(prev => insertVerseIntoText(prev, att, { quote: false, pos: cursorRef.current ?? prev.length }).slice(0, MAX_LEN))
  }

  // ── Sprachnachricht: antippen = aufnehmen, dann direkt senden oder mit Stopp anhängen ──
  async function startVoice() {
    if (!mediaSupported()) { showToast(t('Aufnahme wird auf diesem Gerät nicht unterstützt.'), 'error'); return }
    haptic('medium') // vor dem Öffnen des Mikrofons, siehe lib/haptics
    if (await voice.start() === 'denied') showToast(t('Kein Zugriff auf das Mikrofon. Bitte in den Einstellungen erlauben.'), 'error')
  }
  function toDraft(r) {
    if (!r) return null
    if (r.duration < 0.8) { haptic('warning'); showToast(t('Aufnahme zu kurz'), 'info'); return null }
    if (mediaDraft) URL.revokeObjectURL(mediaDraft.url)
    const draft = { blob: r.blob, kind: 'audio', duration: Math.max(1, Math.round(r.duration)), peaks: r.peaks, url: URL.createObjectURL(r.blob) }
    setExistingMedia(null); setMediaDraft(draft)
    return draft
  }
  async function stopVoice() { if (toDraft(await voice.finish())) haptic('light') }
  function cancelVoice() { voice.cancel(); haptic('warning') }
  async function sendVoice() {
    const draft = toDraft(voice.state === 'review' ? voice.takeResult() : await voice.finish())
    if (draft) await handleSend(draft)
  }

  async function handleSend(voiceDraft = null) {
    if (submitting || (!voiceDraft && !canSend)) return
    const media = voiceDraft || mediaDraft
    setSubmitting(true)
    try {
      await onSubmit({
        text: text.trim(),
        isPublic,
        photoFile,
        keepPhoto: !!photoUrl,
        mediaDraft: media ? { blob: media.blob, kind: media.kind, duration: media.duration } : null,
        keepMedia: voiceDraft ? null : existingMedia,
        bibleVerses: verses.map(v => v.att),
        prayerRef,
      })
      if (!editing) {
        setText(''); setVerses([]); setPrayerRef(null); setPhotoFile(null); setPhotoUrl(null)
        if (media) URL.revokeObjectURL(media.url)
        setMediaDraft(null); setExistingMedia(null); setFocused(false)
        haptic('success')
      }
    } catch {
      showToast(t('Fehler beim Kommentieren'), 'error')
    } finally {
      setSubmitting(false)
    }
  }

  const toolBtn = {
    display: 'flex', alignItems: 'center', justifyContent: 'center', width: 36, height: 36,
    borderRadius: '50%', border: 'none', background: 'transparent', cursor: 'pointer',
    color: 'var(--color-text-secondary)',
  }
  const removeBtn = {
    position: 'absolute', top: 6, right: 6, width: 24, height: 24, borderRadius: '50%',
    backgroundColor: 'rgba(0,0,0,0.6)', color: 'white', border: 'none', cursor: 'pointer',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
  }

  return (
    <div style={{
      border: `1px solid ${open ? 'var(--color-accent)' : 'var(--color-border)'}`,
      borderRadius: 18, backgroundColor: 'var(--color-bg)', padding: compact && !open ? '8px 14px' : '10px 10px 6px',
      transition: 'border-color .15s',
    }}>
      {open && !hideVisibility && (
        <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
          {[{ val: true, label: t('Für alle') }, { val: false, label: t('Nur Ersteller') }].map(o => (
            <button key={String(o.val)} onClick={() => setIsPublic(o.val)} style={{
              padding: '5px 12px', borderRadius: 999, fontSize: 12, fontWeight: 600, cursor: 'pointer',
              border: '1px solid var(--color-border)',
              background: isPublic === o.val ? 'var(--color-accent)' : 'var(--color-bg)',
              color: isPublic === o.val ? 'var(--color-on-accent)' : 'var(--color-text-secondary)',
            }}>{o.label}</button>
          ))}
        </div>
      )}

      <textarea
        ref={el => { taRef.current = el; if (inputRef) inputRef.current = el }}
        value={text}
        onChange={e => { cursorRef.current = e.target.selectionStart; setText(e.target.value.slice(0, MAX_LEN)) }}
        onSelect={e => { cursorRef.current = e.target.selectionStart }}
        onFocus={() => setFocused(true)}
        onBlur={e => { cursorRef.current = e.target.selectionStart }}
        placeholder={placeholder}
        rows={open ? (compact ? 2 : 3) : 1}
        style={{
          width: '100%', boxSizing: 'border-box', resize: 'none', border: 'none', outline: 'none',
          background: 'transparent', color: 'var(--color-text)', fontSize: 14, lineHeight: 1.5,
          padding: '2px 2px', fontFamily: 'inherit', display: 'block',
        }}
      />

      {(preview || photoUrl) && (
        <div style={{ position: 'relative', marginTop: 8 }}>
          <img src={preview || photoUrl} alt="" style={{ width: '100%', maxHeight: 200, objectFit: 'cover', borderRadius: 10, display: 'block' }} />
          <button onClick={() => { setPhotoFile(null); setPhotoUrl(null) }} style={removeBtn}><X size={13} /></button>
        </div>
      )}
      {(mediaDraft || existingMedia) && (() => {
        const m = mediaDraft || existingMedia
        return (
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 8, padding: '4px 4px 4px 8px', borderRadius: 14, backgroundColor: 'var(--color-bg-secondary)' }}>
            <div style={{ flex: 1, minWidth: 0 }}><MediaPlayer src={m.url} kind={m.kind} duration={m.duration} peaks={m.peaks} maxWidth="100%" /></div>
            <button onClick={() => { if (mediaDraft) URL.revokeObjectURL(mediaDraft.url); setMediaDraft(null); setExistingMedia(null) }} aria-label={t('Entfernen')} style={{ ...toolBtn, flexShrink: 0 }}><X size={17} /></button>
          </div>
        )
      })()}
      {verses.map((v, i) => (
        <div key={v.att.referenceLabel} style={{ marginTop: 8 }}>
          <BibleReferenceChip attachment={v.att} variant="block" showVerse={false}
            onRemove={() => { setVerses(prev => prev.filter((_, j) => j !== i)); setText(prev => removeVerseFromText(prev, v.att)) }} />
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--color-text-secondary)', marginTop: 4 }}>
            <input type="checkbox" checked={v.quote} style={{ accentColor: 'var(--color-accent)' }}
              onChange={() => {
                const quote = !v.quote
                setVerses(prev => prev.map((x, j) => j === i ? { ...x, quote } : x))
                setText(prev => setVerseQuoteInText(prev, v.att, quote).slice(0, MAX_LEN))
              }} />{t('Vers im Kommentar einblenden')}</label>
          <p style={{ margin: '2px 0 0 26px', fontSize: 11, color: 'var(--color-text-tertiary)', lineHeight: 1.4 }}>
            {v.quote ? t('Der Vers steht im Text direkt hinter der Stelle.') : t('Der Vers erscheint erst, wenn jemand auf die blaue Stelle tippt.')}
          </p>
        </div>
      ))}
      {prayerRef && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8, padding: '8px 10px', borderRadius: 10, backgroundColor: 'var(--color-bg-secondary)' }}>
          <span>🙏</span>
          <span style={{ flex: 1, fontSize: 13, fontWeight: 600, color: 'var(--color-text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{prayerRef.title}</span>
          <button onClick={() => setPrayerRef(null)} style={{ ...toolBtn, width: 24, height: 24 }}><X size={13} /></button>
        </div>
      )}

      {recording ? (
        <div style={{ marginTop: 8, marginBottom: 4 }}>
          <VoiceRecorderBar voice={voice} onCancel={cancelVoice} onStop={stopVoice} onSend={sendVoice} sending={submitting} />
        </div>
      ) : (!compact || open) && (
      <div style={{ display: 'flex', alignItems: 'center', gap: 2, marginTop: 6 }}>
        <button onClick={() => fileRef.current?.click()} style={toolBtn} aria-label={t('Bild hinzufügen')}><ImageIcon size={19} /></button>
        <button onClick={startVoice} style={toolBtn} aria-label={t('Sprachnachricht aufnehmen')}><Mic size={19} /></button>
        <button onClick={() => setShowVerse(true)} style={toolBtn} aria-label={t('Bibelstelle verknüpfen')}><BookOpen size={19} /></button>
        <button onClick={() => setShowPrayer(true)} style={toolBtn} aria-label={t('Gebet anhängen')}><HandHeart size={19} /></button>
        <div style={{ flex: 1 }} />
        {open && text.length > MAX_LEN - 200 && (
          <span style={{ fontSize: 11, color: 'var(--color-text-tertiary)', marginRight: 6 }}>{text.length}/{MAX_LEN}</span>
        )}
        {editing && onCancel && (
          <button onClick={onCancel} disabled={submitting} style={{ border: 'none', background: 'none', cursor: 'pointer', fontSize: 13, fontWeight: 600, color: 'var(--color-text-secondary)', padding: '6px 10px' }}>{t('Abbrechen')}</button>
        )}
        <button onClick={() => handleSend()} disabled={!canSend} style={{
          height: 36, minWidth: 36, borderRadius: 18, border: 'none', padding: editing ? '0 14px' : 0,
          background: canSend ? 'var(--color-accent)' : 'var(--color-border)',
          cursor: canSend ? 'pointer' : 'default', color: canSend ? 'var(--color-on-accent)' : 'var(--color-text-tertiary)', gap: 6,
          display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 700,
        }}>
          {submitting ? <Loader2 size={16} style={{ animation: 'spin 1s linear infinite' }} /> : editing ? <><Check size={15} />{t('Speichern')}</> : <SendHorizontal size={17} />}
        </button>
      </div>
      )}

      <input ref={fileRef} type="file" accept="image/*" style={{ display: 'none' }}
        onChange={e => { const f = e.target.files?.[0]; if (f) { setPhotoFile(f); setPhotoUrl(null) } e.target.value = '' }} />
      {showVerse && (
        <BodyPortal>
          <div style={{ position: 'fixed', inset: 0, zIndex: 80 }}>
            <VersePickerSheet onClose={() => setShowVerse(false)} onSelect={att => { attachVerse(att); setShowVerse(false) }} />
          </div>
        </BodyPortal>
      )}
      {showPrayer && (
        <Suspense fallback={null}>
          <PrayerAttachSheet onClose={() => setShowPrayer(false)}
            onSelect={item => { setPrayerRef({ id: item.id, title: item.title }); setShowPrayer(false) }} />
        </Suspense>
      )}
    </div>
  )
}
