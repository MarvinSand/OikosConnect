import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { closePrompt, usePrompt } from '../../lib/engage'
import { haptic } from '../../lib/haptics'
import { useT } from '../../i18n'
import './engage.css'

// Kleiner Hinweis über der Navigation („Magst du davon erzählen?“). Stört nicht:
// verschwindet nach 12 Sekunden, per ✕ oder durch Wischen nach unten.
export default function PromptCard() {
  const prompt = usePrompt()
  return prompt ? createPortal(<Card key={prompt.key} prompt={prompt} />, document.body) : null
}

function Card({ prompt }) {
  const { t } = useT()
  const [leaving, setLeaving] = useState(false)
  const ref = useRef(null)
  const start = useRef(null)

  const leave = declined => {
    setLeaving(true)
    setTimeout(() => closePrompt(declined), 220)
  }
  useEffect(() => {
    // Ohne Animation (Bewegung reduziert) endet der Balken nicht von selbst
    const id = setTimeout(() => leave(false), 16000)
    return () => clearTimeout(id)
  }, [])

  const move = e => {
    if (start.current == null) return
    ref.current.style.translate = `0 ${Math.max(0, e.clientY - start.current)}px`
  }
  const up = e => {
    if (start.current == null) return
    const dy = e.clientY - start.current
    start.current = null
    if (dy > 36) { leave(true); return }
    ref.current.style.translate = ''
  }

  return (
    <div ref={ref} role="status" className={`eg-float${leaving ? ' leaving' : ''}`}
      onPointerDown={e => { start.current = e.clientY }} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { start.current = null; ref.current.style.translate = '' }}>
      <span className="eg-float-emoji" aria-hidden="true">{prompt.emoji}</span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: 15, fontWeight: 700, lineHeight: 1.3 }}>{prompt.title}</span>
        {prompt.text && <span style={{ display: 'block', marginTop: 1, fontSize: 13, lineHeight: 1.4, color: 'var(--color-text-secondary)' }}>{prompt.text}</span>}
        <button type="button" className="eg-btn press-scale" style={{ minHeight: 36, marginTop: 9, padding: '6px 15px', fontSize: 14, borderRadius: 12 }}
          onClick={() => { haptic('light'); closePrompt(); prompt.onAct() }}>{prompt.cta}</button>
      </span>
      <button type="button" onClick={() => leave(true)} aria-label={t('Schließen')} style={{ alignSelf: 'flex-start', width: 34, height: 34, margin: '-6px -6px 0 0', flexShrink: 0, border: 'none', background: 'none', cursor: 'pointer', color: 'var(--color-text-secondary)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><X size={18} /></button>
      <span className="eg-timer" aria-hidden="true" onAnimationEnd={() => leave(false)} />
    </div>
  )
}
