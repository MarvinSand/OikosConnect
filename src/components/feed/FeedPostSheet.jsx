import { useState, useRef, useEffect } from 'react'
import { X, Globe, Users, UserCheck, Search, Image, Loader2, Mic, Video, BookOpen } from 'lucide-react'
import { useAuth } from '../../hooks/useAuth'
import { useCommunities } from '../../hooks/useCommunities'
import { supabase } from '../../lib/supabase'
import BibleReferenceChip from '../bible/BibleReferenceChip'
import VersePickerSheet from '../bible/VersePickerSheet'
import { insertVerseIntoText, setVerseQuoteInText, removeVerseFromText } from '../../lib/bibleLink'
import { useT, tr } from '../../i18n'
import VideoRecorderSheet from '../common/VideoRecorderSheet'
import VoiceRecorderBar from '../common/VoiceRecorderBar'
import { useVoiceRecorder } from '../../hooks/useVoiceRecorder'
import { mediaSupported } from '../../lib/media'
import { haptic } from '../../lib/haptics'
import { useToast } from '../../context/ToastContext'
import MediaPlayer from '../common/MediaPlayer'
import SheetHandle from '../common/SheetHandle'

export const FEED_CATEGORIES = [
  { key: 'bibelstelle', get label() { return tr('Bibelstelle') }, emoji: '📖' },
  { key: 'zeugnis',     get label() { return tr('Zeugnis') },     emoji: '🙌' },
  { key: 'frage',       get label() { return tr('Frage') },       emoji: '❓' },
  { key: 'meilenstein', get label() { return tr('Meilenstein') }, emoji: '🏔' },
  { key: 'ermutigung',  get label() { return tr('Ermutigung') },  emoji: '💛' },
  { key: 'gebet',       get label() { return tr('Gebetsanliegen') }, emoji: '🙏', sharedOnly: true }, // entsteht beim Teilen eines Gebets
  { key: 'sonstiges',   get label() { return tr('Sonstiges') },   emoji: '💬' },
]

export const FEED_VISIBILITY = [
  { key: 'public',           get label() { return tr('Öffentlich') },              icon: Globe,      sub: null },
  { key: 'communities',      get label() { return tr('Community') },               icon: Users,      sub: 'community' },
  { key: 'siblings',         get label() { return tr('Meine Geschwister') },       icon: UserCheck,  sub: null },
  { key: 'specific_include', get label() { return tr('Ausgewählte Geschwister') }, icon: Users,      sub: 'siblings' },
]

export function SiblingPickerFeed({ selected, onChange }) {
  const { t } = useT()
  const { user } = useAuth()
  const [query, setQuery] = useState('')
  const [siblings, setSiblings] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!user) return
    ;(async () => {
      const { data: friendships } = await supabase
        .from('friendships')
        .select('requester_id, addressee_id')
        .or(`requester_id.eq.${user.id},addressee_id.eq.${user.id}`)
        .eq('status', 'accepted')
      const ids = (friendships || []).map(f => f.requester_id === user.id ? f.addressee_id : f.requester_id)
      if (ids.length > 0) {
        const { data: profiles } = await supabase
          .from('profiles').select('id, username, full_name, avatar_url').in('id', ids).order('full_name')
        setSiblings(profiles || [])
      }
      setLoading(false)
    })()
  }, [user?.id])

  const filtered = siblings.filter(s =>
    (s.full_name || s.username || '').toLowerCase().includes(query.toLowerCase())
  )

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px', border: '1px solid var(--color-border)', borderRadius: 10, marginBottom: 10, backgroundColor: 'var(--color-bg)' }}>
        <Search size={14} color="var(--color-text-tertiary)" />
        <input value={query} onChange={e => setQuery(e.target.value)} placeholder={t('Geschwister suchen…')}
          style={{ flex: 1, border: 'none', outline: 'none', fontSize: 13, backgroundColor: 'transparent', color: 'var(--color-text)' }} />
      </div>
      {loading && <p style={{ fontSize: 13, color: 'var(--color-text-tertiary)', textAlign: 'center', margin: '12px 0' }}>{t('Lade…')}</p>}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 240, overflowY: 'auto' }}>
        {filtered.map(s => {
          const checked = selected.includes(s.id)
          const name = s.full_name || s.username || '?'
          const initials = name.trim().split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase()
          return (
            <button key={s.id} onClick={() => onChange(checked ? selected.filter(id => id !== s.id) : [...selected, s.id])}
              style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 10, textAlign: 'left', border: `1.5px solid ${checked ? 'var(--color-accent)' : 'var(--color-border)'}`, background: checked ? 'var(--color-accent)10' : 'var(--color-bg)', cursor: 'pointer' }}
            >
              {s.avatar_url
                ? <img src={s.avatar_url} alt="" style={{ width: 30, height: 30, borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }} />
                : <div style={{ width: 30, height: 30, borderRadius: '50%', flexShrink: 0, backgroundColor: 'var(--color-bg-secondary)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 700, color: 'var(--color-text-secondary)' }}>{initials}</div>
              }
              <span style={{ flex: 1, fontSize: 13, fontWeight: 600, color: 'var(--color-text)' }}>{name}</span>
              <div style={{ width: 18, height: 18, borderRadius: 4, flexShrink: 0, border: `2px solid ${checked ? 'var(--color-accent)' : 'var(--color-border)'}`, background: checked ? 'var(--color-accent)' : 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                {checked && <span style={{ color: '#fff', fontSize: 11, fontWeight: 700 }}>✓</span>}
              </div>
            </button>
          )
        })}
        {!loading && filtered.length === 0 && <p style={{ fontSize: 13, color: 'var(--color-text-tertiary)', textAlign: 'center', margin: '12px 0' }}>{t('Keine gefunden')}</p>}
      </div>
    </div>
  )
}

// Style-Helfer – analog zum Gebete-Erstellen-Flow (CreatePrayerSheet)
const fSecTitle = { margin: '20px 0 10px', fontSize: 13, fontWeight: 700, color: 'var(--color-text)', textTransform: 'uppercase', letterSpacing: '0.4px' }
const fField = { width: '100%', padding: '11px 12px', borderRadius: 10, fontSize: 14, border: '1px solid var(--color-border)', backgroundColor: 'var(--color-bg)', color: 'var(--color-text)', outline: 'none', boxSizing: 'border-box', display: 'block' }
function fChip(active) {
  return {
    display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 5,
    padding: '12px 6px', borderRadius: 12, cursor: 'pointer',
    border: `1.5px solid ${active ? 'var(--color-accent)' : 'var(--color-border)'}`,
    background: active ? 'var(--color-bg-secondary)' : 'var(--color-bg)',
    color: active ? 'var(--color-accent-dark)' : 'var(--color-text)',
  }
}
function fRow(active) {
  return {
    display: 'flex', alignItems: 'center', gap: 12, padding: '14px 16px', borderRadius: 14,
    border: `1.5px solid ${active ? 'var(--color-accent)' : 'var(--color-border)'}`,
    background: active ? 'var(--color-bg-secondary)' : 'var(--color-bg)',
    cursor: 'pointer', textAlign: 'left', width: '100%',
  }
}
function fPrimaryBtn(enabled) {
  return {
    width: '100%', padding: '14px', borderRadius: 12, border: 'none',
    background: enabled ? 'var(--color-accent)' : 'var(--color-border)',
    color: enabled ? 'var(--color-on-accent)' : 'var(--color-text-tertiary)', fontSize: 15, fontWeight: 700,
    cursor: enabled ? 'pointer' : 'default',
  }
}
function FeedSummaryRow({ label, value }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '11px 2px', borderBottom: '1px solid var(--color-border)' }}>
      <span style={{ fontSize: 13, color: 'var(--color-text-tertiary)' }}>{label}</span>
      <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--color-text)', textAlign: 'right' }}>{value}</span>
    </div>
  )
}

const MAX_BODY = 2000

export default function FeedPostSheet({
  onClose, onSubmit,
  initialBody = '', initialTitle = '', initialCategory = null, initialVerse = null, initialPhoto = null,
}) {
  const { t } = useT()
  const { myCommunities } = useCommunities()
  const [phase, setPhase] = useState('form') // 'form' | 'review'
  const [visibility, setVisibility] = useState('public')
  const [communityIds, setCommunityIds] = useState([])
  const [visibilityUserIds, setVisibilityUserIds] = useState([])
  const [category, setCategory] = useState(initialCategory)
  const [title, setTitle] = useState(initialTitle)
  const [body, setBody] = useState(() => initialVerse
    ? insertVerseIntoText(initialBody ? `${initialBody}\n\n` : '', initialVerse, { quote: false })
    : initialBody)
  const [photoFile, setPhotoFile] = useState(initialPhoto) // File oder Blob
  const [photoPreview, setPhotoPreview] = useState(null)
  const [mediaDraft, setMediaDraft] = useState(null) // { blob, kind, duration, url }
  const [showVideo, setShowVideo] = useState(false)
  const { showToast } = useToast()
  const voice = useVoiceRecorder()
  const recording = voice.state !== 'idle'
  const [submitting, setSubmitting] = useState(false)
  // Mehrere Stellen: { att, quote } – ein Zitat steht als Text direkt hinter dem Stellennamen im Beitrag.
  const [verses, setVerses] = useState(() => initialVerse ? [{ att: initialVerse, quote: false }] : [])
  const [showVersePicker, setShowVersePicker] = useState(false)
  const fileRef = useRef(null)
  const bodyRef = useRef(null)
  const cursorRef = useRef(null) // letzte Cursorposition im Textfeld (Picker ist ein Vollbild-Overlay)

  // Bibelstelle (und – wenn gewählt – das Zitat direkt dahinter) an der Cursorposition einfügen.
  function attachVerse(att) {
    if (verses.some(v => v.att.referenceLabel === att.referenceLabel)) return
    setVerses(prev => [...prev, { att, quote: false }])
    setBody(prev => insertVerseIntoText(prev, att, { quote: false, pos: cursorRef.current ?? prev.length }).slice(0, MAX_BODY))
  }

  function toggleQuote(i) {
    const v = verses[i]
    const quote = !v.quote
    setVerses(prev => prev.map((x, j) => j === i ? { ...x, quote } : x))
    setBody(prev => setVerseQuoteInText(prev, v.att, quote).slice(0, MAX_BODY))
  }

  function detachVerse(i) {
    const v = verses[i]
    setVerses(prev => prev.filter((_, j) => j !== i))
    setBody(prev => removeVerseFromText(prev, v.att))
  }

  function setMedia(m) {
    if (mediaDraft) URL.revokeObjectURL(mediaDraft.url)
    setMediaDraft(m && { ...m, url: URL.createObjectURL(m.blob) })
  }
  async function startVoice() {
    if (!mediaSupported()) { showToast(t('Aufnahme wird auf diesem Gerät nicht unterstützt.'), 'error'); return }
    haptic('medium') // vor dem Öffnen des Mikrofons, siehe lib/haptics
    if (await voice.start() === 'denied') showToast(t('Kein Zugriff auf das Mikrofon. Bitte in den Einstellungen erlauben.'), 'error')
  }
  async function stopVoice() {
    const r = voice.state === 'review' ? voice.takeResult() : await voice.finish()
    if (!r) return
    if (r.duration < 0.8) { haptic('warning'); showToast(t('Aufnahme zu kurz'), 'info'); return }
    haptic('success')
    setMedia({ blob: r.blob, kind: 'audio', duration: Math.max(1, Math.round(r.duration)), peaks: r.peaks })
  }

  useEffect(() => {
    if (!photoFile) { setPhotoPreview(null); return }
    const url = URL.createObjectURL(photoFile)
    setPhotoPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [photoFile])

  const catObj = FEED_CATEGORIES.find(c => c.key === category)
  const visObj = FEED_VISIBILITY.find(o => o.key === visibility)
  const visOk =
    (visibility !== 'communities' || communityIds.length > 0) &&
    (visibility !== 'specific_include' || visibilityUserIds.length > 0)
  const formValid = body.trim().length > 0 && !!category && visOk

  async function handleSubmit() {
    if (!formValid || submitting) return
    setSubmitting(true)
    try {
      await onSubmit({
        title: title.trim() || null,
        body: body.trim(),
        category,
        visibilityMode: visibility || 'public',
        communityIds,
        visibilityUserIds,
        excludedUserIds: [],
        photoFile,
        mediaDraft: mediaDraft ? { blob: mediaDraft.blob, kind: mediaDraft.kind, duration: mediaDraft.duration } : null,
        bibleVerses: verses.map(v => v.att),
      })
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 50, backgroundColor: 'rgba(0,0,0,0.45)', display: 'flex', alignItems: 'flex-end' }}
      onClick={e => { if (e.target === e.currentTarget) onClose() }}>
      <div style={{ width: '100%', maxWidth: 448, margin: '0 auto', backgroundColor: 'var(--color-bg)', borderRadius: '20px 20px 0 0', maxHeight: '92dvh', overflowY: 'auto' }}>

        {/* Header */}
        <div style={{ position: 'sticky', top: 0, zIndex: 1, paddingTop: 10, backgroundColor: 'var(--color-bg)' }}>
          <SheetHandle onClose={onClose} margin="0 auto" />
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 16px 12px' }}>
            <p style={{ margin: 0, fontSize: 16, fontWeight: 800, color: 'var(--color-text)' }}>
              {phase === 'review' ? t('Übersicht') : t('Neuer Beitrag')}
            </p>
            <button onClick={onClose} style={{ width: 30, height: 30, borderRadius: '50%', border: 'none', background: 'var(--color-bg-secondary)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--color-text-secondary)' }}>
              <X size={16} />
            </button>
          </div>
        </div>

        {phase === 'form' ? (
          <div style={{ padding: '0 16px 28px' }}>
            {/* 1) Dein Beitrag */}
            <p style={fSecTitle}>{t('1 · Dein Beitrag')}</p>
            <input
              type="text"
              value={title}
              onChange={e => setTitle(e.target.value)}
              placeholder={t('Überschrift (optional)')}
              style={{ ...fField, fontWeight: 600, marginBottom: 8 }}
            />
            <textarea
              ref={bodyRef}
              value={body}
              onChange={e => { cursorRef.current = e.target.selectionStart; setBody(e.target.value.slice(0, MAX_BODY)) }}
              onSelect={e => { cursorRef.current = e.target.selectionStart }}
              onBlur={e => { cursorRef.current = e.target.selectionStart }}
              placeholder={t('Was möchtest du teilen?')}
              rows={4}
              style={{ ...fField, lineHeight: 1.6, resize: 'vertical' }}
            />
            <p style={{ margin: '4px 0 0', fontSize: 11, color: body.length > MAX_BODY - 100 ? 'var(--color-error)' : 'var(--color-text-tertiary)', textAlign: 'right' }}>{body.length}/{MAX_BODY}</p>

            {/* Bild-Vorschau */}
            {photoPreview && (
              <div style={{ position: 'relative', marginTop: 10 }}>
                <img src={photoPreview} alt="" style={{ width: '100%', maxHeight: 260, objectFit: 'contain', borderRadius: 12, display: 'block', backgroundColor: 'var(--color-fill)' }} />
                <button onClick={() => setPhotoFile(null)} style={{ position: 'absolute', top: 8, right: 8, width: 28, height: 28, borderRadius: '50%', backgroundColor: 'rgba(0,0,0,0.6)', color: 'white', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <X size={14} />
                </button>
              </div>
            )}
            {mediaDraft && !recording && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 10, padding: '6px 6px 6px 10px', borderRadius: 16, backgroundColor: 'var(--color-bg-secondary)' }}>
                <div style={{ flex: 1, minWidth: 0 }}><MediaPlayer src={mediaDraft.url} kind={mediaDraft.kind} duration={mediaDraft.duration} peaks={mediaDraft.peaks} maxWidth="100%" /></div>
                <button onClick={() => setMedia(null)} aria-label={t('Entfernen')} style={{ width: 36, height: 36, borderRadius: '50%', background: 'none', color: 'var(--color-text-secondary)', border: 'none', cursor: 'pointer', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><X size={17} /></button>
              </div>
            )}
            {recording ? (
              <div style={{ marginTop: 10 }}>
                <VoiceRecorderBar voice={voice} onCancel={() => { voice.cancel(); haptic('warning') }} onStop={stopVoice} onDone={stopVoice} />
              </div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8, marginTop: 10 }}>
                {[
                  [Image, t('Bild'), () => fileRef.current?.click()],
                  [Mic, t('Audio'), startVoice],
                  [Video, t('Video'), () => setShowVideo(true)],
                  [BookOpen, t('Bibelstelle'), () => setShowVersePicker(true)],
                ].map(([Icon, label, onClick]) => (
                  <button key={label} type="button" onClick={onClick} className="press-scale"
                    style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 5, padding: '11px 2px 9px', borderRadius: 14, border: 'none', background: 'var(--color-bg-secondary)', color: 'var(--color-text)', cursor: 'pointer', minWidth: 0 }}>
                    <Icon size={20} strokeWidth={1.9} color="var(--color-accent-dark)" />
                    <span style={{ fontSize: 11.5, fontWeight: 600, maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{label}</span>
                  </button>
                ))}
              </div>
            )}
            {showVideo && <VideoRecorderSheet onClose={() => setShowVideo(false)} onDone={({ blob, duration }) => {
              setMedia({ blob, kind: 'video', duration }); setShowVideo(false)
            }} />}
            <input ref={fileRef} type="file" accept="image/*" onChange={e => { const f = e.target.files?.[0]; if (f) setPhotoFile(f); e.target.value = '' }} style={{ display: 'none' }} />

            {/* Bibelstellen: Name (und Zitat) stehen im Text; blau + antippbar im Beitrag */}
            {verses.map((v, i) => (
              <div key={v.att.referenceLabel} style={{ marginTop: 10 }}>
                <BibleReferenceChip attachment={v.att} variant="block" showVerse={false} onRemove={() => detachVerse(i)} />
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--color-text-secondary)', marginTop: 4 }}>
                  <input type="checkbox" checked={v.quote} onChange={() => toggleQuote(i)} style={{ accentColor: 'var(--color-accent)' }} />{t('Vers im Beitrag zitieren')}</label>
                <p style={{ margin: '2px 0 0 26px', fontSize: 11, color: 'var(--color-text-tertiary)', lineHeight: 1.4 }}>
                  {v.quote ? t('Der Vers wird im Text direkt hinter der Stelle zitiert.') : t('Der Vers erscheint erst, wenn jemand auf die blaue Stelle im Text tippt.')}
                </p>
              </div>
            ))}

            {/* 2) Kategorie */}
            <p style={fSecTitle}>{t('2 · Kategorie')}</p>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
              {FEED_CATEGORIES.filter(c => !c.sharedOnly).map(c => (
                <button key={c.key} onClick={() => setCategory(category === c.key ? null : c.key)} style={fChip(category === c.key)}>
                  <span style={{ fontSize: 20 }}>{c.emoji}</span>
                  <span style={{ fontSize: 12, fontWeight: 600 }}>{c.label}</span>
                </button>
              ))}
            </div>

            {/* 3) Sichtbarkeit */}
            <p style={fSecTitle}>{t('3 · Wer soll es sehen?')}</p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {FEED_VISIBILITY.map(o => {
                const Icon = o.icon
                const active = visibility === o.key
                return (
                  <button key={o.key} onClick={() => setVisibility(o.key)} style={fRow(active)}>
                    <Icon size={18} color={active ? 'var(--color-accent-dark)' : 'var(--color-text-secondary)'} />
                    <span style={{ flex: 1, fontSize: 14, fontWeight: 600, color: active ? 'var(--color-accent-dark)' : 'var(--color-text)' }}>{o.label}</span>
                  </button>
                )
              })}
            </div>

            {/* Community-Auswahl (inline) */}
            {visibility === 'communities' && (
              myCommunities.length === 0 ? (
                <p style={{ fontSize: 13, color: 'var(--color-text-tertiary)', margin: '8px 0 0' }}>{t('Du bist noch in keiner Community.')}</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 8 }}>
                  {myCommunities.map(c => {
                    const checked = communityIds.includes(c.id)
                    return (
                      <button key={c.id} onClick={() => setCommunityIds(checked ? communityIds.filter(x => x !== c.id) : [...communityIds, c.id])} style={fRow(checked)}>
                        <span style={{ fontSize: 20 }}>{c.icon || '🏠'}</span>
                        <span style={{ flex: 1, fontSize: 14, fontWeight: 600, color: 'var(--color-text)' }}>{c.name}</span>
                        <div style={{ width: 18, height: 18, borderRadius: 4, border: `2px solid ${checked ? 'var(--color-accent)' : 'var(--color-border)'}`, background: checked ? 'var(--color-accent)' : 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                          {checked && <span style={{ color: '#fff', fontSize: 11, fontWeight: 700 }}>✓</span>}
                        </div>
                      </button>
                    )
                  })}
                </div>
              )
            )}

            {/* Geschwister-Auswahl (inline) */}
            {visibility === 'specific_include' && (
              <div style={{ marginTop: 8 }}>
                <SiblingPickerFeed selected={visibilityUserIds} onChange={setVisibilityUserIds} />
              </div>
            )}

            <button
              onClick={() => setPhase('review')}
              disabled={!formValid}
              style={{ ...fPrimaryBtn(formValid), marginTop: 22 }}
            >{t('Weiter zur Übersicht')}</button>
          </div>
        ) : (
          <div style={{ padding: '0 16px 28px' }}>
            {/* Übersicht */}
            <div style={{ background: 'var(--color-bg-secondary)', borderRadius: 14, padding: '14px 16px', marginBottom: 14 }}>
              {title.trim() && <p style={{ margin: '0 0 4px', fontSize: 15, fontWeight: 800, color: 'var(--color-text)' }}>{title.trim()}</p>}
              <p style={{ margin: 0, fontSize: 13, color: 'var(--color-text-secondary)', lineHeight: 1.6, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{body.trim()}</p>
              {photoPreview && <img src={photoPreview} alt="" style={{ width: '100%', maxHeight: 200, objectFit: 'cover', borderRadius: 10, marginTop: 10, display: 'block' }} />}
            </div>
            <FeedSummaryRow label={t('Kategorie')} value={catObj ? `${catObj.emoji} ${catObj.label}` : '—'} />
            <FeedSummaryRow label={t('Bibelstelle')} value={verses.length ? verses.map(v => v.att.referenceLabel).join(', ') : '—'} />
            <FeedSummaryRow label={t('Sichtbarkeit')} value={
              visibility === 'communities'
                ? t('{label} · {n} ausgewählt', { label: visObj?.label, n: communityIds.length })
                : visibility === 'specific_include'
                ? t('{label} · {n} ausgewählt', { label: visObj?.label, n: visibilityUserIds.length })
                : (visObj?.label || '')
            } />

            <div style={{ display: 'flex', gap: 10, marginTop: 22 }}>
              <button onClick={() => setPhase('form')} disabled={submitting} style={{ padding: '13px 18px', borderRadius: 12, border: '1.5px solid var(--color-border)', background: 'var(--color-bg)', color: 'var(--color-text-secondary)', fontSize: 14, fontWeight: 600, cursor: submitting ? 'default' : 'pointer' }}>{t('← Zurück')}</button>
              <button onClick={handleSubmit} disabled={submitting} style={{ ...fPrimaryBtn(!submitting), flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                {submitting && <Loader2 size={14} style={{ animation: 'spin 1s linear infinite' }} />}
                {submitting ? t('Wird geteilt…') : t('Beitrag teilen')}
              </button>
            </div>
          </div>
        )}
      </div>

      {showVersePicker && (
        <VersePickerSheet
          onClose={() => setShowVersePicker(false)}
          onSelect={(att) => { attachVerse(att); setShowVersePicker(false) }}
        />
      )}
    </div>
  )
}
