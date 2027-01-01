import { useEffect, useRef, useState } from 'react'
import { attachPrayerContext } from '../../../hooks/usePrayerFeed'
import { KIND_OIKOS, KIND_PERSONAL, normalizePrayer } from '../../../lib/prayerModel'

// Name, Map und Community zu den Anliegen, egal woher der Gebetsmodus geöffnet wurde.
// Bringt ein Eintrag sein `prayer` schon mit (Feed, Gebetsliste), wird nichts geladen.
export function useModePrayers(items, userId) {
  const [found, setFound] = useState({})
  const asked = useRef(new Set())
  useEffect(() => {
    const need = items.filter(i => i.type !== 'topic' && i.request?.id && !i.prayer && !asked.current.has(i.request.id))
    if (!need.length || !userId) return
    need.forEach(i => asked.current.add(i.request.id))
    attachPrayerContext(need.map(({ type, request: r }) => normalizePrayer(
      // Ein Profil ohne id ist nur der Name der Person aus der Map, nicht der Autor
      { ...r, profiles: type === 'oikos' && !r.profiles?.id ? null : r.profiles },
      { kind: type === 'oikos' ? KIND_OIKOS : KIND_PERSONAL },
    )), userId).then(list => setFound(f => ({ ...f, ...Object.fromEntries(list.map(p => [p.id, p])) })), () => {})
  }, [items, userId])
  return item => item?.prayer || found[item?.request?.id] || null
}
