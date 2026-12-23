// Google Maps wirft beim Entfernen eines AdvancedMarkers, wenn die Karte noch
// nicht fertig gezeichnet ist (langsames Netz, Seite schnell wieder verlassen).
// In einem Effekt-Cleanup reißt das über die ErrorBoundary die ganze App mit.
export function detachMarkers(markers, clusterer) {
  try { clusterer?.clearMarkers() } catch { /* Karte ist ohnehin weg */ }
  markers.forEach(m => { try { m.map = null } catch { /* dito */ } })
}
