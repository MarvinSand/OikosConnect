import { useState, lazy, Suspense } from 'react'
import { X, Link2, Send, Check, Users, Newspaper, Share2, Copy, Download } from 'lucide-react'
import BodyPortal from './BodyPortal'
import ForwardSheet from '../prayer/ForwardSheet'
import { useAuth } from '../../hooks/useAuth'
import { useToast } from '../../context/ToastContext'
import { useT } from '../../i18n'
import SheetHandle from './SheetHandle'
import { canSaveImage, canShareImage, saveImage, shareImage } from '../../lib/shareImage'

const FeedPostSheet = lazy(() => import('../feed/FeedPostSheet'))

// Gemeinsames Teilen-Fenster (wie bei Instagram) für ALLE Stellen der App:
//   1. An Geschwister senden (Direktnachricht)
//   2. In einer Community teilen (Community-Chat)
//   3. Als Feed-Beitrag teilen
//   4. Link kopieren
//   5. Mit anderen Apps teilen (System-Teilen-Dialog, nur wo vorhanden)
//
// Props:
//   heading   Titel des Fensters („Bibelstudium teilen“)
//   preview   { title, subtitle?, emoji?, image? } – Vorschau-Karte
//   url       teilbarer Link (optional; ohne Link wird `text` kopiert/geteilt)
//   text      kurzer Begleittext (System-Teilen, Standard-Nachricht, Feed-Text)
//   message   Felder der Chat-Nachricht (Objekt oder Funktion); Standard = Text + Link
//   feed      false = ohne Feed-Option; sonst { body?, title?, category?, verse?, photo? } als Vorbelegung
//             (photo: Blob oder Funktion, die eines liefert)
//   image     { blob, name } – ein fertiges Bild teilen (Verskarte, Rückblick) statt Link/Text:
//             geht als Foto in Chats, an andere Apps (Instagram, WhatsApp …) oder aufs Gerät
//   onShared  wird nach einem erfolgreich geposteten Feed-Beitrag aufgerufen
//   layer     z-index (Standard 10000, über Karten/Sheets/Nav)
export default function ShareSheet(props) {
  // React-Events laufen durch Portale zurück in den Vorfahren – ein Klick im
  // Fenster darf keine umgebende Karte/Overlay auslösen.
  return <div style={{ display: 'contents' }} onClick={e => e.stopPropagation()}><ShareSheetInner {...props} /></div>
}

function ShareSheetInner({ heading, preview, url, text, message, feed, image, layer = 10000, onShared, onClose }) {
  const { t } = useT()
  const { user } = useAuth()
  const { showToast } = useToast()
  const [view, setView] = useState('main') // 'main' | 'dm' | 'community' | 'feed'
  const [copied, setCopied] = useState(false)
  const [feedPhoto, setFeedPhoto] = useState(null)

  const plain = [text, url].filter(Boolean).join('\n\n')
  const canSystemShare = image ? canShareImage() : typeof navigator !== 'undefined' && typeof navigator.share === 'function'
  const buildMessage = convId => (image ? photoMessage(image.blob, convId, user.id) : (typeof message === 'function' ? message() : message) || { type: 'text', text: plain })
  const previewTitle = preview?.title
  const back = () => setView('main')

  if (view === 'dm' || view === 'community') {
    return (
      <ForwardSheet
        previewTitle={previewTitle}
        mode={view === 'dm' ? 'friends' : 'communities'}
        heading={view === 'dm' ? t('An Geschwister senden') : t('In Community teilen')}
        layer={layer}
        buildMessage={buildMessage}
        onBack={back}
        onClose={onClose}
      />
    )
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
              if (post) { showToast(t('Beitrag geteilt 🙌')); onShared?.(); onClose() }
              else showToast(t('Fehler beim Posten'), 'error')
            }}
          /></Suspense>
        </div>
      </BodyPortal>
    )
  }

  async function copy() {
    const value = url || text || ''
    try {
      await navigator.clipboard.writeText(value)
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
      await navigator.share({ title: previewTitle || t('Oikos Connect'), text: text || previewTitle || '', ...(url ? { url } : {}) })
      onClose()
    } catch {
      // Nutzer hat den Share-Dialog abgebrochen – nichts tun
    }
  }

  const row = { display: 'flex', alignItems: 'center', gap: 12, width: '100%', padding: '11px 14px', borderRadius: 14, border: '1.5px solid var(--color-warm-3)', background: 'var(--color-bg)', cursor: 'pointer', textAlign: 'left' }
  const icon = bg => ({ width: 38, height: 38, borderRadius: '50%', backgroundColor: bg, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 })
  const h = { fontFamily: 'var(--font-ui)', fontSize: 14, fontWeight: 700, color: 'var(--color-text)', margin: 0 }
  const sub = { fontFamily: 'var(--font-ui)', fontSize: 12, color: 'var(--color-text-muted)', margin: 0 }
  const ellipsis = { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }

  return (
    <BodyPortal>
      <div onClick={onClose} style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.4)', zIndex: layer }} />
      <div role="dialog" aria-label={heading} style={{
        position: 'fixed', bottom: 0, left: '50%', transform: 'translateX(-50%)', width: '100%', maxWidth: 480,
        backgroundColor: 'var(--color-white)', borderRadius: '20px 20px 0 0', zIndex: layer + 1,
        padding: '16px 20px calc(24px + env(safe-area-inset-bottom, 0px))', animation: 'sheetSlideUp 0.3s ease-out',
        maxHeight: '92vh', overflowY: 'auto',
      }}>
        <SheetHandle onClose={onClose} />
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
          <h3 style={{ fontFamily: 'var(--font-ui)', fontSize: 19, fontWeight: 700, color: 'var(--color-text)', margin: 0 }}>{heading || t('Teilen')}</h3>
          <button onClick={onClose} aria-label={t('Schließen')} style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'var(--color-text-muted)', padding: 4 }}><X size={18} /></button>
        </div>

        {previewTitle && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 12px', borderRadius: 14, backgroundColor: 'var(--color-bg-secondary)', marginBottom: 12 }}>
            {preview.image
              ? <img src={preview.image} alt="" style={{ width: 44, height: 44, borderRadius: 12, objectFit: 'cover', flexShrink: 0 }} />
              : <div style={{ width: 44, height: 44, borderRadius: 12, backgroundColor: 'var(--color-accent-light)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 22, flexShrink: 0 }}>{preview.emoji || '🔗'}</div>}
            <div style={{ minWidth: 0, flex: 1 }}>
              <p style={{ ...h, ...ellipsis }}>{previewTitle}</p>
              {preview.subtitle && <p style={{ ...sub, ...ellipsis }}>{preview.subtitle}</p>}
            </div>
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <button onClick={() => setView('dm')} style={row}>
            <div style={icon('var(--color-accent-light)')}><Send size={17} color="var(--color-accent-dark)" /></div>
            <div style={{ flex: 1 }}><p style={h}>{t('An Geschwister senden')}</p><p style={sub}>{t('Als Direktnachricht in Oikos Connect')}</p></div>
          </button>
          <button onClick={() => setView('community')} style={row}>
            <div style={icon('var(--color-accent-light)')}><Users size={17} color="var(--color-accent-dark)" /></div>
            <div style={{ flex: 1 }}><p style={h}>{t('In Community teilen')}</p><p style={sub}>{t('In den Chat einer deiner Communities')}</p></div>
          </button>
          {feed !== false && (
            <button onClick={openFeed} style={row}>
              <div style={icon('var(--color-accent-light)')}><Newspaper size={17} color="var(--color-accent-dark)" /></div>
              <div style={{ flex: 1 }}><p style={h}>{t('Als Feed-Beitrag teilen')}</p><p style={sub}>{t('Als eigenen Beitrag im Feed posten')}</p></div>
            </button>
          )}
          {!image && (
            <button onClick={copy} style={row}>
              <div style={icon('var(--color-warm-4)')}>{copied ? <Check size={17} color="var(--color-warm-1)" /> : url ? <Link2 size={17} color="var(--color-warm-1)" /> : <Copy size={17} color="var(--color-warm-1)" />}</div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <p style={h}>{url ? t('Link kopieren') : t('Text kopieren')}</p>
                <p style={{ ...sub, ...ellipsis }}>{url || text}</p>
              </div>
            </button>
          )}
          {image && canSaveImage() && (
            <button onClick={() => { saveImage(image.blob, image.name); showToast(t('Bild gespeichert ✓')); onClose() }} style={row}>
              <div style={icon('var(--color-warm-4)')}><Download size={17} color="var(--color-warm-1)" /></div>
              <div style={{ flex: 1 }}><p style={h}>{t('Bild speichern')}</p><p style={sub}>{t('Auf diesem Gerät')}</p></div>
            </button>
          )}
          {canSystemShare && (
            <button onClick={system} style={row}>
              <div style={icon('var(--color-warm-4)')}><Share2 size={17} color="var(--color-warm-1)" /></div>
              <div style={{ flex: 1 }}><p style={h}>{t('Mit anderen Apps teilen')}</p><p style={sub}>{image ? t('Instagram, WhatsApp, Fotos …') : t('Messenger, E-Mail … – auch an Leute ohne App')}</p></div>
            </button>
          )}
        </div>
      </div>
    </BodyPortal>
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
