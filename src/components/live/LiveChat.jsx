import { useEffect, useRef, useState } from 'react'
import { ArrowUp } from 'lucide-react'
import { useT } from '../../i18n'
import Avatar, { firstName } from '../common/Avatar'

// Chat des Live-Gebets: nur für die, die gerade dabei sind
export default function LiveChat({ lines, disabled, onSay, onLine, voiceButton, voice }) {
  const { t } = useT()
  const [text, setText] = useState('')
  const box = useRef(null)
  const stick = useRef(true) // nur mitscrollen, wenn man unten steht

  useEffect(() => { if (stick.current && box.current) box.current.scrollTop = box.current.scrollHeight }, [lines])
  useEffect(() => { // Tastatur/Fenstergröße
    const el = box.current
    const ro = new ResizeObserver(() => { if (stick.current) el.scrollTop = el.scrollHeight })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  async function send(e) {
    e.preventDefault()
    const body = text.trim()
    if (!body || disabled) return
    setText(''); stick.current = true
    if (!await onSay(body)) setText(v => v || body)
  }

  return (
    <section className="lv-side" aria-label={t('Chat')}>
      <div ref={box} className="lv-chat hide-scrollbar" aria-live="polite" onScroll={e => { const el = e.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40 }}>
        <div className="lv-line sys"><p>{t('Schön, dass du da bist! Jede Minute kommt ein neues Anliegen. Bete mit und sag Amen.')}</p></div>
        {lines.map(l => l.kind === 'join' ? (
          <div key={l.id} className="lv-line sys"><Avatar person={l.user} size={20} /><p>{t('{name} betet jetzt mit', { name: firstName(l.user) })}</p></div>
        ) : (
          <button key={l.id} type="button" className={`lv-line${l.own ? ' own' : ''}`} style={{ opacity: l.pending ? 0.6 : 1 }} onClick={() => !l.pending && onLine(l)}>
            <Avatar person={l.user} size={28} />
            <p>{!l.own && <b>{firstName(l.user)}</b>}{l.body}</p>
          </button>
        ))}
      </div>
      {voice}
      <form className="lv-bar" onSubmit={send}>
        {voiceButton}
        <div className="lv-input">
          <input value={text} onChange={e => setText(e.target.value)} maxLength={300} placeholder={t('Schreib ein Gebet …')} aria-label={t('Schreib ein Gebet …')} enterKeyHint="send" autoComplete="off" />
          {text.trim() && <button type="submit" className="lv-send" aria-label={t('Senden')} onPointerDown={e => e.preventDefault()}><ArrowUp size={20} strokeWidth={2.6} /></button>}
        </div>
      </form>
    </section>
  )
}
