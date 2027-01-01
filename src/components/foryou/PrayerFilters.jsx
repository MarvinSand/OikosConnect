import { Check, Home, Map as MapIcon, Target, User, X } from 'lucide-react'
import Avatar from '../common/Avatar'
import { PRAYER_CIRCLES, PRAYER_TOPICS } from '../../lib/feedKinds'
import { useT, tr } from '../../i18n'

// ════════════════════════════════════════════════════════════════════════
// Filter der Ansicht „Gebete“
// ════════════════════════════════════════════════════════════════════════
// Alles wird aus den geladenen Gebeten abgeleitet: Es steht nur zur Wahl, wozu
// es auch Gebete gibt, und jede Auswahl zeigt, wie viele es sind. Der Kreis steht als
// Zeile über dem Feed (circleItems), alles andere im Filter-Fenster (PrayerFilters),
// was davon gewählt ist, zeigt ActiveFilters über der Liste.
//   circle  Kreis (von wem?), genau einer
//   picks   Genauer je Kreis: { owner: [], map: [], person: [], community: [] }, leer = alle
//   topics  Themen, mehrere möglich
//   goals   nur Gebete mit Gebetsziel
//   status  'open' | 'answered' | 'all'
export const NO_FILTERS = { circle: 'all', picks: {}, topics: [], goals: false, status: 'open' }

const FACETS = { all: ['owner'], siblings: ['owner'], oikos: ['map', 'person'], communities: ['community'] }
const FACET = {
  owner:     { id: p => p.ownerId },
  map:       { id: p => p.mapId,       label: p => p.mapName,       icon: MapIcon },
  person:    { id: p => p.personId,    label: p => p.personName,    icon: User },
  community: { id: p => p.communityId, label: p => p.communityName, icon: Home },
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

export const filtersActive = f => f.circle !== 'all' || f.topics.length > 0 || f.goals || f.status !== 'open' || Object.values(f.picks).some(l => l.length > 0)
// dasselbe ohne den Kreis, der immer sichtbar über dem Feed steht
export const detailsActive = f => filtersActive({ ...f, circle: 'all' })

const toggled = (list, key) => (list.includes(key) ? list.filter(k => k !== key) : [...list, key])

// Zeile „Von wem?“ über dem Feed
export function circleItems(prayers, filters, ctx) {
  const base = apply(prayers, filters, { ...ctx, upTo: 'circle' })
  return PRAYER_CIRCLES
    .map(c => ({ key: c.key, label: c.label, n: base.filter(p => c.match(p, ctx.uid)).length }))
    .filter(c => c.n > 0 || c.key === 'all' || c.key === filters.circle)
}

// Personen, Maps oder Communities, zu denen es in der Auswahl Gebete gibt, die meisten zuerst
function facetOptions(facet, prayers, uid) {
  const { id, label } = FACET[facet]
  const options = new Map()
  for (const p of prayers) {
    const key = id(p)
    if (!key) continue
    const known = options.get(key)
    if (known) known.n += 1
    else options.set(key, { key, n: 1, person: p.author, label: facet === 'owner' ? (key === uid ? tr('Du') : p.author?.full_name || p.author?.username || tr('Geschwister')) : label(p) })
  }
  return [...options.values()].filter(o => o.label).sort((a, b) => b.n - a.n)
}

// Stufen danach beginnen neu: eine Person von Annas Map gibt es bei Paul nicht
function pick(filters, facet, id) {
  const all = FACETS[filters.circle] || []
  const before = all.slice(0, all.indexOf(facet)).map(k => [k, picked(filters, k)])
  return { ...filters, picks: { ...Object.fromEntries(before), [facet]: toggled(picked(filters, facet), id) } }
}

export default function PrayerFilters({ prayers, filters, onChange, uid, goalByKey }) {
  const { t } = useT()
  const ctx = { uid, goalByKey }
  const set = patch => onChange({ ...filters, ...patch })
  const forTopics = apply(prayers, filters, { ...ctx, upTo: 'topics' })
  const topics = PRAYER_TOPICS
    .map(x => ({ ...x, n: forTopics.filter(p => p.category === x.key).length }))
    .filter(x => x.n > 0 || filters.topics.includes(x.key))
  const goalCount = forTopics.filter(p => goalByKey.has(p.key)).length

  return (
    <div className="fy-filters">
      <div className="fy-seg" role="group" aria-label={t('Status')}>
        {[['open', t('Offen')], ['answered', t('Erhört')], ['all', t('Alle')]].map(([key, label]) => (
          <button key={key} aria-pressed={filters.status === key} onClick={() => set({ status: key })}>{label}</button>
        ))}
      </div>

      {topics.length > 0 && (
        <>
          <h4>{t('Thema')}</h4>
          <div className="fy-tiles">
            {topics.map(x => (
              <button key={x.key} className="fy-tile" aria-pressed={filters.topics.includes(x.key)} onClick={() => set({ topics: toggled(filters.topics, x.key) })}>
                <span aria-hidden>{x.emoji}</span><b>{x.label}</b><small>{x.n}</small>
              </button>
            ))}
          </div>
        </>
      )}

      {(FACETS[filters.circle] || []).map(key => (
        <Facet key={key} facet={key} options={facetOptions(key, apply(prayers, filters, { ...ctx, upTo: key }), uid)}
          selected={picked(filters, key)} onToggle={id => onChange(pick(filters, key, id))} />
      ))}

      {(goalCount > 0 || filters.goals) && (
        <button role="switch" aria-checked={filters.goals} className="fy-switch is-single" onClick={() => set({ goals: !filters.goals })}>
          <Target size={18} strokeWidth={2} aria-hidden /><span>{t('Nur mit Gebetsziel')}</span><small>{goalCount}</small><i aria-hidden />
        </button>
      )}
    </div>
  )
}

// Menschen als Bilder, Maps und Communities als Zeilen. Bei nur einer Möglichkeit gibt es nichts zu wählen.
function Facet({ facet, options, selected, onToggle }) {
  const { t } = useT()
  if (options.length < 2 && !selected.length) return null
  const { icon: Icon } = FACET[facet]
  const title = { owner: t('Von wem'), map: t('Maps'), person: t('Für wen'), community: t('Communities') }[facet]
  return (
    <>
      <h4>{title}</h4>
      <div className={facet === 'owner' ? 'fy-people' : 'fy-picks'} role="group" aria-label={title}>
        {options.map(o => {
          const active = selected.includes(o.key)
          return facet === 'owner' ? (
            <button key={o.key} className="fy-person" aria-pressed={active} title={o.label} onClick={() => onToggle(o.key)}>
              <span><Avatar person={o.person || { name: o.label }} size={50} />{active && <i><Check size={12} strokeWidth={3.6} aria-hidden /></i>}</span>
              <b>{o.label.split(' ')[0]}</b><small>{o.n}</small>
            </button>
          ) : (
            <button key={o.key} className="fy-pick" aria-pressed={active} onClick={() => onToggle(o.key)}>
              <Icon size={15} strokeWidth={2.2} aria-hidden /><span>{o.label}</span><small>{o.n}</small>
            </button>
          )
        })}
      </div>
    </>
  )
}

// Was im Fenster gewählt wurde, steht über der Liste und lässt sich dort einzeln wegtippen
export function ActiveFilters({ prayers, filters, onChange, uid, count }) {
  const { t } = useT()
  if (!detailsActive(filters)) return null
  const tags = [
    filters.status !== 'open' && { key: 'status', label: filters.status === 'answered' ? t('Erhört') : t('Offen und erhört'), next: { ...filters, status: 'open' } },
    ...Object.keys(filters.picks).flatMap(facet => facetOptions(facet, prayers, uid).filter(o => picked(filters, facet).includes(o.key))
      .map(o => ({ key: o.key, label: o.label, next: pick(filters, facet, o.key) }))),
    ...PRAYER_TOPICS.filter(x => filters.topics.includes(x.key)).map(x => ({ key: x.key, label: x.label, next: { ...filters, topics: toggled(filters.topics, x.key) } })),
    filters.goals && { key: 'goals', label: t('Mit Gebetsziel'), next: { ...filters, goals: false } },
  ].filter(Boolean)
  return (
    <div className="fy-active">
      <b>{count === 1 ? t('1 Gebet') : t('{n} Gebete', { n: count })}</b>
      {tags.map(x => (
        <button key={x.key} onClick={() => onChange(x.next)} aria-label={t('{label} entfernen', { label: x.label })}>{x.label}<X size={13} strokeWidth={2.6} aria-hidden /></button>
      ))}
    </div>
  )
}
