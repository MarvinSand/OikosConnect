// Gemeinsame Karten-Bausteine der Weltkarte (Pins, Cluster, eigener Pin).
// Genutzt von WorldMapView und der Mitgliederkarte in Communities.
import { useState, useEffect, useRef } from 'react'
import { MarkerClusterer, SuperClusterAlgorithm } from '@googlemaps/markerclusterer'
import { haversine } from '../../hooks/useWorldMap'
import { useT } from '../../i18n'

const C = {
  accent: 'var(--color-accent)',
  accentDark: 'var(--color-accent-dark)',
  bg: 'var(--color-bg)',
}

// ─── Utilities ───────────────────────────────────────────
function getInitials(name) {
  if (!name) return '?'
  return name.trim().split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase()
}

// Haptisches Zoom-Verhalten: rauszoomen (kleiner Zoom-Wert) → Pins größer,
// reinzoomen (großer Zoom-Wert) → Pins kleiner.
function pinScale(zoom) {
  const z = Math.max(3, Math.min(16, zoom ?? 10))
  const t = (z - 3) / (16 - 3)        // 0 (weit raus) … 1 (nah dran)
  return +(1.55 - t * (1.55 - 0.8)).toFixed(3)  // 1.55 … 0.8
}

// Wendet einheitlichen Zoom-Maßstab auf alle Pin-Scale-Layer an.
function applyPinScales(markers, zoom) {
  const k = pinScale(zoom)
  for (const m of markers) {
    const layer = m.content?.querySelector?.('[data-pin-scale]')
    if (layer) layer.style.transform = `scale(${k})`
  }
}

// ─── Pin DOM builders ────────────────────────────────────
function buildUserPinElement(user, { isOwn = false, zoom } = {}) {
  const size = isOwn ? 58 : 48
  const borderColor = isOwn ? C.accentDark : C.accent
  const bg = user.avatar_url ? 'transparent' : borderColor
  const initials = getInitials(user.full_name)

  // Äußerer Wrapper = fixe Basisgröße, hält den Anker stabil
  const wrap = document.createElement('div')
  wrap.style.cssText = `position:relative;width:${size}px;height:${size}px;transform:translateY(50%);`

  // Innerer Layer wird je nach Zoom skaliert (haptisches Wachsen/Schrumpfen)
  const scaleLayer = document.createElement('div')
  scaleLayer.dataset.pinScale = '1'
  scaleLayer.style.cssText = `position:relative;width:100%;height:100%;transform-origin:50% 50%;transform:scale(${pinScale(zoom)});transition:transform 0.18s ease;`

  const circle = document.createElement('div')
  circle.style.cssText = `width:100%;height:100%;border-radius:50%;background:${bg};border:${isOwn ? 3 : 2.5}px solid ${borderColor};display:flex;align-items:center;justify-content:center;overflow:hidden;box-shadow:0 3px 10px rgba(0,0,0,0.22);cursor:pointer;`

  if (user.avatar_url) {
    const img = document.createElement('img')
    img.src = user.avatar_url
    img.style.cssText = 'width:100%;height:100%;object-fit:cover;'
    img.referrerPolicy = 'no-referrer'
    circle.appendChild(img)
  } else {
    const span = document.createElement('span')
    span.style.cssText = `font-size:${Math.floor(size / 3)}px;font-weight:700;color:#fff;user-select:none;`
    span.textContent = initials
    circle.appendChild(span)
  }
  scaleLayer.appendChild(circle)

  if (isOwn) {
    const pulse = document.createElement('div')
    pulse.style.cssText = 'position:absolute;inset:-5px;border-radius:50%;border:2px solid rgba(90,200,250,0.6);animation:oikosPinPulse 2s ease-in-out infinite;pointer-events:none;'
    scaleLayer.appendChild(pulse)
  }
  wrap.appendChild(scaleLayer)
  return wrap
}

// participants = array of { profile: { avatar_url, full_name } }
function buildActivityPinElement(emoji, participants, { zoom, avatarUrl } = {}) {
  const size = 58
  const radius = '34%'  // abgerundetes Quadrat (squircle)

  const wrap = document.createElement('div')
  // Etwas höher als size, damit kleine Teilnehmer-Avatare unten noch Platz haben
  wrap.style.cssText = `position:relative;width:${size}px;height:${size + 18}px;transform:translateY(calc(50% - 9px));cursor:pointer;`

  // Skalierungs-Layer fürs haptische Zoom-Verhalten
  const scaleLayer = document.createElement('div')
  scaleLayer.dataset.pinScale = '1'
  scaleLayer.style.cssText = `position:relative;width:${size}px;height:${size}px;transform-origin:50% 50%;transform:scale(${pinScale(zoom)});transition:transform 0.18s ease;`

  // Drei gestaffelte Radar-Ping-Ringe → starkes, auffälliges Pulsieren
  ;[0, 0.6, 1.2].forEach(delay => {
    const ring = document.createElement('div')
    ring.style.cssText = `position:absolute;inset:0;border-radius:${radius};background:rgba(90,200,250,0.35);border:2px solid rgba(90,200,250,0.55);animation:eventPinPulse 1.8s ease-out ${delay}s infinite;pointer-events:none;`
    scaleLayer.appendChild(ring)
  })

  // Event-Quadrat selbst – schlägt wie ein Herzschlag
  const square = document.createElement('div')
  square.style.cssText = `position:absolute;inset:4px;border-radius:${radius};background:${C.accent};border:2.5px solid #fff;display:flex;align-items:center;justify-content:center;box-shadow:0 4px 18px rgba(90,200,250,0.7);font-size:24px;transform-origin:50% 50%;animation:eventPinBeat 1.2s ease-in-out infinite;`
  if (avatarUrl) {
    square.style.overflow = 'hidden'
    const pic = document.createElement('img')
    pic.src = avatarUrl
    pic.referrerPolicy = 'no-referrer'
    pic.style.cssText = 'width:100%;height:100%;object-fit:cover;'
    square.appendChild(pic)
  } else {
    square.textContent = emoji || '📍'
  }
  scaleLayer.appendChild(square)
  wrap.appendChild(scaleLayer)

  // Kleine Teilnehmer-Avatare als Add-On unter dem Event-Pin (max 3)
  const shown = (participants || []).slice(0, 3)
  if (shown.length > 0) {
    const avatarRow = document.createElement('div')
    const avatarSize = 16
    const overlap = 5
    const rowW = shown.length * avatarSize - (shown.length - 1) * overlap
    avatarRow.style.cssText = `position:absolute;bottom:0;left:${(size - rowW) / 2}px;display:flex;flex-direction:row;pointer-events:none;`
    shown.forEach((p, i) => {
      const profile = p.profile || p
      const av = document.createElement('div')
      av.style.cssText = `width:${avatarSize}px;height:${avatarSize}px;border-radius:50%;border:1.5px solid #fff;overflow:hidden;background:${C.accent};display:flex;align-items:center;justify-content:center;margin-left:${i > 0 ? -overlap : 0}px;box-shadow:0 1px 3px rgba(0,0,0,0.22);`
      if (profile?.avatar_url) {
        const img = document.createElement('img')
        img.src = profile.avatar_url
        img.style.cssText = 'width:100%;height:100%;object-fit:cover;'
        img.referrerPolicy = 'no-referrer'
        av.appendChild(img)
      } else {
        const initEl = document.createElement('span')
        initEl.style.cssText = 'font-size:7px;font-weight:700;color:#fff;'
        initEl.textContent = getInitials(profile?.full_name)
        av.appendChild(initEl)
      }
      avatarRow.appendChild(av)
    })
    wrap.appendChild(avatarRow)
  }

  return wrap
}

// Gemeinde-Pin: schlichtes Haus-Icon, damit es sich klar von Personen (rund)
// und Events (pulsierendes Quadrat) unterscheidet.
function buildGemeindePinElement(gemeinde, { zoom } = {}) {
  const size = 50
  const bg = gemeinde.avatar_url ? 'transparent' : C.accentDark

  const wrap = document.createElement('div')
  wrap.style.cssText = `position:relative;width:${size}px;height:${size}px;transform:translateY(50%);cursor:pointer;`

  const scaleLayer = document.createElement('div')
  scaleLayer.dataset.pinScale = '1'
  scaleLayer.style.cssText = `position:relative;width:100%;height:100%;transform-origin:50% 50%;transform:scale(${pinScale(zoom)});transition:transform 0.18s ease;`

  const square = document.createElement('div')
  square.style.cssText = `width:100%;height:100%;border-radius:30%;background:${bg};border:2.5px solid #fff;display:flex;align-items:center;justify-content:center;overflow:hidden;box-shadow:0 3px 10px rgba(0,0,0,0.22);`
  if (gemeinde.avatar_url) {
    const img = document.createElement('img')
    img.src = gemeinde.avatar_url
    img.style.cssText = 'width:100%;height:100%;object-fit:cover;'
    img.referrerPolicy = 'no-referrer'
    square.appendChild(img)
  } else {
    const span = document.createElement('span')
    span.style.cssText = 'font-size:22px;'
    span.textContent = '🏠'
    square.appendChild(span)
  }
  scaleLayer.appendChild(square)
  wrap.appendChild(scaleLayer)
  return wrap
}

// Pin für Personen aus einer Oikos Map ohne eigenen Weltkarten-Profil-Pin
// (accountlos, oder verknüpft aber anderweitig nicht sichtbar). Gestrichelter
// Rand grenzt sie optisch klar von echten Account-Pins ab.
function buildOikosPersonPinElement(person, { zoom } = {}) {
  const size = 44
  const borderColor = C.accentDark
  const initials = getInitials(person.name)

  const wrap = document.createElement('div')
  wrap.style.cssText = `position:relative;width:${size}px;height:${size}px;transform:translateY(50%);`

  const scaleLayer = document.createElement('div')
  scaleLayer.dataset.pinScale = '1'
  scaleLayer.style.cssText = `position:relative;width:100%;height:100%;transform-origin:50% 50%;transform:scale(${pinScale(zoom)});transition:transform 0.18s ease;`

  const circle = document.createElement('div')
  circle.style.cssText = `width:100%;height:100%;border-radius:50%;background:${C.bg};border:2.5px dashed ${borderColor};display:flex;align-items:center;justify-content:center;overflow:hidden;box-shadow:0 3px 10px rgba(0,0,0,0.18);cursor:pointer;`

  const span = document.createElement('span')
  span.style.cssText = `font-size:${Math.floor(size / 3)}px;font-weight:700;color:${borderColor};user-select:none;`
  span.textContent = initials
  circle.appendChild(span)
  scaleLayer.appendChild(circle)
  wrap.appendChild(scaleLayer)
  return wrap
}

// Cluster-Icon: zeigt Personenhaufen, Event-Symbol, Gemeinde-Haus oder eine Mischung
function buildClusterElement(count, kinds) {
  const wrap = document.createElement('div')
  wrap.style.cssText = `position:relative;width:52px;height:52px;transform:translateY(50%);`

  const isMixed = kinds.size > 1
  const bg = isMixed
    ? `linear-gradient(135deg, ${C.accent} 50%, ${C.accentDark} 50%)`
    : kinds.has('activity') ? C.accent : C.accentDark

  const circle = document.createElement('div')
  circle.style.cssText = `width:52px;height:52px;border-radius:50%;background:${bg};border:2.5px solid #fff;display:flex;flex-direction:column;align-items:center;justify-content:center;box-shadow:0 2px 10px rgba(0,0,0,0.22);gap:1px;`

  // Anzahl
  const num = document.createElement('span')
  num.style.cssText = 'font-size:14px;font-weight:800;color:#fff;line-height:1;'
  num.textContent = String(count)
  circle.appendChild(num)

  // Icon-Zeile: je enthaltener Art ein Symbol
  const iconMap = { user: '👤', activity: '📅', gemeinde: '🏠', 'oikos-person': '🔗' }
  const icons = document.createElement('span')
  icons.style.cssText = 'font-size:9px;color:rgba(255,255,255,0.9);line-height:1;'
  icons.textContent = [...kinds].map(k => iconMap[k]).join(' ')
  circle.appendChild(icons)

  wrap.appendChild(circle)
  return wrap
}

// ─── Combined pin clusterer (Personen + Events in einem Cluster) ─────────────
// Events bekommen höheren zIndex → übertrumpfen Personen-Pins bei Überlappung.
// Das Cluster-Icon zeigt an, ob nur Personen, nur Events oder beides drin sind.
export function useCombinedClusterer({ map, users, activities, gemeinden, oikosPeople, onUserClick, onActivityClick, onGemeindeClick, onOikosPersonClick, onClusterList, showUsers, showEvents, showGemeinden, showOikosPeople, zoom }) {
  const clustererRef = useRef(null)
  const onClusterListRef = useRef(onClusterList)
  onClusterListRef.current = onClusterList
  const allMarkersRef = useRef([])
  const zoomRef = useRef(zoom)
  zoomRef.current = zoom

  // Pins bei Zoom-Änderung live skalieren (ohne Marker neu zu bauen)
  useEffect(() => {
    applyPinScales(allMarkersRef.current, zoom)
  }, [zoom])

  // Der Clusterer ruft beim Rendern map.getBounds() auf und wirft
  // („assertion failed"), solange die Karte noch keine Bounds hat (vor dem
  // ersten Layout bzw. wenn die Karte nicht initialisieren konnte). Der Fehler
  // riss über die ErrorBoundary die ganze Seite mit – deshalb erst clustern,
  // wenn Bounds vorliegen.
  const [boundsReady, setBoundsReady] = useState(false)
  useEffect(() => {
    if (!map) { setBoundsReady(false); return }
    if (map.getBounds?.()) { setBoundsReady(true); return }
    setBoundsReady(false)
    const listener = map.addListener('bounds_changed', () => {
      if (map.getBounds?.()) { setBoundsReady(true); listener.remove() }
    })
    return () => listener.remove()
  }, [map])

  useEffect(() => {
    if (!map || !boundsReady || !window.google?.maps?.marker?.AdvancedMarkerElement) {
      if (clustererRef.current) { clustererRef.current.clearMarkers(); clustererRef.current = null }
      allMarkersRef.current.forEach(m => { m.map = null })
      allMarkersRef.current = []
      return
    }

    const userMarkers = showUsers ? users.map(u => {
      const content = buildUserPinElement(u, { isOwn: false, zoom: zoomRef.current })
      content.dataset.pinType = 'user'
      const marker = new window.google.maps.marker.AdvancedMarkerElement({
        position: { lat: u.latitude, lng: u.longitude },
        content,
        zIndex: 10,
        gmpClickable: true,
      })
      marker.__pin = { type: 'user', data: u }
      marker.addListener('gmp-click', () => onUserClick(u))
      return marker
    }) : []

    const actMarkers = showEvents ? activities.map(a => {
      const content = buildActivityPinElement(a.activity_emoji, a.participants || [], { zoom: zoomRef.current, avatarUrl: a.avatar_url })
      content.dataset.pinType = 'activity'
      const marker = new window.google.maps.marker.AdvancedMarkerElement({
        position: { lat: a.latitude, lng: a.longitude },
        content,
        zIndex: 50,   // Events immer über Personen
        gmpClickable: true,
      })
      marker.__pin = { type: 'activity', data: a }
      marker.addListener('gmp-click', () => onActivityClick(a))
      return marker
    }) : []

    const gemeindeMarkers = showGemeinden ? gemeinden.map(g => {
      const content = buildGemeindePinElement(g, { zoom: zoomRef.current })
      content.dataset.pinType = 'gemeinde'
      const marker = new window.google.maps.marker.AdvancedMarkerElement({
        position: { lat: g.latitude, lng: g.longitude },
        content,
        zIndex: 30,
        gmpClickable: true,
      })
      marker.__pin = { type: 'gemeinde', data: g }
      marker.addListener('gmp-click', () => onGemeindeClick(g))
      return marker
    }) : []

    const oikosMarkers = showOikosPeople ? (oikosPeople || []).map(p => {
      const content = buildOikosPersonPinElement(p, { zoom: zoomRef.current })
      content.dataset.pinType = 'oikos-person'
      const marker = new window.google.maps.marker.AdvancedMarkerElement({
        position: { lat: p.latitude, lng: p.longitude },
        content,
        zIndex: 20,
        gmpClickable: true,
      })
      marker.__pin = { type: 'oikos-person', data: p }
      marker.addListener('gmp-click', () => onOikosPersonClick(p))
      return marker
    }) : []

    const allMarkers = [...userMarkers, ...actMarkers, ...gemeindeMarkers, ...oikosMarkers]
    allMarkersRef.current = allMarkers

    const clusterer = new MarkerClusterer({
      map,
      markers: allMarkers,
      // Cluster bleiben bis in die höchste Zoomstufe bestehen, damit Pins am
      // selben Ort (z. B. gleiches Haus) nicht übereinander „verschwinden".
      algorithm: new SuperClusterAlgorithm({ maxZoom: 21, radius: 60 }),
      // Zu nah beieinander (oder schon stark hineingezoomt): statt weiter zu
      // zoomen die Liste der enthaltenen Pins öffnen.
      onClusterClick: (_event, cluster, clusterMap) => {
        const b = cluster.bounds
        const spanKm = b
          ? haversine(b.getSouthWest().lat(), b.getSouthWest().lng(), b.getNorthEast().lat(), b.getNorthEast().lng())
          : 0
        if (spanKm < 0.04 || (clusterMap.getZoom() ?? 0) >= 17) {
          const items = (cluster.markers || []).map(m => m.__pin).filter(Boolean)
          if (items.length) { onClusterListRef.current?.(items); return }
        }
        if (b) clusterMap.fitBounds(b, 80)
      },
      renderer: {
        render: ({ count, position, markers }) => {
          const kinds = new Set(markers.map(m => m.content?.dataset?.pinType).filter(Boolean))
          const content = buildClusterElement(count, kinds)
          return new window.google.maps.marker.AdvancedMarkerElement({
            position, content, zIndex: 200 + count,
          })
        },
      },
    })
    clustererRef.current = clusterer

    return () => {
      clusterer.clearMarkers()
      allMarkers.forEach(m => { m.map = null })
      clustererRef.current = null
      allMarkersRef.current = []
    }
  }, [map, boundsReady, users, activities, gemeinden, oikosPeople, showUsers, showEvents, showGemeinden, showOikosPeople, onUserClick, onActivityClick, onGemeindeClick, onOikosPersonClick])
}

// Zoom-Level der Karte für Marker-Clustering & Pin-Größe; die frühere
// Zieh-Leiste zum Zoomen ist entfernt (Pinch-Geste auf der Karte reicht),
// dieser Hook bildet nur noch das aktuelle Zoom-Level nach.
export function useSnapchatZoom({ map }) {
  const [currentZoom, setCurrentZoom] = useState(10)

  useEffect(() => {
    if (!map) return
    const listener = map.addListener('zoom_changed', () => setCurrentZoom(map.getZoom()))
    setCurrentZoom(map.getZoom())
    return () => window.google.maps.event.removeListener(listener)
  }, [map])

  return { currentZoom }
}

// ─── Own Pin Content (React-rendered into AdvancedMarker) ─
export function OwnPinContent({ user }) {
  const { t } = useT()
  // Gleiche Größe wie Geschwister-Pins; bewusst KEINE Zoom-Skalierung,
  // damit der eigene Pin beim Rauszoomen nicht größer wird.
  const size = 48
  const borderColor = C.accentDark
  const bg = user?.avatar_url ? 'transparent' : borderColor
  return (
    <div style={{ position: 'relative', width: size, height: size, transform: 'translateY(50%)' }}>
      <div style={{
        position: 'relative', width: '100%', height: '100%',
      }}>
        <div style={{
          width: '100%', height: '100%', borderRadius: '50%', background: bg,
          border: `3px solid ${borderColor}`, display: 'flex', alignItems: 'center', justifyContent: 'center',
          overflow: 'hidden', boxShadow: '0 3px 10px rgba(0,0,0,0.25)', cursor: 'pointer',
        }}>
          {user?.avatar_url ? (
            <img src={user.avatar_url} referrerPolicy="no-referrer" style={{ width: '100%', height: '100%', objectFit: 'cover' }} alt="" />
          ) : (
            <span style={{ fontSize: Math.floor(size / 3), fontWeight: 700, color: '#fff', userSelect: 'none' }}>
              {getInitials(user?.full_name)}
            </span>
          )}
        </div>
        {/* Markierung: eigener Pin */}
        <div style={{
          position: 'absolute', bottom: -7, left: '50%', transform: 'translateX(-50%)',
          background: C.accentDark, color: '#fff', fontSize: 9, fontWeight: 800, lineHeight: 1,
          padding: '2px 6px', borderRadius: 999, border: '1.5px solid #fff',
          boxShadow: '0 1px 3px rgba(0,0,0,0.25)', whiteSpace: 'nowrap', pointerEvents: 'none',
        }}>
          {t('Du')}
        </div>
      </div>
    </div>
  )
}
