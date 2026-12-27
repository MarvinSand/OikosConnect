import { useEffect, useRef, useState } from 'react'
import QuickPost from './QuickPost'
import { useT } from '../../i18n'

// Nach einem Event: erst Foto wählen, dann vorausgefüllter Beitrag
export default function EventPhoto({ event, onPosted, onClose }) {
  const { t } = useT()
  const [photo, setPhoto] = useState(null)
  const input = useRef(null)
  useEffect(() => {
    const el = input.current
    el.click()
    el.addEventListener('cancel', onClose)
    return () => el.removeEventListener('cancel', onClose)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      <input ref={input} type="file" accept="image/*" hidden onChange={e => { const f = e.target.files?.[0]; if (f) setPhoto(f); else onClose() }} />
      {photo && <QuickPost initialPhoto={photo} initialCategory="meilenstein" initialBody={t('Das war „{title}“ {emoji}', { title: event.title, emoji: event.emoji || '' }).trim()} onPosted={onPosted} onClose={onClose} />}
    </>
  )
}
