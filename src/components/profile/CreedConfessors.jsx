import { useState, lazy, Suspense } from 'react'
import { useNavigate } from 'react-router-dom'
import { Eye, EyeOff } from 'lucide-react'
import Avatar, { personName, firstName } from '../common/Avatar'
import BodyPortal from '../common/BodyPortal'
import { useToast } from '../../context/ToastContext'
import { useT, getLocale } from '../../i18n'

const ProfileListOverlay = lazy(() => import('../feed/ProfileListOverlay'))

// „heute“, „gestern“ oder „am 28. Dez. 2026“
function dayLabel(iso, t) {
  const day = d => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const d = new Date(iso)
  const ago = Math.round((day(new Date()) - day(d)) / 86400000)
  if (ago <= 0) return t('heute')
  if (ago === 1) return t('gestern')
  return t('am {date}', { date: d.toLocaleDateString(getLocale(), { day: 'numeric', month: 'short', year: 'numeric' }) })
}
// Wie oft und wann zuletzt. Den ganzen Verlauf sieht nur die Person selbst.
const confessedLabel = (p, t) => p.last
  ? t('{n}× bekannt, zuletzt {day}', { n: p.times, day: dayLabel(p.last, t) })
  : t('{n}× bekannt', { n: p.times })

// „Wer bekennt mit“: nur Personen, die sich selbst zeigen. Daneben der eigene Schalter.
export default function CreedConfessors({ people = [], shown, onToggle }) {
  const { t } = useT()
  const navigate = useNavigate()
  const { showToast } = useToast()
  const [open, setOpen] = useState(false)
  const names = people.slice(0, 2).map(p => firstName(p) || t('Jemandem')).join(', ')
  function toggle() {
    if (!shown) showToast(t('Andere sehen jetzt, wie oft und wann zuletzt du es bekannt hast.'))
    onToggle()
  }
  return (
    <div className="flex items-center flex-wrap gap-2 px-4 pb-3">
      {people.length > 0 && (
        <button onClick={() => setOpen(true)} className="flex items-center gap-2 min-w-0 text-left" style={{ minHeight: 30 }}>
          <span className="flex flex-shrink-0" aria-hidden="true">
            {people.slice(0, 3).map((p, i) => (
              <Avatar key={p.id} person={p} size={24} border="2px solid var(--color-bg-secondary)" style={{ marginLeft: i ? -8 : 0 }} />
            ))}
          </span>
          <span style={{ fontSize: 12, lineHeight: 1.4, color: 'var(--color-text-secondary)' }}>
            {people.length > 2 ? t('Bekannt von {names} und {n} weiteren', { names, n: people.length - 2 }) : t('Bekannt von {names}', { names })}
            {people.length === 1 && people[0].times > 0 && <span style={{ display: 'block', color: 'var(--color-text-tertiary)' }}>{confessedLabel(people[0], t)}</span>}
          </span>
        </button>
      )}
      {onToggle && (
        <button onClick={toggle} aria-pressed={shown} className="flex items-center gap-1.5 ml-auto rounded-full px-2.5"
          style={{ height: 30, fontSize: 11.5, fontWeight: 600, border: `1px solid ${shown ? 'var(--color-accent)' : 'var(--color-border)'}`, color: shown ? 'var(--color-accent-dark)' : 'var(--color-text-tertiary)', backgroundColor: shown ? 'var(--color-accent-light)' : 'transparent', whiteSpace: 'nowrap' }}>
          {shown ? <Eye size={13} /> : <EyeOff size={13} />}
          {shown ? t('Andere sehen, dass du mitbekennst') : t('Zeigen, dass ich mitbekenne')}
        </button>
      )}
      {open && (
        <BodyPortal>
          <Suspense fallback={null}>
            <ProfileListOverlay
              title={t('Bekannt von')}
              items={people.map(p => ({ id: p.id, title: personName(p), subtitle: p.times > 0 ? confessedLabel(p, t) : p.username ? `@${p.username}` : undefined, avatarUrl: p.avatar_url }))}
              onClose={() => setOpen(false)}
              onSelect={item => navigate(`/user/${item.id}`)}
            />
          </Suspense>
        </BodyPortal>
      )}
    </div>
  )
}
