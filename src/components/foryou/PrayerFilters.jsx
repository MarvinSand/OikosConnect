import { Check, Map as MapIcon, Home, Target, User } from 'lucide-react'
import Avatar from '../common/Avatar'
import { PRAYER_CIRCLES, PRAYER_TOPICS } from '../../lib/feedKinds'
import { useT, tr } from '../../i18n'

// ════════════════════════════════════════════════════════════════════════
// Filter der Ansicht „Gebete“
// ════════════════════════════════════════════════════════════════════════
// Alles wird aus den geladenen Gebeten abgeleitet: Es steht nur zur Wahl, wozu
// es auch Gebete gibt, und jede Auswahl zeigt, wie viele es sind.
//   circle  Kreis (von wem?), genau einer
//   picks   Genauer je Kreis: { owner: [], map: [], person: [], community: [] }, leer = alle
//   topics  Themen, mehrere möglich
//   goals   nur Gebete mit Gebetsziel
//   status  'open' | 'answered' | 'all'
export const NO_FILTERS = { circle: 'all', picks: {}, topics: [], goals: false, status: 'open' }

const FACETS = { siblings: ['owner'], oikos: ['map', 'person'], communities: ['community'] }
const FACET = {
  owner:     { id: p => p.ownerId },
  map:       { id: p => p.mapId,       label: p => p.mapName,       icon: MapIcon, color: '#FF9F0A' },
  person:    { id: p => p.personId,    label: p => p.personName,    icon: User,    color: '#0A9BE8' },
  community: { id: p => p.communityId, label: p => p.communityName, icon: Home,    color: '#AF7BFF' },
}
const picked = (filters, key) => filters.picks[key] || []
const fits = (p, filters, key) => !picked(filters, key).length || picked(filters, key).includes(FACET[key].id(p))
const byStatus = (p, status) => status === 'all' || p.isAnswered === (status === 'answered')

// Filter anwenden. `upTo`: nur die Stufen davor – so zählt jede Zeile, was sie noch bringen würde.
function apply(prayers, filters, { uid, goalByKey, upTo = null }) {
  const circle = PRAYER_CIRCLES.find(c => c.key === filters.circle)
  let list = prayers.filter(p => byStatus(p, filters.status))
  if (upTo === 'circle') return list
  list = list.filter(p => circle.match(p, uid))
  for (const key of FACETS[filters.circle] || []) {
    if (upTo === key) return list
    list = list.filter(p => fits(p, filters, key))
  }
  if (upTo === 'topics') return list
  if (filters.goals) list = list.filter(p => goalByKey.has(p.key))
  return filters.topics.length ? list.filter(p => filters.topics.includes(p.category)) : list
}
export const filterPrayers = apply

export const filtersActive = f => f.circle !== 'all' || f.topics.length > 0 || f.goals || f.status !== 'open'

const toggled = (list, key) => (list.includes(key) ? list.filter(k => k !== key) : [...list, key])

export default function PrayerFilters({ prayers, filters, onChange, uid, goalByKey, count, loading }) {
  const { t } = useT()
  const ctx = { uid, goalByKey }
  const me = prayers.find(p => p.ownerId === uid)?.author
  const set = patch => onChange({ ...filters, ...patch })

  const base = apply(prayers, filters, { ...ctx, upTo: 'circle' })
  const circles = PRAYER_CIRCLES
    .map(c => ({ ...c, n: base.filter(p => c.match(p, uid)).length }))
    .filter(c => c.n > 0 || c.key === 'all' || c.key === filters.circle)

  const forTopics = apply(prayers, filters, { ...ctx, upTo: 'topics' })
  const topics = PRAYER_TOPICS
    .map(x => ({ ...x, n: forTopics.filter(p => p.category === x.key).length }))
    .filter(x => x.n > 0 || filters.topics.includes(x.key))
  const goalCount = forTopics.filter(p => goalByKey.has(p.key)).length

  return (
    <div className="fy-filters">
      <div className="fy-scroll fy-bubbles hide-scrollbar" role="group" aria-label={t('Von wem')}>
        {circles.map(c => {
          const active = filters.circle === c.key
          return (
            <button key={c.key} className="kind fy-bubble" aria-pressed={active} style={{ '--k': c.color }}
              onClick={() => set({ circle: active ? 'all' : c.key, picks: {} })}>
              <span className="fy-bubble-ring">
                {c.key === 'own' && me?.avatar_url ? <Avatar person={me} size={52} /> : <span className="fy-bubble-face"><c.icon size={22} strokeWidth={2.1} aria-hidden /></span>}
                <b className="fy-bubble-n">{c.n > 99 ? '99+' : c.n}</b>
              </span>
              <span className="fy-bubble-label">{c.label}</span>
            </button>
          )
        })}
      </div>

      {(FACETS[filters.circle] || []).map((key, i, all) => (
        <FacetRow key={key} facet={key} prayers={apply(prayers, filters, { ...ctx, upTo: key })} selected={picked(filters, key)} uid={uid}
          // Stufen danach beginnen neu: eine Person von Annas Map gibt es bei Paul nicht
          onToggle={id => set({ picks: { ...Object.fromEntries(all.slice(0, i).map(k => [k, picked(filters, k)])), [key]: toggled(picked(filters, key), id) } })} />
      ))}

      {(topics.length > 0 || goalCount > 0 || filters.goals) && (
        <div className="fy-scroll hide-scrollbar" role="group" aria-label={t('Themen')}>
          {(goalCount > 0 || filters.goals) && (
            <button className="kind fy-chip" aria-pressed={filters.goals} style={{ '--k': '#0A9BE8' }} onClick={() => set({ goals: !filters.goals })}>
              <Target size={15} strokeWidth={2.3} aria-hidden />{t('Mit Ziel')}<small>{goalCount}</small>
            </button>
          )}
          {topics.map(x => (
            <button key={x.key} className="kind fy-chip" aria-pressed={filters.topics.includes(x.key)} style={{ '--k': x.color }} onClick={() => set({ topics: toggled(filters.topics, x.key) })}>
              <span aria-hidden>{x.emoji}</span>{x.label}<small>{x.n}</small>
            </button>
          ))}
        </div>
      )}

      <div className="fy-result">
        <span>
          {!loading && <b>{count === 1 ? t('1 Gebet') : t('{n} Gebete', { n: count })}</b>}
          {filtersActive(filters) && <button onClick={() => onChange(NO_FILTERS)}>{t('Zurücksetzen')}</button>}
        </span>
        <div className="fy-seg" role="group" aria-label={t('Status')}>
          {[['open', t('Offen')], ['answered', t('Erhört')], ['all', t('Alle')]].map(([key, label]) => (
            <button key={key} aria-pressed={filters.status === key} onClick={() => set({ status: key })}>{label}</button>
          ))}
        </div>
      </div>
    </div>
  )
}

// „Genauer“: Personen als Bilder, Maps und Communities als Chips. Bei nur einer Möglichkeit gibt es nichts zu wählen.
function FacetRow({ facet, prayers, selected, uid, onToggle }) {
  const { t } = useT()
  const { id, label, icon: Icon, color } = FACET[facet]
  const options = new Map()
  for (const p of prayers) {
    const key = id(p)
    if (!key) continue
    const known = options.get(key)
    if (known) known.n += 1
    else options.set(key, { key, n: 1, person: p.author, label: facet === 'owner' ? (key === uid ? tr('Du') : p.author?.full_name || p.author?.username || tr('Geschwister')) : label(p) })
  }
  const list = [...options.values()].filter(o => o.label).sort((a, b) => b.n - a.n)
  if (list.length < 2 && !selected.length) return null
  return (
    <div className="fy-scroll hide-scrollbar" role="group" aria-label={{ owner: t('Von wem'), map: t('Maps'), person: t('Für wen'), community: t('Communities') }[facet]}>
      {list.map(o => {
        const active = selected.includes(o.key)
        return (
          <button key={o.key} className={'kind fy-chip' + (facet === 'owner' ? ' is-person' : '')} aria-pressed={active} style={{ '--k': color || '#30B158' }} onClick={() => onToggle(o.key)}>
            {facet === 'owner'
              ? <span className="fy-chip-face"><Avatar person={o.person || { name: o.label }} size={24} />{active && <i><Check size={14} strokeWidth={3.2} aria-hidden /></i>}</span>
              : <Icon size={14} strokeWidth={2.3} aria-hidden />}
            <span className="fy-chip-text">{o.label}</span><small>{o.n}</small>
          </button>
        )
      })}
    </div>
  )
}
