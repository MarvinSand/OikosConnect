import { useCallback, useState } from 'react'
import { useAuth } from './useAuth'

// „Dein Feed“: was in der gemischten Ansicht erscheint. Liegt je Nutzer auf dem Gerät.
// Gemerkt wird nur, was AUS ist – kommt eine neue Art dazu, ist sie von selbst an.
const DEFAULTS = {
  off: [],         // ausgeblendete Arten (lib/feedKinds → FEED_KINDS)
  prayersOff: [],  // ausgeblendete Gebets-Kreise (PRAYER_GROUPS)
  answered: true,  // erhörte Gebete zeigen
  authors: 'all',  // Beiträge von: 'all' | 'siblings'
  quickOff: [],    // ausgeblendete Schnellzugriffe (components/foryou/QuickTiles)
}
const storageKey = uid => `oikos_feed_view:${uid}`

function read(uid) {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(storageKey(uid)) || '{}') } } catch { return DEFAULTS }
}

export function useFeedView() {
  const { user } = useAuth()
  const [view, setView] = useState(() => read(user?.id))

  const update = useCallback(patch => setView(prev => {
    const next = { ...prev, ...patch }
    try { localStorage.setItem(storageKey(user?.id), JSON.stringify(next)) } catch { /* privater Modus: gilt bis zum Schließen */ }
    return next
  }), [user?.id])

  const toggle = useCallback((list, key) => {
    update({ [list]: view[list].includes(key) ? view[list].filter(k => k !== key) : [...view[list], key] })
  }, [update, view])

  const customized = view.off.length > 0 || view.prayersOff.length > 0 || !view.answered || view.authors !== 'all'
  return { view, update, toggle, reset: () => update(DEFAULTS), customized, changed: customized || view.quickOff.length > 0 }
}
