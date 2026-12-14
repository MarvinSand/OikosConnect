import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import BodyPortal from './BodyPortal'

// Bild, das beim Antippen im Vollbild (Lightbox) größer angezeigt wird.
export default function ZoomImage({ src, alt = '', style, className, loading, decoding }) {
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (!open) return
    const onKey = e => { if (e.key === 'Escape') setOpen(false) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  return (
    <>
      <img
        src={src}
        alt={alt}
        loading={loading}
        decoding={decoding}
        className={className}
        style={{ ...style, cursor: 'zoom-in' }}
        onClick={e => { e.stopPropagation(); setOpen(true) }}
      />
      {open && (
        <BodyPortal>
          <div
            data-no-swipe-back
            onClick={e => { e.stopPropagation(); setOpen(false) }}
            style={{ position: 'fixed', inset: 0, zIndex: 200, background: 'rgba(0,0,0,0.92)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 'env(safe-area-inset-top) 12px 12px', cursor: 'zoom-out' }}
          >
            <button
              type="button"
              aria-label="Schließen"
              onClick={e => { e.stopPropagation(); setOpen(false) }}
              style={{ position: 'absolute', top: 'calc(env(safe-area-inset-top) + 12px)', right: 12, width: 40, height: 40, borderRadius: 20, border: 'none', background: 'rgba(255,255,255,0.18)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
            >
              <X size={22} />
            </button>
            <img src={src} alt={alt} style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain', borderRadius: 6 }} onClick={e => e.stopPropagation()} />
          </div>
        </BodyPortal>
      )}
    </>
  )
}
