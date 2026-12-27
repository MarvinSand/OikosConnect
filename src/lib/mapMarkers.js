// Google Maps wirft beim Entfernen eines AdvancedMarkers, wenn die Karte noch
// nicht fertig gezeichnet ist (langsames Netz, Seite schnell wieder verlassen).
// In einem Effekt-Cleanup reißt das über die ErrorBoundary die ganze App mit.
export function detachMarkers(markers, clusterer) {
  try { clusterer?.clearMarkers() } catch { /* Karte ist ohnehin weg */ }
  markers.forEach(m => { try { m.map = null } catch { /* dito */ } })
}

// Auch das Anlegen kann werfen: Lehnt Google den Schlüssel oder das Kontingent
// ab, sind die Marker-Klassen halb abgebaut. Dann lieber keine Pins als eine
// Fehlerseite – die Liste unter der Karte bleibt nutzbar.
export function createMarker(options) {
  try {
    return new window.google.maps.marker.AdvancedMarkerElement(options)
  } catch {
    return null
  }
}
