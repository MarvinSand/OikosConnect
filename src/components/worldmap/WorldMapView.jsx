import { useState, useEffect, useRef, useMemo, useCallback, lazy, Suspense } from 'react'
import { useSearchParams } from 'react-router-dom'
import { GoogleMap, useJsApiLoader, Polyline } from '@react-google-maps/api'
import { MarkerClusterer, SuperClusterAlgorithm } from '@googlemaps/markerclusterer'
import { Plus, Navigation, Settings, X } from 'lucide-react'
import { useAuth } from '../../hooks/useAuth'
import { useWorldMap, haversine } from '../../hooks/useWorldMap'
import { useOikosWorldMapSource } from '../../hooks/useOikosWorldMapSource'
import { useToast } from '../../context/ToastContext'
import { useT } from '../../i18n'
import { GOOGLE_MAPS_LOADER_OPTIONS, DEFAULT_MAP_ID } from '../../lib/googleMaps'
import AdvancedMarker from './AdvancedMarker'
import UserPinSheet from './UserPinSheet'
import ActivitySheet from './ActivitySheet'
import CreateActivitySheet from './CreateActivitySheet'
import GemeindePinSheet from './GemeindePinSheet'
const CreateCommunitySheet = lazy(() => import('../community/CommunitySheets').then(m => ({ default: m.CreateCommunitySheet })))
import LocationSettingsSheet from './LocationSettingsSheet'
import OikosPersonPinSheet from './OikosPersonPinSheet'
import ClusterListSheet from './ClusterListSheet'
import MapDrawer, { DRAWER_PEEK } from './MapDrawer'
import { ensureRegionGroups, assistRegionBackfill } from '../../lib/regionGroups'
import { useIsAppAdmin } from '../../hooks/useIsAppAdmin'
import { detachMarkers } from '../../lib/mapMarkers'
import SheetHandle from '../common/SheetHandle'

// ─── Palette (Phase 27: schwarz/weiß + babyblauer Akzent) ──
const C = {
  accent: 'var(--color-accent)',
  accentDark: 'var(--color-accent-dark)',
  accentLight: 'var(--color-accent-light)',
  text: 'var(--color-text)',
  textSec: 'var(--color-text-secondary)',
  textTer: 'var(--color-text-tertiary)',
  border: 'var(--color-border)',
  bg: 'var(--color-bg)',
  bgSec: 'var(--color-bg-secondary)',
  error: 'var(--color-error)',
  surfaceBlur: 'var(--color-surface-blur)',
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

// ─── Privacy Banner ──────────────────────────────────────
const PRIVACY_KEY = 'oikos_worldmap_privacy_seen'

function PrivacyBanner({ onClose, hasLocation, onSetLocation }) {
  const { t } = useT()
  return (
    <div style={{ position: 'absolute', inset: 0, zIndex: 600, background: 'rgba(0,0,0,0.45)', display: 'flex', alignItems: 'flex-end' }}>
      <div style={{ width: '100%', maxWidth: 560, margin: '0 auto', background: C.bg, borderRadius: '20px 20px 0 0', paddingTop: 12, paddingLeft: 20, paddingRight: 20, paddingBottom: 'max(28px, calc(84px + env(safe-area-inset-bottom, 0px)))', boxShadow: '0 -4px 24px rgba(0,0,0,0.12)' }}>
        <SheetHandle onClose={onClose} />
        <div style={{ fontSize: 42, textAlign: 'center', marginBottom: 12 }}>🌍</div>
        <h3 style={{ fontSize: 18, fontWeight: 700, color: C.text, textAlign: 'center', marginBottom: 8 }}>
          {t('Willkommen auf der Weltkarte')}
        </h3>
        <p style={{ fontSize: 13, color: C.textSec, textAlign: 'center', lineHeight: 1.65, marginBottom: 22 }}>
          {t('Hier siehst du andere Christen und Events in deiner Nähe. Wie genau dein eigener Standort anderen angezeigt wird – von „nur Stadt" bis „genaue Adresse" – kannst du oben rechts über das Zahnrad individuell für alle Nutzer und für Freunde einstellen.')}
        </p>
        <button
          onClick={onClose}
          style={{ width: '100%', padding: '14px', border: 'none', borderRadius: 14, background: C.accent, color: '#fff', fontSize: 15, fontWeight: 600, cursor: 'pointer' }}
        >
          {t('Verstanden ✓')}
        </button>
        {!hasLocation && (
          <button
            onClick={onSetLocation}
            style={{ width: '100%', padding: '14px', border: `1.5px solid ${C.accent}`, borderRadius: 14, background: 'transparent', color: C.accent, fontSize: 15, fontWeight: 600, cursor: 'pointer', marginTop: 10 }}
          >
            {t('Standort jetzt festlegen')}
          </button>
        )}
      </div>
    </div>
  )
}

// ─── Combined pin clusterer (Personen + Events in einem Cluster) ─────────────
// Events bekommen höheren zIndex → übertrumpfen Personen-Pins bei Überlappung.
// Das Cluster-Icon zeigt an, ob nur Personen, nur Events oder beides drin sind.
function useCombinedClusterer({ map, users, activities, gemeinden, oikosPeople, onUserClick, onActivityClick, onGemeindeClick, onOikosPersonClick, onClusterList, showUsers, showEvents, showGemeinden, showOikosPeople, zoom }) {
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
      detachMarkers(allMarkersRef.current, clustererRef.current)
      clustererRef.current = null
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
      detachMarkers(allMarkers, clusterer)
      clustererRef.current = null
      allMarkersRef.current = []
    }
  }, [map, boundsReady, users, activities, gemeinden, oikosPeople, showUsers, showEvents, showGemeinden, showOikosPeople, onUserClick, onActivityClick, onGemeindeClick, onOikosPersonClick])
}

// Zoom-Level der Karte für Marker-Clustering & Pin-Größe; die frühere
// Zieh-Leiste zum Zoomen ist entfernt (Pinch-Geste auf der Karte reicht),
// dieser Hook bildet nur noch das aktuelle Zoom-Level nach.
function useSnapchatZoom({ map }) {
  const [currentZoom, setCurrentZoom] = useState(10)

  useEffect(() => {
    if (!map) return
    const listener = map.addListener('zoom_changed', () => setCurrentZoom(map.getZoom()))
    setCurrentZoom(map.getZoom())
    return () => window.google.maps.event.removeListener(listener)
  }, [map])

  return { currentZoom }
}

// ─── Main Component ───────────────────────────────────────
export default function WorldMapView({ onNavigateToProfile }) {
  const { t } = useT()
  const { user } = useAuth()
  const { showToast } = useToast()
  const {
    visibleUsers, activities, gemeinden, myProfile,
    loading, createActivity, joinActivity, joinActivityChat, leaveActivity, deleteActivity, updateActivity, setActivityAdmin,
    updateLocationVisibility, updateLocationSettings, reload: reloadWorldMap,
  } = useWorldMap()

  const { isLoaded, loadError } = useJsApiLoader(GOOGLE_MAPS_LOADER_OPTIONS)

  const [map, setMap] = useState(null)
  const minZoomRef = useRef(2)
  const didInitCenterRef = useRef(false)
  const snapZoom = useSnapchatZoom({ map })
  const [selectedUser, setSelectedUser] = useState(null)
  const [selectedActivity, setSelectedActivity] = useState(null)
  const [selectedGemeinde, setSelectedGemeinde] = useState(null)
  // Merkt sich, ob das aktuell offene Detail (Person/Event) aus der
  // Drawer-Liste heraus geöffnet wurde. Falls ja, springt das Drawer beim
  // Schließen (X) wieder zurück zur vollen Liste statt eingeklappt zu bleiben.
  const openedFromListRef = useRef(false)
  const [reopenListKey, setReopenListKey] = useState(0)
  const [showCreateSheet, setShowCreateSheet] = useState(false)
  const [showCreateGemeinde, setShowCreateGemeinde] = useState(false)
  // Sichtbare Höhe des Weltkarte-Drawers über der Nav (Kopf allein im
  // eingeklappten Zustand, mehr beim Hochziehen) - der rechte Button-Stapel
  // (Standort/Event hosten) hängt daran, damit er beim Aufziehen mitwandert
  // statt starr auf Höhe des eingeklappten Drawers stehen zu bleiben.
  const [drawerLift, setDrawerLift] = useState(DRAWER_PEEK)
  const [hideLocationHint, setHideLocationHint] = useState(() => { try { return localStorage.getItem('oikos_hide_location_hint') === '1' } catch { return false } })
  const [showPrivacyBanner, setShowPrivacyBanner] = useState(false)
  const [showLocationSettings, setShowLocationSettings] = useState(false)
  const [selectedOikosPerson, setSelectedOikosPerson] = useState(null)
  // Pins, die zu nah beieinander liegen → Listen-Sheet
  const [clusterItems, setClusterItems] = useState(null)
  const oikosSource = useOikosWorldMapSource({ enabled: false })
  // Zwei unabhängige Ebenen – beide können gleichzeitig aktiv sein.
  // ?layer=siblings (z.B. von "Auf der Map suchen") → nur Geschwister, keine Events.
  const [searchParams, setSearchParams] = useSearchParams()
  const siblingsOnly = searchParams.get('layer') === 'siblings'
  const [showGeschwister, setShowGeschwister] = useState(true)
  const [showEvents, setShowEvents] = useState(!siblingsOnly)
  const [showGemeinden, setShowGemeinden] = useState(!siblingsOnly)
  // Drawer: welcher Inhalt (Geschwister/Events/Gemeinden) unten im hochziehbaren Menü angezeigt wird
  const [drawerTab, setDrawerTab] = useState('siblings')
  // Umkreis in km (null = weltweit) – filtert Liste UND Karten-Pins
  const [radiusKm, setRadiusKm] = useState(null)

  useEffect(() => {
    if (!localStorage.getItem(PRIVACY_KEY)) setShowPrivacyBanner(true)
  }, [])

  function closePrivacyBanner() {
    localStorage.setItem(PRIVACY_KEY, '1')
    setShowPrivacyBanner(false)
  }

  const hasOwnLocation = !!(myProfile?.latitude && myProfile?.longitude)

  const usersWithDistance = useMemo(() => {
    if (!hasOwnLocation) return visibleUsers
    return visibleUsers.map(u => ({
      ...u,
      distance: haversine(myProfile.latitude, myProfile.longitude, u.latitude, u.longitude),
    }))
  }, [visibleUsers, hasOwnLocation, myProfile?.latitude, myProfile?.longitude]) // eslint-disable-line react-hooks/exhaustive-deps

  const activitiesWithDistance = useMemo(() => {
    if (!hasOwnLocation) return activities
    return activities.map(a => ({
      ...a,
      distance: haversine(myProfile.latitude, myProfile.longitude, a.latitude, a.longitude),
    }))
  }, [activities, hasOwnLocation, myProfile?.latitude, myProfile?.longitude]) // eslint-disable-line react-hooks/exhaustive-deps

  const usersInRadius = useMemo(
    () => usersWithDistance.filter(u => radiusKm == null || u.distance == null || u.distance <= radiusKm),
    [usersWithDistance, radiusKm]
  )
  const activitiesInRadius = useMemo(
    () => activitiesWithDistance.filter(a => radiusKm == null || a.distance == null || a.distance <= radiusKm),
    [activitiesWithDistance, radiusKm]
  )

  const gemeindenWithDistance = useMemo(() => {
    if (!hasOwnLocation) return gemeinden
    return gemeinden.map(g => ({
      ...g,
      distance: haversine(myProfile.latitude, myProfile.longitude, g.latitude, g.longitude),
    }))
  }, [gemeinden, hasOwnLocation, myProfile?.latitude, myProfile?.longitude]) // eslint-disable-line react-hooks/exhaustive-deps
  const gemeindenInRadius = useMemo(
    () => gemeindenWithDistance.filter(g => radiusKm == null || g.distance == null || g.distance <= radiusKm),
    [gemeindenWithDistance, radiusKm]
  )

  const usersForMap = useMemo(() => (showGeschwister ? usersInRadius : []), [showGeschwister, usersInRadius])
  const activitiesForMap = useMemo(() => (showEvents ? activitiesInRadius : []), [showEvents, activitiesInRadius])

  // Erster Tap wählt die Ebene (und den Drawer-Tab), zweiter Tap auf die
  // bereits ausgewählte Ebene blendet sie aus.
  const LAYERS = {
    siblings: [showGeschwister, setShowGeschwister],
    events: [showEvents, setShowEvents],
    gemeinden: [showGemeinden, setShowGemeinden],
  }
  function handlePillTap(tabKey) {
    const [isShown, setShown] = LAYERS[tabKey]
    if (!isShown) { setShown(true); setDrawerTab(tabKey) }
    else if (drawerTab !== tabKey) setDrawerTab(tabKey)
    else {
      setShown(false)
      const fallback = Object.keys(LAYERS).find(k => k !== tabKey && LAYERS[k][0])
      if (fallback) setDrawerTab(fallback)
    }
  }

  function focusOn(lat, lng) {
    if (!map || lat == null || lng == null) return
    map.panTo({ lat, lng })
    if (map.getZoom() < 11) map.setZoom(11)
  }

  // Stabile Identität: nur neu berechnet, wenn sich der eigene Standort ändert –
  // sonst würde der Map-`center`-Prop bei jedem Render (z.B. Zoom) zurückspringen.
  const defaultCenter = useMemo(
    () => (myProfile?.latitude
      ? { lat: myProfile.latitude, lng: myProfile.longitude }
      : { lat: 51.1657, lng: 10.4515 }),
    [myProfile?.latitude, myProfile?.longitude]
  )
  const defaultZoom = myProfile?.latitude ? 10 : 6

  function handleMapLoad(mapInstance) {
    setMap(mapInstance)
    const container = mapInstance.getDiv()
    const w = container?.offsetWidth || window.innerWidth
    const h = container?.offsetHeight || window.innerHeight
    const minZ = Math.max(
      Math.ceil(Math.log2(w / 256)),
      Math.ceil(Math.log2(h / 256)),
      2
    )
    minZoomRef.current = minZ
    mapInstance.setOptions({ minZoom: minZ })
    // Initial-Position nur EINMAL setzen. Danach bleibt die Karte unkontrolliert,
    // damit Zoomen/Verschieben nicht zum eigenen Standort zurückspringt.
    if (!didInitCenterRef.current) {
      mapInstance.setCenter(defaultCenter)
      mapInstance.setZoom(defaultZoom)
      didInitCenterRef.current = true
    }
  }

  const handleUserClick = useMemo(() => (u) => setSelectedUser(u), [])
  const handleActivityClick = useMemo(() => (a) => setSelectedActivity(a), [])
  const handleGemeindeClick = useMemo(() => (g) => setSelectedGemeinde(g), [])
  const handleOikosPersonClick = useMemo(() => (p) => setSelectedOikosPerson(p), [])

  // "Oikos Verbindungen anzeigen" – bereits über einen echten Profil-Pin
  // abgedeckte Accounts (eigener Pin + alle sichtbaren Nutzer). Grundlage für
  // Dedup (Modus B) und für Modus A ("nur bereits Sichtbare").
  const coveredAccountIds = useMemo(() => {
    const set = new Set()
    if (myProfile?.id) set.add(myProfile.id)
    for (const u of visibleUsers) set.add(u.id)
    return set
  }, [myProfile?.id, visibleUsers])

  // Neue Pins nur für Personen ohne eigenen Profil-Pin (accountlos, oder
  // verknüpft aber anderweitig nicht sichtbar) – Modus A fügt nie neue Pins hinzu.
  const oikosPersonPins = useMemo(() => {
    if (!oikosSource.active || oikosSource.whoMode !== 'all_assigned') return []
    return oikosSource.locationPins
      .filter(p => !p.linked_user_id || !coveredAccountIds.has(p.linked_user_id))
      .map(p => ({
        id: p.person_id, name: p.name, latitude: p.lat, longitude: p.lng,
        address: p.address, relationship_type: p.relationship_type, linked_user_id: p.linked_user_id,
      }))
  }, [oikosSource.active, oikosSource.whoMode, oikosSource.locationPins, coveredAccountIds])

  // person_id → {lat,lng} für Beziehungslinien. Deckt sowohl Personen mit
  // echtem Profil-Pin (über linked_user_id → visibleUsers/myProfile) als auch
  // neue Oikos-Pins ab; nur Kanten, bei denen BEIDE Enden aufgelöst sind, werden gezeichnet.
  const oikosPersonPositions = useMemo(() => {
    const positions = new Map()
    if (!oikosSource.active) return positions

    const linkedList = oikosSource.whoMode === 'linked_visible' ? oikosSource.linkedPeople : oikosSource.locationPins
    for (const p of linkedList) {
      const pid = p.person_id ?? p.id
      const linkedId = p.linked_user_id
      if (!linkedId || !coveredAccountIds.has(linkedId)) continue
      const pos = linkedId === myProfile?.id
        ? { lat: myProfile.latitude, lng: myProfile.longitude }
        : (visibleUsers.find(u => u.id === linkedId) || null)
      if (pos?.lat != null || pos?.latitude != null) {
        positions.set(pid, { lat: pos.lat ?? pos.latitude, lng: pos.lng ?? pos.longitude })
      }
    }
    for (const pin of oikosPersonPins) {
      positions.set(pin.id, { lat: pin.latitude, lng: pin.longitude })
    }
    return positions
  }, [oikosSource.active, oikosSource.whoMode, oikosSource.linkedPeople, oikosSource.locationPins, oikosPersonPins, coveredAccountIds, myProfile, visibleUsers])

  const oikosConnectionLines = useMemo(() => {
    if (!oikosSource.active) return []
    const lines = []
    for (const c of oikosSource.connections) {
      const from = oikosPersonPositions.get(c.source_person_id)
      const to = oikosPersonPositions.get(c.target_person_id)
      if (from && to) lines.push({ id: `${c.source_person_id}-${c.target_person_id}`, from, to, color: c.color })
    }
    return lines
  }, [oikosSource.active, oikosSource.connections, oikosPersonPositions])

  function focusOn(lat, lng) {
    if (!map || lat == null || lng == null) return
    map.panTo({ lat, lng })
    if (map.getZoom() < 11) map.setZoom(11)
  }

  // Deep-link: ?focus=<userId> (aus der Mini-Profilvorschau auf der Oikos-
  // Map) → diese Person fokussieren, sobald Karte + Geschwister-Liste bereit
  // sind. Ist die Person hier nicht sichtbar (keine Freundschaft,
  // show_on_world_map=false, kein Standort), nur ein Hinweis statt Absturz.
  useEffect(() => {
    const focusId = searchParams.get('focus')
    if (!focusId || loading || !map) return
    const target = visibleUsers.find(u => u.id === focusId)
    if (target) {
      focusOn(target.latitude, target.longitude)
      setSelectedUser(target)
    } else if (focusId === myProfile?.id && myProfile?.latitude != null && myProfile?.longitude != null) {
      // Eigener Ort aus dem eigenen Profil: auf den eigenen Standort zentrieren
      focusOn(myProfile.latitude, myProfile.longitude)
    } else {
      showToast(t('Diese Person ist auf der Weltkarte nicht sichtbar'))
    }
    setSearchParams(prev => { prev.delete('focus'); return prev }, { replace: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, visibleUsers, loading, map])

  // Deep-Link aus „Aktuelles“: ?activity=<id> → Event auf der Karte öffnen
  useEffect(() => {
    const aid = searchParams.get('activity')
    if (!aid || loading || !map) return
    const target = activities.find(a => a.id === aid)
    if (target) {
      focusOn(target.latitude, target.longitude)
      setSelectedActivity(target)
    } else {
      showToast(t('Dieses Event ist auf der Karte nicht sichtbar'))
    }
    setSearchParams(prev => { prev.delete('activity'); return prev }, { replace: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, activities, loading, map])

  // Einmaliger Nachtrag: Wer schon mit Standort auf der Weltkarte steht, aber
  // noch in keiner Gruppe von Land/Bundesland ist, wird hier eingetragen.
  const regionCheckedRef = useRef(false)
  useEffect(() => {
    if (regionCheckedRef.current || !isLoaded || loading || !myProfile) return
    regionCheckedRef.current = true
    ensureRegionGroups(myProfile).catch(() => {})
  }, [isLoaded, loading, myProfile])

  // App-Admins tragen zusätzlich die anderen sichtbaren Nutzer nach, die noch
  // in keiner Regions-Gruppe sind (deren Geräte öffnen die Weltkarte oft nie).
  const { isAppAdmin } = useIsAppAdmin()
  const regionAssistRef = useRef(false)
  useEffect(() => {
    if (regionAssistRef.current || !isAppAdmin || !isLoaded || loading || visibleUsers.length === 0) return
    regionAssistRef.current = true
    assistRegionBackfill(visibleUsers).catch(() => {})
  }, [isAppAdmin, isLoaded, loading, visibleUsers])

  // Deep-Link aus Benachrichtigungen: ?gemeinde=<id> → Pin-Sheet der Gemeinde
  // öffnen (z. B. „Deine Frage wurde beantwortet“ für Nicht-Mitglieder).
  useEffect(() => {
    const gid = searchParams.get('gemeinde')
    if (!gid || loading || !map) return
    const target = gemeinden.find(g => g.id === gid)
    if (target) {
      focusOn(target.latitude, target.longitude)
      setSelectedGemeinde(target)
    } else {
      showToast(t('Diese Gemeinde ist auf der Karte nicht sichtbar'))
    }
    setSearchParams(prev => { prev.delete('gemeinde'); return prev }, { replace: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, gemeinden, loading, map])

  useCombinedClusterer({
    map,
    users: visibleUsers,
    activities,
    gemeinden,
    oikosPeople: oikosPersonPins,
    onUserClick: handleUserClick,
    onActivityClick: handleActivityClick,
    onGemeindeClick: handleGemeindeClick,
    onOikosPersonClick: handleOikosPersonClick,
    onClusterList: setClusterItems,
    showUsers: showGeschwister && isLoaded,
    showEvents: showEvents && isLoaded,
    showGemeinden: showGemeinden && isLoaded,
    showOikosPeople: oikosSource.active && isLoaded,
    zoom: snapZoom.currentZoom,
  })

  // Google-Maps-Skript nicht ladbar (offline, oder API-Key lässt die App-
  // Herkunft nicht zu): statt endlosem Spinner eine verständliche Meldung
  if (loadError) {
    return (
      <div style={{ height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 14, padding: 32, textAlign: 'center', background: C.bgSec }}>
        <p style={{ margin: 0, fontSize: 15, fontWeight: 600, color: 'var(--color-text)' }}>{t('Die Karte konnte nicht geladen werden.')}</p>
        <p style={{ margin: 0, fontSize: 13, color: 'var(--color-text-secondary)' }}>{t('Bitte prüfe deine Internetverbindung und versuche es erneut.')}</p>
        <button
          onClick={() => window.location.reload()}
          style={{ padding: '10px 20px', borderRadius: 24, border: 'none', backgroundColor: 'var(--color-accent)', color: 'white', fontSize: 14, fontWeight: 600, cursor: 'pointer' }}
        >
          {t('Erneut versuchen')}
        </button>
      </div>
    )
  }

  if (loading || !isLoaded) {
    return (
      <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: C.bgSec }}>
        <div style={{ width: 32, height: 32, borderRadius: '50%', border: `3px solid ${C.border}`, borderTopColor: C.accent, animation: 'spin 0.8s linear infinite' }} />
        <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
      </div>
    )
  }

  // Weit aufgezogener Drawer: über ihm passen nicht mehr zwei Knöpfe unter das
  // Zahnrad (sie lägen übereinander) → nebeneinander statt untereinander.
  const stackTight = drawerLift > window.innerHeight - 320

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', background: C.bgSec, overflow: 'hidden' }}>
      <style>{`
        @keyframes oikosPinPulse  { 0%,100% { transform: scale(1); opacity: 0.7; } 50% { transform: scale(1.15); opacity: 0; } }
        /* Radar-Ping: Ring wächst kräftig nach außen und verblasst */
        @keyframes eventPinPulse  { 0% { transform: scale(0.7); opacity: 0.85; } 100% { transform: scale(2.4); opacity: 0; } }
        /* Herzschlag des Event-Pins selbst – fällt sofort ins Auge */
        @keyframes eventPinBeat   { 0%,100% { transform: scale(1); } 50% { transform: scale(1.14); } }
      `}</style>

      {/* Map area */}
      <div style={{ flex: 1, minHeight: 0, position: 'relative' }}>
        <GoogleMap
          mapContainerStyle={{ width: '100%', height: '100%' }}
          onLoad={handleMapLoad}
          onUnmount={() => { setMap(null); didInitCenterRef.current = false }}
          options={{
            mapId: DEFAULT_MAP_ID,
            disableDefaultUI: true,
            gestureHandling: 'greedy',
            clickableIcons: false,
            keyboardShortcuts: false,
            minZoom: 2,
            restriction: {
              latLngBounds: { north: 85.051, south: -85.051, west: -180, east: 180 },
              strictBounds: true,
            },
          }}
        >
          {/* Own pin (never clustered) – liegt bewusst HINTER allen anderen Pins,
              damit das eigene Bild nichts überdeckt; immer sichtbar */}
          {myProfile?.latitude && showGeschwister && (
            <AdvancedMarker
              map={map}
              position={{ lat: myProfile.latitude, lng: myProfile.longitude }}
              zIndex={1}
            >
              <OwnPinContent user={myProfile} zoom={snapZoom.currentZoom} />
            </AdvancedMarker>
          )}

          {/* Oikos-Beziehungslinien – nur zwischen tatsächlich aufgelösten Personen */}
          {oikosConnectionLines.map(line => (
            <Polyline
              key={line.id}
              path={[line.from, line.to]}
              options={{ strokeColor: line.color || C.accent, strokeWeight: 2, strokeOpacity: 0.6, clickable: false }}
            />
          ))}
        </GoogleMap>

        {/* Standort-Einstellungen: Zahnrad oben rechts */}
        <button
          onClick={() => setShowLocationSettings(true)}
          style={{ ...mapBtnStyle, position: 'absolute', top: 12, right: 12, zIndex: 500 }}
          title={t('Standort-Einstellungen')}
          aria-label={t('Standort-Einstellungen')}
        >
          <Settings size={18} />
        </button>

        {/* Rechter Bedien-Stapel: Standort-Button + "Event hosten"-Button.
            Hängt an drawerLift (sichtbare Drawer-Höhe über der Nav) statt an
            einem festen Wert, damit der Stapel beim Aufziehen des Drawers
            mitwandert statt auf Peek-Höhe stehen zu bleiben. */}
        <div style={{
          position: 'absolute', right: 12,
          bottom: `calc(var(--bottom-nav-h, 64px) + ${drawerLift}px + 14px)`,
          zIndex: 500, display: 'flex', flexDirection: stackTight ? 'row' : 'column', alignItems: 'center', gap: 14,
        }}>
          {myProfile?.latitude && (
            <button
              onClick={() => {
                if (!map) return
                map.panTo({ lat: myProfile.latitude, lng: myProfile.longitude })
                map.setZoom(13)
              }}
              style={{
                width: 40, height: 40, borderRadius: 12,
                background: C.surfaceBlur, border: `1px solid ${C.border}`,
                boxShadow: '0 2px 8px rgba(0,0,0,0.10)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                cursor: 'pointer', color: C.accentDark, padding: 0,
                backdropFilter: 'blur(6px)',
              }}
              title={t('Zu meinem Standort')}
            >
              <Navigation size={17} />
            </button>
          )}

          {/* Create Event FAB */}
          <button
            onClick={() => setShowCreateSheet(true)}
            style={{
              width: 56, height: 56, borderRadius: '50%', flexShrink: 0,
              background: C.accent, border: 'none', color: '#fff',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              boxShadow: '0 4px 16px rgba(90,200,250,0.5)', cursor: 'pointer',
            }}
            title={t('Event hosten')}
          >
            <Plus size={26} />
          </button>
        </div>

        {/* No location hint */}
        {!myProfile?.latitude && !hideLocationHint && drawerLift <= DRAWER_PEEK + 10 && (
          <div style={{
            position: 'absolute', bottom: `calc(var(--bottom-nav-h, 64px) + ${DRAWER_PEEK}px + 12px)`, left: 12, right: 80, zIndex: 500,
            background: C.surfaceBlur, borderRadius: 12,
            padding: '10px 12px', boxShadow: '0 2px 10px rgba(0,0,0,0.12)',
            border: `1px solid ${C.border}`, display: 'flex', alignItems: 'center', gap: 10,
          }}>
            <span style={{ fontSize: 20 }}>📍</span>
            <div style={{ flex: 1 }}>
              <p style={{ fontSize: 12, fontWeight: 600, color: C.text, margin: 0 }}>
                {t('Kein Standort gesetzt')}
              </p>
              <p style={{ fontSize: 11, color: C.textTer, margin: '1px 0 0' }}>
                {t('Hinterlege deine Adresse in den Einstellungen.')}
              </p>
            </div>
            <button onClick={() => setShowLocationSettings(true)} style={{ padding: '5px 10px', borderRadius: 8, border: 'none', background: C.accent, color: '#fff', fontSize: 11, fontWeight: 600, cursor: 'pointer' }}>
              {t('Standort')}
            </button>
            <button onClick={() => { setHideLocationHint(true); try { localStorage.setItem('oikos_hide_location_hint', '1') } catch { /* ignore */ } }} aria-label={t('Schließen')} style={{ padding: 4, border: 'none', background: 'transparent', color: C.textTer, cursor: 'pointer', display: 'flex' }}>
              <X size={16} />
            </button>
          </div>
        )}

        {/* Hochziehbares Menü (Google-Maps-Stil) mit Ebenen-Buttons, Suche, Filter & Umkreis */}
        <MapDrawer
          tab={drawerTab}
          showGeschwister={showGeschwister}
          showEvents={showEvents}
          showGemeinden={showGemeinden}
          onPillTap={handlePillTap}
          users={usersInRadius}
          activities={activitiesInRadius}
          gemeinden={gemeindenInRadius}
          myProfile={myProfile}
          hasOwnLocation={hasOwnLocation}
          radiusKm={radiusKm}
          onRadiusChange={setRadiusKm}
          reopenListKey={reopenListKey}
          onVisibleHeightChange={setDrawerLift}
          onCreateEvent={() => setShowCreateSheet(true)}
          onCreateGemeinde={() => setShowCreateGemeinde(true)}
          onSelectUser={(u) => { focusOn(u.latitude, u.longitude); openedFromListRef.current = true; setSelectedUser(u) }}
          onSelectActivity={(a) => { focusOn(a.latitude, a.longitude); openedFromListRef.current = true; setSelectedActivity(a) }}
          onSelectGemeinde={(g) => { focusOn(g.latitude, g.longitude); openedFromListRef.current = true; setSelectedGemeinde(g) }}
        />

        {/* Privacy banner */}
        {showPrivacyBanner && (
          <PrivacyBanner
            onClose={closePrivacyBanner}
            hasLocation={hasOwnLocation}
            onSetLocation={() => { closePrivacyBanner(); setShowLocationSettings(true) }}
          />
        )}
      </div>

      {/* Bottom Sheets */}
      {selectedUser && (
        <UserPinSheet user={selectedUser} onClose={() => {
          setSelectedUser(null)
          if (openedFromListRef.current) { openedFromListRef.current = false; setReopenListKey(k => k + 1) }
        }} />
      )}
      {selectedGemeinde && (
        <GemeindePinSheet
          gemeinde={selectedGemeinde}
          onClose={() => {
            setSelectedGemeinde(null)
            if (openedFromListRef.current) { openedFromListRef.current = false; setReopenListKey(k => k + 1) }
          }}
        />
      )}
      {selectedActivity && (
        <ActivitySheet
          activity={selectedActivity}
          currentUserId={user?.id}
          onClose={() => {
            setSelectedActivity(null)
            if (openedFromListRef.current) { openedFromListRef.current = false; setReopenListKey(k => k + 1) }
          }}
          onJoin={joinActivity}
          onJoinChat={joinActivityChat}
          onLeave={leaveActivity}
          onDelete={(id) => { deleteActivity(id); setSelectedActivity(null) }}
          onSetAdmin={async (id, uid, on) => {
            const { error } = await setActivityAdmin(id, uid, on)
            if (error) { showToast(t('Änderung fehlgeschlagen'), 'error'); return }
            setSelectedActivity(prev => prev ? { ...prev, participants: (prev.participants || []).map(p => p.user_id === uid ? { ...p, is_admin: on } : p) } : prev)
          }}
          onEdit={async (id, updates) => {
            const { error } = await updateActivity(id, updates)
            if (error) { showToast(t('Änderung fehlgeschlagen'), 'error'); return false }
            setSelectedActivity(prev => prev ? { ...prev, ...updates } : prev)
            showToast(t('Event aktualisiert ✓'))
            return true
          }}
        />
      )}
      {showCreateGemeinde && (
        <Suspense fallback={null}>
          <CreateCommunitySheet
            initialType="gemeinde"
            layer={10000}
            onClose={() => setShowCreateGemeinde(false)}
            onCreated={async (c) => {
              await reloadWorldMap()
              if (c?.latitude != null && c?.longitude != null) focusOn(c.latitude, c.longitude)
            }}
          />
        </Suspense>
      )}

      {showCreateSheet && (
        <CreateActivitySheet
          myProfile={myProfile}
          onClose={() => setShowCreateSheet(false)}
          onSubmit={async (data) => {
            const { error, chatError } = await createActivity(data)
            if (!error) {
              if (chatError) {
                showToast(t('Event erstellt, Chat konnte nicht angelegt werden'), 'error')
              } else {
                showToast(t('Event gehostet 📍'))
              }
              setShowCreateSheet(false)
            } else {
              console.error('createActivity failed:', error)
              const detail = error.message || error.details || error.hint || error.code || t('Unbekannter Fehler')
              showToast(t('Fehler beim Erstellen: {detail}', { detail }), 'error')
            }
          }}
        />
      )}
      {showLocationSettings && (
        <LocationSettingsSheet
          myProfile={myProfile}
          updateLocationSettings={updateLocationSettings}
          updateLocationVisibility={updateLocationVisibility}
          onClose={() => setShowLocationSettings(false)}
        />
      )}
      {clusterItems && (
        <ClusterListSheet
          items={clusterItems}
          onClose={() => setClusterItems(null)}
          onSelect={(item) => {
            setClusterItems(null)
            if (item.type === 'user') setSelectedUser(item.data)
            else if (item.type === 'activity') setSelectedActivity(item.data)
            else if (item.type === 'gemeinde') setSelectedGemeinde(item.data)
            else if (item.type === 'oikos-person') setSelectedOikosPerson(item.data)
          }}
        />
      )}
      {selectedOikosPerson && (
        <OikosPersonPinSheet
          person={selectedOikosPerson}
          onClose={() => setSelectedOikosPerson(null)}
        />
      )}
    </div>
  )
}

// ─── Own Pin Content (React-rendered into AdvancedMarker) ─
function OwnPinContent({ user }) {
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

const mapBtnStyle = {
  width: 40, height: 40, borderRadius: 12,
  background: C.surfaceBlur, border: `1px solid ${C.border}`,
  boxShadow: '0 2px 8px rgba(0,0,0,0.10)',
  display: 'flex', alignItems: 'center', justifyContent: 'center',
  cursor: 'pointer', color: C.accentDark, padding: 0,
}
