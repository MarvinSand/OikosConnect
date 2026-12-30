import { useEffect } from 'react'
import { useAuth } from '../hooks/useAuth'
import { openEngage, useEngage } from './engage'

// App-Tour (components/tour/AppTour): startet einmal je Gerät von selbst, aber nur
// bei neuen Konten. Jederzeit wieder über „Tour durch die App“ (Startseite, Einstellungen).
const NEW_DAYS = 14
const key = user => `oikos_tour:${user.id}`
export const isNewAccount = user => !!user?.created_at && Date.now() - new Date(user.created_at) <= NEW_DAYS * 86400e3

function isDue(user) {
  if (!isNewAccount(user)) return false
  try { return !localStorage.getItem(key(user)) } catch { return false } // ohne Speicher käme sie jedes Mal
}

// true, solange die Tour läuft oder gleich startet (andere Einstiegs-Fenster warten dann)
export function useAutoTour() {
  const { user } = useAuth()
  const open = useEngage()
  const due = isDue(user)
  useEffect(() => {
    if (!due || open) return
    try { localStorage.setItem(key(user), '1') } catch { return }
    openEngage('tour', { first: true })
  }, [due, !!open]) // eslint-disable-line react-hooks/exhaustive-deps
  return due || open?.kind === 'tour'
}
