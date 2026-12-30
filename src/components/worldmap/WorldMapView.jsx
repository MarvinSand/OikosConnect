import { useState, useEffect, useRef, useMemo, useCallback, lazy, Suspense } from 'react'
import { useSearchParams } from 'react-router-dom'
import { GoogleMap, useJsApiLoader, Polyline } from '@react-google-maps/api'
import { Plus, Navigation, Settings, X } from 'lucide-react'
import { useAuth } from '../../hooks/useAuth'
import { useWorldMap, haversine } from '../../hooks/useWorldMap'
import { useOikosWorldMapSource } from '../../hooks/useOikosWorldMapSource'
import { useToast } from '../../context/ToastContext'
import { useT } from '../../i18n'
import { GOOGLE_MAPS_LOADER_OPTIONS, DEFAULT_MAP_ID } from '../../lib/googleMaps'
import AdvancedMarker from './AdvancedMarker'
import { useCombinedClusterer, useSnapchatZoom, OwnPinContent } from './mapPins'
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
import SheetHandle from '../common/SheetHandle'
import { useNavCounts, useMarkSeen } from '../../hooks/useNavCounts'
import { useEngage } from '../../lib/engage'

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
          style={{ width: '100%', padding: '14px', border: 'none', borderRadius: 14, background: C.accent, color: 'var(--color-on-accent)', fontSize: 15, fontWeight: 600, cursor: 'pointer' }}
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
  const [collapseDrawerKey, setCollapseDrawerKey] = useState(0)
  const [showCreateSheet, setShowCreateSheet] = useState(false)
  const [showCreateGemeinde, setShowCreateGemeinde] = useState(false)
  // Sichtbare Höhe des Weltkarte-Drawers über der Nav (Kopf allein im
  // eingeklappten Zustand, mehr beim Hochziehen) - der rechte Button-Stapel
  // (Standort/Event hosten) hängt daran, damit er beim Aufziehen mitwandert
  // statt starr auf Höhe des eingeklappten Drawers stehen zu bleiben.
  const [drawerLift, setDrawerLift] = useState(DRAWER_PEEK)
  const [hideLocationHint, setHideLocationHint] = useState(() => { try { return localStorage.getItem('oikos_hide_location_hint') === '1' } catch { return false } })
  const [showPrivacyBanner, setShowPrivacyBanner] = useState(false)
  const touring = useEngage()?.kind === 'tour' // Hinweis erst beim ersten eigenen Besuch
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
  // Neue Events seit dem letzten Besuch: Die Zahl in der Navigation ist mit dem Öffnen
  // der Karte erledigt, am Knopf „Events“ bleibt sie, bis man die Liste ansieht.
  const { events: newEventCount } = useNavCounts()
  const [newEvents, setNewEvents] = useState(newEventCount)
  useMarkSeen('events')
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
    if (tabKey === 'events') setNewEvents(0)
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
          style={{ padding: '10px 20px', borderRadius: 24, border: 'none', backgroundColor: 'var(--color-accent)', color: 'var(--color-on-accent)', fontSize: 14, fontWeight: 600, cursor: 'pointer' }}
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
  // Auf niedrigen Handys reicht auch das nicht: Reihe links neben das Zahnrad.
  const stackBesideGear = drawerLift > window.innerHeight - 240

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
          position: 'absolute', right: stackBesideGear ? 62 : 12,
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
              background: C.accent, border: 'none', color: 'var(--color-on-accent)',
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
            <button onClick={() => setShowLocationSettings(true)} style={{ padding: '5px 10px', borderRadius: 8, border: 'none', background: C.accent, color: 'var(--color-on-accent)', fontSize: 11, fontWeight: 600, cursor: 'pointer' }}>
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
          newEvents={newEvents}
          users={usersInRadius}
          activities={activitiesInRadius}
          gemeinden={gemeindenInRadius}
          myProfile={myProfile}
          hasOwnLocation={hasOwnLocation}
          radiusKm={radiusKm}
          onRadiusChange={setRadiusKm}
          reopenListKey={reopenListKey}
          collapseKey={collapseDrawerKey}
          onVisibleHeightChange={setDrawerLift}
          onCreateEvent={() => setShowCreateSheet(true)}
          onCreateGemeinde={() => setShowCreateGemeinde(true)}
          onSelectUser={(u) => { focusOn(u.latitude, u.longitude); openedFromListRef.current = true; setSelectedUser(u) }}
          onSelectActivity={(a) => { focusOn(a.latitude, a.longitude); openedFromListRef.current = true; setSelectedActivity(a) }}
          onSelectGemeinde={(g) => { focusOn(g.latitude, g.longitude); openedFromListRef.current = true; setSelectedGemeinde(g) }}
        />

        {/* Privacy banner */}
        {showPrivacyBanner && !touring && (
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
          onFocusLocation={(a) => {
            openedFromListRef.current = false
            setSelectedActivity(null)
            setCollapseDrawerKey(k => k + 1) // Liste einklappen, sonst verdeckt sie den Ort
            if (map) { map.panTo({ lat: a.latitude, lng: a.longitude }); map.setZoom(17) }
          }}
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

const mapBtnStyle = {
  width: 40, height: 40, borderRadius: 12,
  background: C.surfaceBlur, border: `1px solid ${C.border}`,
  boxShadow: '0 2px 8px rgba(0,0,0,0.10)',
  display: 'flex', alignItems: 'center', justifyContent: 'center',
  cursor: 'pointer', color: C.accentDark, padding: 0,
}
