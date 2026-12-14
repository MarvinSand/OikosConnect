import { useRef, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import ZoomImage from '../common/ZoomImage'

// Event-Bilder: ein großes Bild, darunter kleine Vorschauen. Pfeile/Wischen schalten weiter.
export default function EventImageGallery({ urls, C }) {
  const [idx, setIdx] = useState(0)
  const touchX = useRef(null)
  const n = urls.length
  const cur = Math.min(idx, n - 1)
  const go = d => setIdx((cur + d + n) % n)

  const arrow = side => ({
    position: 'absolute', top: '50%', [side]: 8, transform: 'translateY(-50%)',
    width: 32, height: 32, borderRadius: '50%', border: 'none', cursor: 'pointer', padding: 0,
    background: 'rgba(0,0,0,0.55)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center',
  })

  return (
    <div style={{ margin: '0 0 14px' }}>
      <div
        style={{ position: 'relative' }}
        onTouchStart={e => { touchX.current = e.touches[0].clientX }}
        onTouchEnd={e => {
          if (touchX.current == null || n < 2) return
          const dx = e.changedTouches[0].clientX - touchX.current
          touchX.current = null
          if (Math.abs(dx) > 40) go(dx < 0 ? 1 : -1)
        }}
      >
        <ZoomImage
          key={urls[cur]}
          src={urls[cur]}
          style={{ width: '100%', maxHeight: 320, objectFit: 'contain', borderRadius: 12, display: 'block', background: C.bgSec }}
        />
        {n > 1 && (
          <>
            <button type="button" onClick={() => go(-1)} aria-label="‹" style={arrow('left')}><ChevronLeft size={18} /></button>
            <button type="button" onClick={() => go(1)} aria-label="›" style={arrow('right')}><ChevronRight size={18} /></button>
          </>
        )}
      </div>
      {n > 1 && (
        <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
          {urls.map((url, i) => (
            <button
              key={url}
              type="button"
              onClick={() => setIdx(i)}
              style={{
                width: 40, height: 40, padding: 0, borderRadius: 6, overflow: 'hidden', cursor: 'pointer', background: 'none',
                border: `2px solid ${i === cur ? C.accent : 'transparent'}`, opacity: i === cur ? 1 : 0.65,
              }}
            >
              <img src={url} alt="" loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
