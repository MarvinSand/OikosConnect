import { useEffect, useRef, useState } from 'react'
import { Check, Eye, Globe, ListChecks, MapPin, Users, UsersRound } from 'lucide-react'
import { useT } from '../../i18n'
import { supabase } from '../../lib/supabase'
import { haptic } from '../../lib/haptics'
import { useAuth } from '../../hooks/useAuth'
import { usePrayerLists } from '../../hooks/usePrayerLists'
import { useCommunities } from '../../hooks/useCommunities'
import { fetchPrayerModeItems, sortItems } from '../../hooks/usePrayerModeSource'
import ModeSetup from './mode/ModeSetup'
import { PickSheet } from './mode/ModeSheets'
import { SORTS, limitItems, readOptions, saveOptions, startOptions } from './mode/modeOptions'

const ALL_MAPS = 'all'

// Auswahl vor dem Gebetsmodus: wofür, wie lange, in welcher Reihenfolge.
// onStart(items): fertige Liste für GuidedPrayerMode, der dann ohne weitere Fragen beginnt.
// visibleItems: die im Feed gerade sichtbaren Gebete.
export default function PrayerModeSetupSheet({ onClose, onStart, visibleItems = null, visibleLabel = null }) {
  const { t } = useT()
  const { user } = useAuth()
  const { lists } = usePrayerLists()
  const { myCommunities } = useCommunities()
  const [maps, setMaps] = useState([])
  const [options, setOptions] = useState(() => ({ ...readOptions(), topics: [] }))
  const [picked, setPicked] = useState(() => { const o = readOptions(); return { source: o.source, list: o.listId, oikos: o.mapId, community: o.communityId } })
  const [pick, setPick] = useState(null) // Quelle, deren Auswahl offen ist
  const [loaded, setLoaded] = useState({}) // Quelle:ID → Anliegen | 'error'
  const asked = useRef(new Set())

  useEffect(() => {
    if (!user?.id) return
    supabase.from('oikos_maps').select('id, name').eq('user_id', user.id).or('kind.is.null,kind.neq.siblings').order('created_at').then(({ data }) => setMaps(data || []))
  }, [user?.id])

  const count = n => (n === 1 ? t('1 Anliegen') : t('{n} Anliegen', { n }))
  const groups = (myCommunities || []).filter(c => !c.region_key)
  const choices = {
    list: [...(lists || [])].sort((a, b) => (b.itemCount > 0) - (a.itemCount > 0)).map(l => ({ id: l.id, name: l.name, sub: l.itemCount ? count(l.itemCount) : t('Noch leer') })),
    oikos: maps.length > 1 ? [{ id: ALL_MAPS, name: t('Alle Maps') }, ...maps] : maps,
    community: (groups.length ? groups : myCommunities || []).map(c => ({ id: c.id, name: c.name })),
  }
  const chosen = key => choices[key]?.find(c => c.id === picked[key]) || choices[key]?.[0] || null

  const sources = [
    visibleItems?.length > 0 && { key: 'visible', icon: Eye, title: t('Was du gerade siehst'), sub: [visibleLabel, count(visibleItems.length)].filter(Boolean).join(' · ') },
    { key: 'all', icon: Globe, title: t('Alle Geschwister'), sub: t('Öffentliche Anliegen aus der Community') },
    { key: 'siblings', icon: Users, title: t('Deine Geschwister'), sub: t('Anliegen, die sie mit dir teilen') },
    maps.length > 0 && { key: 'oikos', icon: MapPin, title: t('Deine Oikos Map'), sub: chosen('oikos')?.name },
    choices.list.length > 0 && { key: 'list', icon: ListChecks, title: t('Gebetsliste'), sub: [chosen('list')?.name, chosen('list')?.sub].filter(Boolean).join(' · ') },
    choices.community.length > 0 && { key: 'community', icon: UsersRound, title: t('Deine Community'), sub: chosen('community')?.name },
  ].filter(Boolean)
  const source = sources.some(s => s.key === picked.source) ? picked.source : sources[0].key
  const id = chosen(source)?.id || null
  const key = `${source}:${id}`

  // Anliegen der gewählten Quelle laden, Filter und Reihenfolge laufen danach im Speicher
  useEffect(() => {
    if (source === 'visible' || !user?.id || asked.current.has(key)) return
    asked.current.add(key)
    fetchPrayerModeItems({ source, userId: user.id, listId: id, communityId: id, mapId: id === ALL_MAPS ? null : id })
      .then(items => setLoaded(l => ({ ...l, [key]: items })), () => { asked.current.delete(key); setLoaded(l => ({ ...l, [key]: 'error' })) })
  }, [source, key, user?.id, loaded[key] === undefined]) // eslint-disable-line react-hooks/exhaustive-deps

  const all = source === 'visible' ? visibleItems : loaded[key]
  const found = (Array.isArray(all) ? all : []).filter(i => !options.topics.length || options.topics.includes(i.request?.category))

  function choose(s) {
    haptic('light')
    setPicked(p => ({ ...p, source: s }))
    if (s === source && all === 'error') setLoaded(l => ({ ...l, [key]: undefined })) // noch einmal versuchen
    if (choices[s]?.length > 1 && s === source) setPick(s)
  }
  function start() {
    saveOptions({ source, listId: picked.list, mapId: picked.oikos, communityId: picked.community })
    const items = limitItems(sortItems(found, options.sort), options)
    startOptions.set(items, options)
    onStart(items)
  }

  return (
    <ModeSetup
      title={t('Wofür möchtest du beten?')} options={options} sorts={SORTS}
      onChange={o => { setOptions(o); saveOptions({ seconds: o.seconds, minutes: o.minutes, sort: o.sort, auto: o.auto }) }}
      count={limitItems(found, options).length} loading={!all}
      empty={all === 'error' ? t('Keine Verbindung. Tippe die Auswahl noch einmal an.') : options.topics.length ? t('Zu diesen Themen gibt es hier nichts') : t('Hier gibt es gerade keine offenen Anliegen')}
      onStart={start} onClose={onClose}
    >
      <div className="pm-list" role="radiogroup" aria-label={t('Wofür möchtest du beten?')}>
        {sources.map(({ key: k, icon: Icon, title, sub }) => {
          const on = k === source
          return (
            <button key={k} type="button" role="radio" aria-checked={on} className={`pm-row${on ? ' sel' : ''}`} onClick={() => choose(k)}>
              <span className="pm-icon"><Icon size={20} /></span>
              <span className="pm-main"><b>{title}</b>{sub && <small>{sub}</small>}</span>
              {on && choices[k]?.length > 1 && <span className="pm-change">{t('Ändern')}</span>}
              <span className={`pm-radio${on ? ' on' : ''}`}>{on && <Check size={15} strokeWidth={3} />}</span>
            </button>
          )
        })}
      </div>
      {pick && <PickSheet title={pick === 'list' ? t('Welche Liste?') : pick === 'oikos' ? t('Welche Map?') : t('Welche Community?')} options={choices[pick]} value={chosen(pick)?.id} onPick={v => setPicked(p => ({ ...p, [pick]: v }))} onClose={() => setPick(null)} />}
    </ModeSetup>
  )
}
