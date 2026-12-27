import { useState } from 'react'
import { BellRing, Flag, Link2, Trash2, UserPlus, UserRound } from 'lucide-react'
import { useT } from '../../i18n'
import { useToast } from '../../context/ToastContext'
import Sheet from '../engage/Sheet'
import Avatar, { personName } from '../common/Avatar'

function Row({ icon: Icon, title, text, onClick, danger, busy }) {
  return (
    <button type="button" className="set-row" onClick={onClick} disabled={busy} style={{ width: '100%', minHeight: 58, opacity: busy ? 0.6 : 1 }}>
      <span className="set-icon" style={danger ? { color: 'var(--color-error-text)' } : undefined}><Icon size={19} /></span>
      <span style={{ flex: 1, minWidth: 0, textAlign: 'left' }}>
        <span style={{ display: 'block', fontSize: 15.5, fontWeight: 600, color: danger ? 'var(--color-error-text)' : 'var(--color-text)' }}>{title}</span>
        {text && <span style={{ display: 'block', marginTop: 1, fontSize: 13, color: 'var(--color-text-secondary)' }}>{text}</span>}
      </span>
    </button>
  )
}

export function PeopleSheet({ live, me, onProfile, onInvite, onClose }) {
  const { t } = useT()
  const rest = live.count - live.people.length
  return (
    <Sheet onClose={onClose} label={t('Wer betet mit?')}>
      <h2 style={{ margin: '4px 0 2px', fontSize: 21, fontWeight: 800, letterSpacing: '-.02em' }}>{live.count === 1 ? t('Du bist gerade allein hier') : t('{n} beten gerade', { n: live.count })}</h2>
      <p style={{ margin: '0 0 12px', fontSize: 13.5, lineHeight: 1.45, color: 'var(--color-text-secondary)' }}>{t('Die Lichter zeigen nur ungefähr, wo jemand betet, und nur wenn die Person auf der Weltkarte sichtbar ist.')}</p>
      <button type="button" className="eg-btn wide" onClick={onInvite}><UserPlus size={18} />{t('Geschwister einladen')}</button>
      <div style={{ marginTop: 10 }}>
        {live.people.map(p => (
          <button key={p.id} type="button" className="lv-row" onClick={() => onProfile(p.id)}>
            <Avatar person={p} size={42} /><b>{p.id === me ? t('Du') : personName(p)}</b>
          </button>
        ))}
        {rest > 0 && <p style={{ margin: '8px 0 0', fontSize: 13.5, color: 'var(--color-text-secondary)' }}>{t('und {n} weitere', { n: rest })}</p>}
      </div>
    </Sheet>
  )
}

export function InviteSheet({ live, onShare, onClose }) {
  const { t } = useT()
  const { showToast } = useToast()
  const [busy, setBusy] = useState(false)
  async function notify() {
    setBusy(true)
    try {
      const n = await live.invite()
      showToast(n > 0 ? (n === 1 ? t('1 Person bekommt jetzt eine Nachricht') : t('{n} Geschwister bekommen jetzt eine Nachricht', { n })) : t('Gerade ist niemand zum Einladen da. Teile den Link.'))
      if (n > 0) onClose(); else setBusy(false)
    } catch (e) {
      setBusy(false)
      showToast(/rate_limited/.test(e.message) ? t('Du hast gerade erst eingeladen. In ein paar Stunden geht es wieder.') : t('Das hat nicht geklappt. Versuche es noch einmal.'), 'error')
    }
  }
  return (
    <Sheet onClose={onClose} label={t('Zum Live-Gebet einladen')}>
      <h2 style={{ margin: '4px 0 12px', fontSize: 21, fontWeight: 800, letterSpacing: '-.02em' }}>{t('Zum Live-Gebet einladen')}</h2>
      <div className="set-group">
        <Row icon={BellRing} title={t('Geschwister benachrichtigen')} text={t('Alle deine Geschwister sehen: Du betest gerade.')} onClick={notify} busy={busy} />
        <Row icon={Link2} title={t('Link teilen')} text={t('Per Chat, in eine Community oder mit anderen Apps')} onClick={onShare} />
      </div>
    </Sheet>
  )
}

export function LineSheet({ line, isAdmin, onProfile, onReport, onRemove, onClose }) {
  const { t } = useT()
  return (
    <Sheet onClose={onClose} label={t('Nachricht')}>
      <p style={{ margin: '4px 0 14px', padding: '11px 14px', borderRadius: 16, backgroundColor: 'var(--color-fill)', fontSize: 15, lineHeight: 1.4, overflowWrap: 'anywhere' }}>{line.body}</p>
      <div className="set-group">
        {!line.own && <Row icon={UserRound} title={t('Profil ansehen')} text={personName(line.user)} onClick={() => onProfile(line.user.id)} />}
        {!line.own && <Row icon={Flag} title={t('Melden oder blockieren')} onClick={onReport} />}
        {(line.own || isAdmin) && <Row icon={Trash2} danger title={line.own ? t('Nachricht zurückziehen') : t('Nachricht entfernen')} onClick={onRemove} />}
      </div>
    </Sheet>
  )
}
