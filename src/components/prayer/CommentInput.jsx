import { useState, useRef, useEffect, lazy, Suspense } from 'react'
import { Send, Image as ImageIcon, Mic, BookOpen, HandHeart, X, Loader2, Check } from 'lucide-react'
import { useToast } from '../../context/ToastContext'
import { useT, tr } from '../../i18n'
import BibleReferenceChip from '../bible/BibleReferenceChip'
import VersePickerSheet from '../bible/VersePickerSheet'
import MediaRecorderSheet from '../common/MediaRecorderSheet'
import MediaPlayer from '../common/MediaPlayer'
import BodyPortal from '../common/BodyPortal'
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
  const [showMedia, setShowMedia] = useState(false)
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
  const open = focused || text || hasAttachment

  function attachVerse(att) {
    if (verses.some(v => v.att.referenceLabel === att.referenceLabel)) return
    setVerses(prev => [...prev, { att, quote: false }])
    setText(prev => insertVerseIntoText(prev, att, { quote: false, pos: cursorRef.current ?? prev.length }).slice(0, MAX_LEN))
  }

  async function handleSend() {
    if (!canSend) return
    setSubmitting(true)
    try {
      await onSubmit({
        text: text.trim(),
        isPublic,
        photoFile,
        keepPhoto: !!photoUrl,
        mediaDraft: mediaDraft ? { blob: mediaDraft.blob, kind: mediaDraft.kind, duration: mediaDraft.duration } : null,
        keepMedia: existingMedia,
        bibleVerses: verses.map(v => v.att),
        prayerRef,
      })
      if (!editing) {
        setText(''); setVerses([]); setPrayerRef(null); setPhotoFile(null); setPhotoUrl(null)
        if (mediaDraft) URL.revokeObjectURL(mediaDraft.url)
        setMediaDraft(null); setExistingMedia(null); setFocused(false)
      }
    } catch {
      showToast(t('Fehler beim Kommentieren'), 'error')
    } finally {
      setSubmitting(false)
    }
  }

  const toolBtn = {
    display: 'flex', alignItems: 'center', justifyContent: 'center', width: 34, height: 34,
    borderRadius: 10, border: 'none', background: 'transparent', cursor: 'pointer',
    color: 'var(--color-text-secondary)',
  }
  const removeBtn = {
    position: 'absolute', top: 6, right: 6, width: 24, height: 24, borderRadius: '50%',
    backgroundColor: 'rgba(0,0,0,0.6)', color: 'white', border: 'none', cursor: 'pointer',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
  }

  return (
    <div style={{
      border: `1.5px solid ${open ? 'var(--color-accent)' : 'var(--color-border)'}`,
      borderRadius: 14, backgroundColor: 'var(--color-bg)', padding: '10px 10px 6px',
      transition: 'border-color .15s',
    }}>
      {open && !hideVisibility && (
        <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
          {[{ val: true, label: t('Für alle') }, { val: false, label: t('Nur Ersteller') }].map(o => (
            <button key={String(o.val)} onClick={() => setIsPublic(o.val)} style={{
              padding: '3px 10px', borderRadius: 999, fontSize: 11, fontWeight: 600, cursor: 'pointer',
              border: '1px solid var(--color-border)',
              background: isPublic === o.val ? 'var(--color-accent)' : 'var(--color-bg)',
              color: isPublic === o.val ? '#fff' : 'var(--color-text-secondary)',
            }}>{o.label}</button>
          ))}
        </div>
      )}

      <textarea
        ref={taRef}
        value={text}
        onChange={e => { cursorRef.current = e.target.selectionStart; setText(e.target.value.slice(0, MAX_LEN)) }}
        onSelect={e => { cursorRef.current = e.target.selectionStart }}
        onFocus={() => setFocused(true)}
        onBlur={e => { cursorRef.current = e.target.selectionStart }}
        placeholder={placeholder}
        rows={open ? 3 : 1}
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
          <div style={{ position: 'relative', marginTop: 8, padding: 8, borderRadius: 10, backgroundColor: 'var(--color-bg-secondary)' }}>
            <MediaPlayer src={m.url} kind={m.kind} duration={m.duration} maxWidth={300} />
            <button onClick={() => { if (mediaDraft) URL.revokeObjectURL(mediaDraft.url); setMediaDraft(null); setExistingMedia(null) }} style={removeBtn}><X size={13} /></button>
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

      <div style={{ display: 'flex', alignItems: 'center', gap: 2, marginTop: 6, borderTop: open ? '1px solid var(--color-border)' : 'none', paddingTop: open ? 4 : 0 }}>
        <button onClick={() => fileRef.current?.click()} style={toolBtn} aria-label={t('Bild hinzufügen')}><ImageIcon size={18} /></button>
        <button onClick={() => setShowMedia(true)} style={toolBtn} aria-label={t('Audio / Video hinzufügen')}><Mic size={18} /></button>
        <button onClick={() => setShowVerse(true)} style={toolBtn} aria-label={t('Bibelstelle verknüpfen')}><BookOpen size={18} /></button>
        <button onClick={() => setShowPrayer(true)} style={toolBtn} aria-label={t('Gebet anhängen')}><HandHeart size={18} /></button>
        <div style={{ flex: 1 }} />
        {open && text.length > MAX_LEN - 200 && (
          <span style={{ fontSize: 11, color: 'var(--color-text-tertiary)', marginRight: 6 }}>{text.length}/{MAX_LEN}</span>
        )}
        {editing && onCancel && (
          <button onClick={onCancel} disabled={submitting} style={{ border: 'none', background: 'none', cursor: 'pointer', fontSize: 13, fontWeight: 600, color: 'var(--color-text-secondary)', padding: '6px 10px' }}>{t('Abbrechen')}</button>
        )}
        <button onClick={handleSend} disabled={!canSend} style={{
          height: 34, minWidth: 34, borderRadius: 17, border: 'none', padding: editing ? '0 14px' : 0,
          background: canSend ? 'var(--color-accent)' : 'var(--color-border)',
          cursor: canSend ? 'pointer' : 'default', color: '#fff', gap: 6,
          display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 700,
        }}>
          {submitting ? <Loader2 size={16} style={{ animation: 'spin 1s linear infinite' }} /> : editing ? <><Check size={15} />{t('Speichern')}</> : <Send size={16} />}
        </button>
      </div>

      <input ref={fileRef} type="file" accept="image/*" style={{ display: 'none' }}
        onChange={e => { const f = e.target.files?.[0]; if (f) { setPhotoFile(f); setPhotoUrl(null) } e.target.value = '' }} />
      {showMedia && <MediaRecorderSheet onClose={() => setShowMedia(false)} onDone={({ blob, kind, duration }) => {
        if (mediaDraft) URL.revokeObjectURL(mediaDraft.url)
        setExistingMedia(null)
        setMediaDraft({ blob, kind, duration, url: URL.createObjectURL(blob) }); setShowMedia(false)
      }} />}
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
