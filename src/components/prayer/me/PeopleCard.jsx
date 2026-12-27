import { HandHeart } from 'lucide-react'
import Avatar, { AvatarStack, firstName, personName } from '../../common/Avatar'
import { daysBetween, toDay } from '../../../lib/prayerDays'
import { useT, tr } from '../../../i18n'

const FULL_DAYS = 14 // nach so vielen Tagen ohne Gebet ist der Ring leer

const dayOf = iso => (iso ? toDay(new Date(iso)) : null)
export function sinceLabel(iso, today) {
  if (!iso) return tr('noch nie')
  const n = Math.max(0, daysBetween(dayOf(iso), today))
  return n === 0 ? tr('heute') : n === 1 ? tr('gestern') : tr('vor {n} T.', { n })
}

// Ring um das Profilbild: voll = heute gebetet, wird mit jedem Tag kürzer.
export function RecencyRing({ person, today, size = 62 }) {
  const days = person.last_prayed_at ? daysBetween(dayOf(person.last_prayed_at), today) : FULL_DAYS
  const part = Math.max(0, Math.min(1, 1 - days / FULL_DAYS))
  const r = size / 2 - 2
  const len = 2 * Math.PI * r
  return (
    <span className="me-ring" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--color-border)" strokeWidth="3" />
        {part > 0 && (
          <circle
            cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--streak)" strokeWidth="3" strokeLinecap="round"
            strokeDasharray={`${len * part} ${len}`} transform={`rotate(-90 ${size / 2} ${size / 2})`}
          />
        )}
      </svg>
      <Avatar person={person} size={size - 12} />
      {person.open > 0 && <span className="me-ring-badge">{person.open}</span>}
    </span>
  )
}

// „Für wen du betest“: Menschen aus der Oikos-Map und Geschwister, deren Anliegen man mitträgt
export function PeopleCard({ people, today, onOpen, onAdd }) {
  const { t } = useT()
  // Wer am längsten wartet (und noch offene Anliegen hat), wird vorgeschlagen
  const waiting = [...people]
    .filter(p => p.open > 0 && (!p.last_prayed_at || daysBetween(dayOf(p.last_prayed_at), today) >= 3))
    .sort((a, b) => (a.last_prayed_at || '').localeCompare(b.last_prayed_at || ''))[0]

  return (
    <section className="me-card">
      <div className="me-head">
        <h3 className="me-title">{t('Für wen du betest')}</h3>
        {people.length > 0 && <span className="me-sub">{people.length}</span>}
      </div>
      {people.length === 0 ? (
        <>
          <p className="me-sub">{t('Trage Menschen in deine Oikos-Map ein oder bete für ein Anliegen deiner Geschwister. Dann siehst du hier, für wen du betest.')}</p>
          <button className="me-btn" style={{ width: '100%', marginTop: 14 }} onClick={onAdd}>{t('Zur Oikos-Map')}</button>
        </>
      ) : (
        <div className="me-people" data-no-pager-swipe data-no-swipe-back>
          {people.map(p => (
            <button key={`${p.type}:${p.id}`} className="me-person" onClick={() => onOpen(p)} aria-label={`${personName(p)}, ${sinceLabel(p.last_prayed_at, today)}`}>
              <RecencyRing person={p} today={today} />
              <span className="me-person-name">{firstName(p)}</span>
              <span className="me-person-when">{sinceLabel(p.last_prayed_at, today)}</span>
            </button>
          ))}
        </div>
      )}
      {waiting && (
        <button className="me-nudge" onClick={() => onOpen(waiting)}>
          <HandHeart size={19} color="var(--streak-text)" style={{ flexShrink: 0 }} />
          <span style={{ flex: 1, minWidth: 0 }}>
            {waiting.last_prayed_at
              ? t('Für {name} hast du seit {n} Tagen nicht gebetet.', { name: firstName(waiting), n: daysBetween(dayOf(waiting.last_prayed_at), today) })
              : t('Für {name} hast du noch nicht gebetet.', { name: firstName(waiting) })}
          </span>
          <span className="me-link" style={{ padding: 0 }}>{t('Beten')}</span>
        </button>
      )}
    </section>
  )
}

function Names({ people, total }) {
  const { t } = useT()
  const [a, b] = people
  if (!a) return null
  if (total <= 1 || !b) return <strong style={{ color: 'var(--color-text)' }}>{firstName(a)}</strong>
  const rest = total - 2
  return (
    <strong style={{ color: 'var(--color-text)' }}>
      {rest > 0 ? t('{a}, {b} und {n} weitere', { a: firstName(a), b: firstName(b), n: rest }) : t('{a} und {b}', { a: firstName(a), b: firstName(b) })}
    </strong>
  )
}

// „Mit wem du betest“: wer für dieselben Anliegen betet – und wer für dich betet
export function TogetherCard({ withPeople, forMe, onOpenPerson, onAsk }) {
  const { t } = useT()
  const mine = forMe?.people || []
  return (
    <section className="me-card">
      <div className="me-head"><h3 className="me-title">{t('Mit wem du betest')}</h3></div>
      {withPeople.length > 0 ? (
        <div className="me-people" data-no-pager-swipe data-no-swipe-back>
          {withPeople.map(p => (
            <button key={p.id} className="me-person" onClick={() => onOpenPerson(p)}>
              <Avatar person={p} size={52} />
              <span className="me-person-name">{firstName(p)}</span>
              <span className="me-person-when">{p.shared === 1 ? t('1 gemeinsam') : t('{n} gemeinsam', { n: p.shared })}</span>
            </button>
          ))}
        </div>
      ) : (
        <p className="me-sub">{t('Sobald andere für dieselben Anliegen beten wie du, siehst du sie hier.')}</p>
      )}
      <button className="me-nudge" onClick={onAsk}>
        {mine.length > 0
          ? <AvatarStack people={mine} max={3} size={30} ringColor="var(--color-fill)" />
          : <HandHeart size={19} color="var(--streak-text)" style={{ flexShrink: 0 }} />}
        <span style={{ flex: 1, minWidth: 0 }}>
          {mine.length > 0
            ? <><Names people={mine} total={forMe.people_count ?? mine.length} /> {(forMe.people_count ?? mine.length) === 1 ? t('hat diese Woche für dich gebetet.') : t('haben diese Woche für dich gebetet.')}</>
            : t('Teile ein Anliegen, damit andere für dich beten können.')}
        </span>
      </button>
    </section>
  )
}
