import { useCallback } from 'react'
import { useNavigate } from 'react-router-dom'

// Zurück-Pfeil: eine Seite zurück. Wurde die Seite direkt geöffnet (geteilter
// Link, QR-Code, Push), gibt es keine App-interne Historie und navigate(-1)
// täte nichts bzw. verließe die App → dann zur Ausweichseite.
export function useGoBack(fallback = '/') {
  const navigate = useNavigate()
  return useCallback(() => {
    if ((window.history.state?.idx ?? 0) > 0) navigate(-1)
    else navigate(fallback, { replace: true })
  }, [navigate, fallback])
}
