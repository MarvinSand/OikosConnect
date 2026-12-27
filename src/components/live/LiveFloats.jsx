import { useEffect, useRef } from 'react'
import { firstName } from '../common/Avatar'

// Fliegende „🙏 Anna“ neben der Kugel. apiRef erhält add(user).
export default function LiveFloats({ apiRef }) {
  const ref = useRef(null)
  useEffect(() => {
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    apiRef.current = user => {
      const host = ref.current
      if (!host || host.childElementCount > 8) return
      const el = document.createElement('div'); el.className = 'lv-float'
      const name = document.createElement('b'); name.textContent = firstName(user)
      el.append('🙏', name); host.appendChild(el)
      const x = -Math.random() * 40
      const up = Math.max(60, Math.min(150 + Math.random() * 60, host.parentElement.clientHeight - 70)) // nicht über die Kopfzeile
      const frames = calm ? [{ opacity: 0 }, { opacity: 1, offset: 0.1 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }] : [
        { transform: 'translate(0, 24px) scale(.6)', opacity: 0 },
        { transform: `translate(${x * 0.3}px, -${up * 0.16}px) scale(1)`, opacity: 1, offset: 0.14 },
        { transform: `translate(${x * 1.1}px, -${up * 0.66}px) scale(1)`, opacity: 1, offset: 0.68 },
        { transform: `translate(${x * 0.5}px, -${up}px) scale(.92)`, opacity: 0 }]
      const done = () => el.remove()
      el.animate(frames, { duration: 3600, easing: 'cubic-bezier(.25,.6,.35,1)', fill: 'both' }).finished.then(done, done)
    }
    return () => { apiRef.current = null }
  }, [apiRef])
  return <div ref={ref} className="lv-floats" aria-hidden="true" />
}
