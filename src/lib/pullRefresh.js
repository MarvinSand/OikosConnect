import { useEffect, useRef, useState } from 'react'

// Ziehen zum Aktualisieren („Pull to refresh“): Alles, was gerade auf dem Bildschirm Daten
// zeigt, meldet hier seine Ladefunktion an. components/layout/PullToRefresh.jsx ruft sie auf.
// Die Seite bleibt dabei stehen: Filter, Reiter und angefangene Texte gehen nicht verloren.
const jobs = new Set()
let starting = false

// true, während die Ladefunktionen angestoßen werden (bis zu ihrem ersten await).
// Dann keine Platzhalter zeigen, sondern die Liste stehen lassen, bis die neue da ist:
//   if (!isRefreshing()) setLoading(true)
export const isRefreshing = () => starting

// Im Hook oder in der Komponente, der die Daten gehören: useRefresh(load)
export function useRefresh(load) {
  const ref = useRef(load)
  ref.current = load
  useEffect(() => {
    const job = () => ref.current?.()
    jobs.add(job)
    return () => { jobs.delete(job) }
  }, [])
}

// Für Ladevorgänge, die direkt in einem Effekt stehen: die Zahl als Abhängigkeit mitgeben
export function useRefreshTick() {
  const [tick, setTick] = useState(0)
  useRefresh(() => setTick(n => n + 1))
  return tick
}

// Antwort unbrauchbar (Netz, Server): den gezeigten Stand behalten statt „nicht gefunden“.
// PGRST116 heißt dagegen: Die Zeile gibt es (für mich) nicht mehr.
export const loadFailed = error => !!error && error.code !== 'PGRST116'

const MAX_WAIT = 10000 // schlechtes Netz: das Symbol dreht nicht ewig

export function refreshAll() {
  starting = true
  const running = []
  try {
    for (const job of [...jobs]) {
      try { running.push(Promise.resolve(job())) } catch (e) { console.error('[pullRefresh]', e) }
    }
  } finally { starting = false }
  return Promise.race([Promise.allSettled(running), new Promise(r => setTimeout(r, MAX_WAIT))])
}
