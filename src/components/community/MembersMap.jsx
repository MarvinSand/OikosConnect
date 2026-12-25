import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { GoogleMap, useJsApiLoader } from '@react-google-maps/api'
import { Maximize2, Minimize2, Users } from 'lucide-react'
import { useAuth } from '../../hooks/useAuth'
import { useWorldMap } from '../../hooks/useWorldMap'
import { useT } from '../../i18n'
import { GOOGLE_MAPS_LOADER_OPTIONS, DEFAULT_MAP_ID } from '../../lib/googleMaps'
import AdvancedMarker from '../worldmap/AdvancedMarker'
import UserPinSheet from '../worldmap/UserPinSheet'
import ClusterListSheet from '../worldmap/ClusterListSheet'
import LocationSettingsSheet from '../worldmap/LocationSettingsSheet'
import { useCombinedClusterer, useSnapchatZoom, OwnPinContent } from '../worldmap/mapPins'

const NONE = []
const noop = () => {}
const INLINE_HEIGHT = 'min(38dvh, 320px)'
const MAP_OPTIONS = {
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
}

// Karte mit den Mitgliedern einer Community. Wer erscheint und wie genau,
// entscheidet allein get_world_map_users() (Weltkarten-Sichtbarkeit, Präzision
// für Freunde/alle, Blockierungen) – hier wird nur auf die Mitglieder gefiltert.
export default function MembersMap({ members }) {
  const { t } = useT()
  const { user } = useAuth()
  const {
    visibleUsers, myProfile, loading, loadFailed, reload,
    updateLocationSettings, updateLocationVisibility,
  } = useWorldMap({ usersOnly: true })
  const { isLoaded, loadError } = useJsApiLoader(GOOGLE_MAPS_LOADER_OPTIONS)

  const [map, setMap] = useState(null)
  const { currentZoom } = useSnapchatZoom({ map })
  const [expanded, setExpanded] = useState(false)
  const [selectedUser, setSelectedUser] = useState(null)
  const [clusterItems, setClusterItems] = useState(null)
  const [showLocationSettings, setShowLocationSettings] = useState(false)

  const memberIds = useMemo(() => new Set(members.map(m => m.user_id)), [members])
  const people = useMemo(() => visibleUsers.filter(u => memberIds.has(u.id)), [visibleUsers, memberIds])

  const isSelfMember = memberIds.has(user?.id)
  const selfVisible = isSelfMember && !!myProfile?.show_on_world_map
    && myProfile.latitude != null && myProfile.longitude != null
    && !((myProfile.location_precision_public ?? 'hidden') === 'hidden'
      && (myProfile.location_precision_friends ?? 'hidden') === 'hidden')
  const ownLat = selfVisible ? myProfile.latitude : null
  const ownLng = selfVisible ? myProfile.longitude : null
  const count = people.length + (selfVisible ? 1 : 0)

  // Eine einzige Karten-Instanz: Sie lebt in einem eigenen Element, das beim
  // Vergrößern nur umgehängt wird – Ausschnitt und Zoom bleiben erhalten.
  const [host] = useState(() => {
    const el = document.createElement('div')
    el.style.cssText = 'position:absolute;inset:0;'
    return el
  })
  const inlineSlot = useRef(null)
  const fullSlot = useRef(null)
  const showError = !!loadError || (loadFailed && people.length === 0)
  const hasMap = count > 0 && isLoaded && !showError
  useLayoutEffect(() => {
    const slot = expanded ? fullSlot.current : inlineSlot.current
    slot?.appendChild(host)
  }, [expanded, hasMap, host])

  // Vor dem Schließen zurückhängen: Wird das Element erst mit dem Vollbild aus
  // dem DOM entfernt, nimmt Google alle Pins dauerhaft von der Karte.
  const collapse = useCallback(() => {
    inlineSlot.current?.appendChild(host)
    setExpanded(false)
  }, [host])

  // Kartengesten nicht an umgebende Wisch-Gesten (Sheet ziehen) weiterreichen
  useEffect(() => {
    const stop = e => e.stopPropagation()
    host.addEventListener('touchstart', stop, { passive: true })
    return () => host.removeEventListener('touchstart', stop)
  }, [host])

  // Escape verlässt nur das Vollbild. Liegt ein Fenster darüber, schließt Escape
  // zuerst dieses; die Mitgliederliste darunter bleibt in jedem Fall offen.
  const sheetAbove = !!(selectedUser || clusterItems)
  useEffect(() => {
    if (!expanded || sheetAbove) return
    const onKey = e => { if (e.key === 'Escape') { e.preventDefault(); collapse() } }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [expanded, sheetAbove, collapse])

  const showAll = useCallback(() => {
    if (!map) return
    const points = people.map(u => ({ lat: u.latitude, lng: u.longitude }))
    if (ownLat != null) points.push({ lat: ownLat, lng: ownLng })
    if (!points.length) return
    const bounds = new window.google.maps.LatLngBounds()
    points.forEach(p => bounds.extend(p))
    const sw = bounds.getSouthWest()
    const ne = bounds.getNorthEast()
    // Alle (fast) am selben Ort: nicht bis auf Straßenebene hineinzoomen
    if (ne.lat() - sw.lat() < 0.05 && ne.lng() - sw.lng() < 0.05) {
      map.setCenter(bounds.getCenter())
      map.setZoom(11)
    } else {
      map.fitBounds(bounds, 48)
    }
  }, [map, people, ownLat, ownLng])

  // Ausschnitt nur anpassen, wenn sich die gezeigten Personen ändern
  const fittedRef = useRef(null)
  useEffect(() => {
    if (!map) { fittedRef.current = null; return }
    const key = [...people.map(u => u.id), ownLat].join()
    if (fittedRef.current === key) return
    fittedRef.current = key
    showAll()
  }, [map, people, ownLat, showAll])

  useCombinedClusterer({
    map, users: people, activities: NONE, gemeinden: NONE, oikosPeople: NONE,
    onUserClick: setSelectedUser, onActivityClick: noop, onGemeindeClick: noop, onOikosPersonClick: noop,
    onClusterList: setClusterItems,
    showUsers: true, showEvents: false, showGemeinden: false, showOikosPeople: false,
    zoom: currentZoom,
  })

  const summary = t('{n} von {total} Mitgliedern teilen ihren Standort', { n: count, total: members.length })

  const controls = (
    <div style={{ position: 'absolute', top: 10, right: 10, zIndex: 5, display: 'flex', flexDirection: 'column', gap: 8 }}>
      <button onClick={expanded ? collapse : () => setExpanded(true)} style={mapBtnStyle}
        aria-label={expanded ? t('Karte verkleinern') : t('Karte groß anzeigen')} title={expanded ? t('Karte verkleinern') : t('Karte groß anzeigen')}>
        {expanded ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
      </button>
      <button onClick={showAll} style={mapBtnStyle} aria-label={t('Alle Mitglieder zeigen')} title={t('Alle Mitglieder zeigen')}>
        <Users size={18} />
      </button>
    </div>
  )

  let placeholder = null
  if (showError) {
    placeholder = (
      <>
        <p style={hintStyle}>{t('Die Karte konnte nicht geladen werden.')}</p>
        {!loadError && <button onClick={reload} style={actionStyle}>{t('Erneut versuchen')}</button>}
      </>
    )
  } else if (!loading && count === 0) {
    placeholder = <p style={hintStyle}>{t('Noch kein Mitglied teilt seinen Standort.')}</p>
  }

  return (
    <div style={{ flexShrink: 0, padding: '12px 12px 4px' }}>
      <div data-no-swipe-back style={{
        position: 'relative', overflow: 'hidden', borderRadius: 16,
        height: placeholder ? 'auto' : INLINE_HEIGHT,
        background: 'var(--color-bg-secondary)', border: '1px solid var(--color-border)',
      }}>
        {placeholder
          ? <div style={{ padding: '22px 16px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>{placeholder}</div>
          : <div ref={inlineSlot} style={{ position: 'absolute', inset: 0 }} />}
        {hasMap && !expanded && controls}
      </div>

      {!placeholder && !loading && (
        <p style={{ ...hintStyle, textAlign: 'left', fontSize: 12.5, margin: '8px 4px 0' }}>{summary}</p>
      )}
      {isSelfMember && myProfile && !selfVisible && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, margin: '8px 4px 0' }}>
          <p style={{ ...hintStyle, textAlign: 'left', fontSize: 12.5 }}>{t('Du bist hier für andere nicht sichtbar.')}</p>
          <button onClick={() => setShowLocationSettings(true)} style={actionStyle}>{t('Standort einstellen')}</button>
        </div>
      )}

      {hasMap && createPortal(
        <GoogleMap
          mapContainerStyle={{ width: '100%', height: '100%' }}
          onLoad={setMap}
          onUnmount={() => setMap(null)}
          options={MAP_OPTIONS}
        >
          {ownLat != null && (
            <AdvancedMarker map={map} position={{ lat: ownLat, lng: ownLng }} zIndex={1}>
              <OwnPinContent user={myProfile} />
            </AdvancedMarker>
          )}
        </GoogleMap>,
        host
      )}

      {expanded && createPortal(
        <div role="dialog" aria-modal="true" aria-label={t('Mitglieder auf der Karte')} data-no-swipe-back style={{
          position: 'fixed', inset: 0, zIndex: 1000, display: 'flex', flexDirection: 'column',
          background: 'var(--color-bg)', paddingTop: 'env(safe-area-inset-top, 0px)',
        }}>
          <div style={{ flexShrink: 0, padding: '12px 16px', borderBottom: '1px solid var(--color-border)' }}>
            <p style={{ fontFamily: 'var(--font-ui)', fontSize: 16, fontWeight: 800, color: 'var(--color-text)', margin: 0 }}>{t('Mitglieder auf der Karte')}</p>
            <p style={{ ...hintStyle, textAlign: 'left', fontSize: 12.5, marginTop: 2 }}>{summary}</p>
          </div>
          <div style={{ flex: 1, minHeight: 0, position: 'relative' }}>
            <div ref={fullSlot} style={{ position: 'absolute', inset: 0 }} />
            {controls}
          </div>
        </div>,
        document.body
      )}

      {selectedUser && <UserPinSheet user={selectedUser} onClose={() => setSelectedUser(null)} />}
      {clusterItems && (
        <ClusterListSheet
          items={clusterItems}
          onClose={() => setClusterItems(null)}
          onSelect={item => { setClusterItems(null); setSelectedUser(item.data) }}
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
    </div>
  )
}

const hintStyle = {
  fontFamily: 'var(--font-ui)', fontSize: 14, lineHeight: 1.45, textAlign: 'center',
  color: 'var(--color-text-secondary)', margin: 0,
}
const actionStyle = {
  flexShrink: 0, padding: '7px 13px', borderRadius: 999, cursor: 'pointer',
  border: '1px solid var(--color-accent)', background: 'none', color: 'var(--color-accent-dark)',
  fontFamily: 'var(--font-ui)', fontSize: 12.5, fontWeight: 700,
}
const mapBtnStyle = {
  width: 40, height: 40, borderRadius: 12, padding: 0, cursor: 'pointer',
  background: 'var(--color-surface-blur)', border: '1px solid var(--color-border)',
  boxShadow: '0 2px 8px rgba(0,0,0,0.10)', color: 'var(--color-accent-dark)',
  display: 'flex', alignItems: 'center', justifyContent: 'center',
}
