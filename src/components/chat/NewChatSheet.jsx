import { useState } from 'react'
import { useFriendships } from '../../hooks/useFriendships'
import { useT } from '../../i18n'
import SearchField from '../common/SearchField'
import SheetHandle from '../common/SheetHandle'
import ChatAvatar from './ChatAvatar'

// „Neue Nachricht“: Geschwister auswählen → Direktchat
export default function NewChatSheet({ onClose, onSelect }) {
  const { t } = useT()
  const { friends } = useFriendships()
  const [query, setQuery] = useState('')
  const q = query.trim().toLowerCase()
  const people = friends
    .map(f => f.otherUser)
    .filter(p => p && (!q || `${p.full_name || ''} ${p.username || ''}`.toLowerCase().includes(q)))
    .sort((a, b) => (a.full_name || a.username || '').localeCompare(b.full_name || b.username || ''))

  return (
    <>
      <div onClick={onClose} style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.5)', zIndex: 40 }} />
      <div style={{ position: 'fixed', bottom: 0, left: '50%', transform: 'translateX(-50%)', width: '100%', maxWidth: 480, backgroundColor: 'var(--color-surface)', borderRadius: '20px 20px 0 0', zIndex: 50, padding: '16px 20px 0', animation: 'sheetSlideUp 0.3s ease-out', maxHeight: '70vh', display: 'flex', flexDirection: 'column' }}>
        <SheetHandle onClose={onClose} margin="0 auto 16px" />
        <h3 style={{ fontFamily: 'var(--font-ui)', fontSize: 18, fontWeight: 700, color: 'var(--color-text)', margin: '0 0 14px' }}>{t('Neue Nachricht')}</h3>
        <div style={{ marginBottom: 10, display: 'flex' }}><SearchField onCard value={query} onChange={setQuery} placeholder={t('Geschwister suchen…')} /></div>
        <div style={{ overflowY: 'auto', flex: 1, paddingBottom: 'calc(var(--bottom-nav-h, 64px) + 16px)' }}>
          {people.length === 0 && (
            <p style={{ fontFamily: 'var(--font-ui)', fontSize: 14, color: 'var(--color-text-secondary)', textAlign: 'center', padding: '20px 0' }}>{t('Keine Geschwister gefunden.')}</p>
          )}
          {people.map(p => (
            <button key={p.id} type="button" onClick={() => onSelect(p.id)} style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%', padding: '8px 0', border: 'none', background: 'none', cursor: 'pointer', textAlign: 'left' }}>
              <ChatAvatar name={p.full_name || p.username} image={p.avatar_url} isChristian={p.is_christian} size={42} />
              <span style={{ minWidth: 0, fontFamily: 'var(--font-ui)' }}>
                <span style={{ display: 'block', fontSize: 15, fontWeight: 600, color: 'var(--color-text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.full_name || p.username}</span>
                {p.username && <span style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 13, color: 'var(--color-text-secondary)' }}>@{p.username}</span>}
              </span>
            </button>
          ))}
        </div>
      </div>
    </>
  )
}
