import { useState, useEffect, useMemo, lazy, Suspense } from 'react'
import { X, Link2, Check, Newspaper, Share, Copy, Download, Palette, Loader2, Users } from 'lucide-react'
import BodyPortal from './BodyPortal'
import Sheet from '../engage/Sheet'
import SearchField from './SearchField'
import Avatar, { initialsOf } from './Avatar'
import { useAuth } from '../../hooks/useAuth'
import { useToast } from '../../context/ToastContext'
import { useT } from '../../i18n'
import { canSaveImage, canShareImage, saveImage, shareImage } from '../../lib/shareImage'
import { cachedShareTargets, loadShareTargets, sendToTargets, sortByRecent } from '../../lib/shareTargets'
import { haptic } from '../../lib/haptics'
import './share.css'

const FeedPostSheet = lazy(() => import('../feed/FeedPostSheet'))
const QuotePostSheet = lazy(() => import('../feed/QuotePostSheet'))
const ShareStudio = lazy(() => import('../share/ShareStudio'))

// Gemeinsames Teilen-Fenster (wie bei Instagram) für ALLE Stellen der App: oben Geschwister und
// Communities zum Antippen, unten eine Reihe runder Knöpfe (Feed, Story & Bild, Link, WhatsApp, mehr).
//
// Props:
//   heading   Titel des Fensters („Bibelstudium teilen“)
//   preview   { title, subtitle?, emoji?, image? }
//   url       teilbarer Link (optional; ohne Link wird `text` kopiert/geteilt)
//   text      kurzer Begleittext (WhatsApp, andere Apps, Standard-Nachricht, Feed-Text)
//   message   Felder der Chat-Nachricht (Objekt oder Funktion); Standard = Text + Link
//   feed      false = ohne Feed-Option · { shared, photo? } = Original eingebettet (lib/sharedContent) ·
//             sonst { body?, title?, category?, verse?, photo? } als Vorbelegung (photo: Blob oder Funktion)
//   design    Inhalt für „Story & Bild“ (siehe share/ShareStudio.jsx); ohne = Knopf fehlt
//   image     { blob, name } – ein fertiges Bild teilen statt Link/Text: geht als Foto in Chats,
//             an andere Apps (Instagram, WhatsApp …) oder aufs Gerät
//   external  false = nichts aus der App hinausgeben (Inhalt ist nicht für alle bestimmt)
//   onShared  wird nach einem erfolgreich geposteten Feed-Beitrag aufgerufen
//   layer     z-index (Standard 10000, über Karten/Sheets/Nav)
export default function ShareSheet(props) {
  // React-Events laufen durch Portale zurück in den Vorfahren – ein Klick im
  // Fenster darf keine umgebende Karte/Overlay auslösen.
  return <div style={{ display: 'contents' }} onClick={e => e.stopPropagation()}><ShareSheetInner {...props} /></div>
}

function ShareSheetInner({ heading, preview, url, text, message, feed, design, image, external = true, layer = 10000, onShared, onClose }) {
  const { t } = useT()
  const { user } = useAuth()
  const { showToast } = useToast()
  const [view, setView] = useState('main') // 'main' | 'feed' | 'design'
  const [copied, setCopied] = useState(false)
  const [feedPhoto, setFeedPhoto] = useState(null)
  const [targets, setTargets] = useState(() => cachedShareTargets(user?.id))
  const [failed, setFailed] = useState(false)
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState([])
  const [note, setNote] = useState('')
  const [sending, setSending] = useState(false)

  useEffect(() => {
    if (!user) return
    let off = false
    loadShareTargets(user.id).then(l => { if (!off) setTargets(l) }, () => { if (!off) setFailed(true) })
    return () => { off = true }
  }, [user?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const list = useMemo(() => {
    const sorted = sortByRecent(user?.id, targets || [])
    const q = query.trim().toLowerCase()
    return q ? sorted.filter(x => x.name.toLowerCase().includes(q)) : sorted
  }, [targets, query, user?.id])

  const plain = [text, url].filter(Boolean).join('\n\n')
  const buildMessage = convId => (image ? photoMessage(image.blob, convId, user.id) : (typeof message === 'function' ? message() : message) || { type: 'text', text: plain })
  const back = () => setView('main')
  const posted = () => { onShared?.(); onClose() }

  if (view === 'design') {
    return <Suspense fallback={null}><ShareStudio {...design} feed={feed} layer={layer + 10} onShared={posted} onClose={back} /></Suspense>
  }
  if (view === 'feed' && feed?.shared) {
    return <Suspense fallback={null}><QuotePostSheet shared={feed.shared} photo={feedPhoto} layer={layer + 10} onClose={back} onPosted={posted} /></Suspense>
  }
  if (view === 'feed') {
    const f = feed || {}
    return (
      <BodyPortal>
        <div style={{ position: 'fixed', inset: 0, zIndex: layer + 10 }}>
          <Suspense fallback={null}><FeedPostSheet
            initialBody={f.body ?? plain}
            initialTitle={f.title || ''}
            initialCategory={f.category || null}
            initialVerse={f.verse || null}
            initialPhoto={feedPhoto}
            onClose={back}
            onSubmit={async (data) => {
              const { createFeedPost } = await import('../../hooks/useFeed')
              const post = user ? await createFeedPost(user.id, data) : null
              if (post) { showToast(t('Beitrag geteilt 🙌')); posted() }
              else showToast(t('Fehler beim Posten'), 'error')
            }}
          /></Suspense>
        </div>
      </BodyPortal>
    )
  }

  function toggle(key) {
    haptic('light')
    setSelected(prev => (prev.includes(key) ? prev.filter(k => k !== key) : [...prev, key]))
  }

  async function send() {
    if (!selected.length || sending) return
    setSending(true)
    const ok = await sendToTargets(user.id, selected, buildMessage, note.trim())
    setSending(false)
    if (!ok) { showToast(t('Senden hat nicht geklappt'), 'error'); return }
    haptic('success')
    showToast(ok < selected.length ? t('An {ok} von {n} gesendet', { ok, n: selected.length }) : ok === 1 ? t('Gesendet ✓') : t('An {ok} Chats gesendet ✓', { ok }))
    onClose()
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(url || text || '')
      haptic('light')
      setCopied(true)
      showToast(url ? t('Link kopiert ✓') : t('Text kopiert ✓'))
      setTimeout(onClose, 700)
    } catch {
      showToast(t('Link konnte nicht kopiert werden'), 'error')
    }
  }

  async function openFeed() {
    try {
      const p = feed?.photo
      if (p) setFeedPhoto(typeof p === 'function' ? await p() : p)
      setView('feed')
    } catch { showToast(t('Bild konnte nicht erstellt werden'), 'error') }
  }

  async function system() {
    if (image) {
      try { if (await shareImage(image.blob, image.name)) onClose() } catch { showToast(t('Teilen hat nicht geklappt'), 'error') }
      return
    }
    try {
      await navigator.share({ title: preview?.title || t('Oikos Connect'), text: text || preview?.title || '', ...(url ? { url } : {}) })
      onClose()
    } catch {
      // Nutzer hat den Share-Dialog abgebrochen – nichts tun
    }
  }

  function whatsapp() {
    window.open(`https://wa.me/?text=${encodeURIComponent(plain)}`, '_blank', 'noopener')
    onClose()
  }

  const canSystem = external && (image ? canShareImage() : typeof navigator !== 'undefined' && typeof navigator.share === 'function')
  const actions = [
    image && canSystem && { id: 'apps', icon: Share, label: t('Instagram & Co.'), look: 'story', run: system },
    feed !== false && { id: 'feed', icon: Newspaper, label: t('Feed'), look: 'accent', run: openFeed },
    design && external && !image && { id: 'design', icon: Palette, label: t('Story & Bild'), look: 'story', run: () => setView('design') },
    !image && (url || external) && { id: 'copy', icon: copied ? Check : url ? Link2 : Copy, label: url ? t('Link kopieren') : t('Text kopieren'), run: copy },
    !image && external && plain && { id: 'whatsapp', icon: WhatsAppIcon, label: 'WhatsApp', look: 'whatsapp', run: whatsapp },
    image && canSaveImage() && { id: 'save', icon: Download, label: t('Speichern'), run: () => { saveImage(image.blob, image.name); showToast(t('Bild gespeichert ✓')); onClose() } },
    !image && canSystem && { id: 'more', icon: Share, label: t('Mehr'), run: system },
  ].filter(Boolean)

  const loading = !targets && !failed

  return (
    <Sheet onClose={onClose} label={heading || t('Teilen')} layer={layer} padding="14px 20px" style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden', maxHeight: '88dvh' }}>
      <div className="share-head" data-sheet-drag>
        {preview && (preview.image
          ? <img src={preview.image} alt="" className="share-thumb" />
          : <span className="share-thumb" aria-hidden>{preview.emoji || '🔗'}</span>)}
        <div style={{ flex: 1, minWidth: 0 }}>
          <h3>{heading || t('Teilen')}</h3>
          {preview?.title && <p>{preview.title}</p>}
        </div>
        <button type="button" className="share-x" onClick={onClose} aria-label={t('Schließen')}><X size={20} /></button>
      </div>

      {(loading || targets?.length > 0) && (
        <>
          <SearchField value={query} onChange={setQuery} placeholder={t('Geschwister & Communities suchen…')} onCard />
          <div className="share-grid hide-scrollbar" role="group" aria-label={t('Senden an')}>
            {loading && Array.from({ length: 8 }, (_, i) => <span key={i} className="share-skeleton" />)}
            {list.map(x => {
              const on = selected.includes(x.key)
              return (
                <button key={x.key} type="button" className="share-person press-scale" aria-pressed={on} onClick={() => toggle(x.key)}>
                  <span className={`share-face${x.community ? ' is-community' : ''}`}>
                    {x.community && !x.avatar_url
                      ? <span className="share-tile">{initialsOf(x.name)}</span>
                      : <Avatar person={x} size={60} style={x.community ? { borderRadius: 19 } : undefined} />}
                    {x.community && !on && <span className="share-kind"><Users size={11} strokeWidth={2.6} /></span>}
                    {on && <span className="share-check"><Check size={13} strokeWidth={3.2} /></span>}
                  </span>
                  <span className="share-name">{x.name}</span>
                </button>
              )
            })}
            {!loading && !list.length && <p className="share-empty">{t('Niemand gefunden')}</p>}
          </div>
        </>
      )}
      {!loading && !targets?.length && <p className="share-empty" style={{ padding: '10px 0 18px' }}>{failed ? t('Kontakte konnten nicht geladen werden.') : t('Sobald du mit Geschwistern verbunden oder in einer Community bist, kannst du hier direkt an sie senden.')}</p>}

      <div className="share-bottom">
        {selected.length > 0 ? (
          <div className="share-send">
            <input value={note} onChange={e => setNote(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') send() }} maxLength={500}
              placeholder={t('Nachricht hinzufügen …')} aria-label={t('Nachricht hinzufügen …')} />
            <button type="button" className="press-scale" onClick={send} disabled={sending}>
              {sending ? <Loader2 size={18} style={{ animation: 'spin 1s linear infinite' }} /> : selected.length > 1 ? t('Senden ({length})', { length: selected.length }) : t('Senden')}
            </button>
          </div>
        ) : (
          <div className="share-actions hide-scrollbar">
            {actions.map(({ id, icon: Icon, label, look, run }) => (
              <button key={id} type="button" className="press-scale" onClick={run}>
                <span className={`share-round${look ? ` is-${look}` : ''}`}><Icon size={23} strokeWidth={1.9} /></span>
                <span>{label}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </Sheet>
  )
}

// Hörer in der Sprechblase (eigene, vereinfachte Zeichnung)
function WhatsAppIcon({ size }) {
  return (
    <svg width={size + 3} height={size + 3} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M3.5 20.5l1.2-4.2a8.5 8.5 0 1 1 3.2 3.1z" />
      <path d="M9 8.3c-.9.9-.6 2.6 1.3 4.6s3.8 2.3 4.7 1.4l.5-.5-1.9-1.5-.9.6c-.8-.3-1.7-1.2-2-2l.6-.9L9.6 7.7z" fill="currentColor" stroke="none" />
    </svg>
  )
}

// Bild als Foto-Nachricht: je Unterhaltung ein eigener Ordner im Speicher
async function photoMessage(file, convId, userId) {
  const [{ supabase }, { compressImage }] = await Promise.all([import('../../lib/supabase'), import('../../lib/image')])
  const { blob, contentType, ext } = await compressImage(file, 1080, 0.8)
  const path = `${convId}/${userId}/${Date.now()}.${ext}`
  const { error } = await supabase.storage.from('chat-photos').upload(path, blob, { upsert: false, contentType, cacheControl: '31536000' })
  if (error) throw error
  return { type: 'photo', image_path: path, is_view_once: false }
}
