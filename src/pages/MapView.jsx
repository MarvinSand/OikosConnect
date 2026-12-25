import { useState, useEffect, lazy, Suspense, useRef } from 'react'
import { Plus, ArrowLeft, ChevronDown,SlidersHorizontal, Layers, X, Link, Filter, MapPin, User, HandHeart, Pin, Wand2, Palette } from 'lucide-react' // eslint-disable-line no-unused-vars
import { useAuth } from '../hooks/useAuth'
import { useT } from '../i18n'
import { useOikosMaps } from '../hooks/useOikosMaps'
import { usePlaces } from '../hooks/usePlaces'
import { useSiblingsNetwork } from '../hooks/useSiblingsNetwork'
import { useSiblingsCommunities } from '../hooks/useSiblingsCommunities'
import SiblingsToggles, { loadSiblingsView, saveSiblingsView, siblingsMapTitle } from '../components/map/SiblingsToggles'
import { supabase } from '../lib/supabase'
import { useToast } from '../context/ToastContext'
import { useSearchParams, useNavigate } from 'react-router-dom'
import GuidedPrayerMode from '../components/prayer/GuidedPrayerMode'
import MapCanvas from '../components/map/MapCanvas'
import NewMapModal from '../components/map/NewMapModal'
import AddPersonModal from '../components/map/AddPersonModal'
const PersonDetailSheet = lazy(() => import('../components/map/PersonDetailSheet'))
import MapSettingsSheet from '../components/map/MapSettingsSheet'
import MapBackgroundSheet, { mapBackgroundStyle } from '../components/map/MapBackgroundSheet'
import OverlayPersonSheet from '../components/map/OverlayPersonSheet'
import OverlayMapPeopleSheet from '../components/map/OverlayMapPeopleSheet'
import MapPreviewSheet from '../components/map/MapPreviewSheet'
import OverlayPlaceSheet from '../components/map/OverlayPlaceSheet'
import PlaceDetailSheet, { AddPlaceSheet } from '../components/map/PlaceDetailSheet'
import WorldMapView from '../components/worldmap/WorldMapView'
import AnchoredMenu, { anchoredMenuItemStyle } from '../components/common/AnchoredMenu'
import { fanOutSecondary } from '../components/map/mapLayout'

// ─── Farb-Filter Panel ───────────────────────────────────────
const EMPTY_LIST = []

const COLOR_FILTER_OPTIONS = [
  { label: 'Grün', hex: '#66BB6A' },
  { label: 'Rot', hex: '#EF5350' },
  { label: 'Blau', hex: '#42A5F5' },
  { label: 'Orange', hex: '#FFA726' },
  { label: 'Gelb', hex: '#FFEE58' },
  { label: 'Lila', hex: '#AB47BC' },
  { label: 'Pink', hex: '#EC407A' },
  { label: 'Standard', hex: '#E8E4DC' },
]

function ColorFilterPanel({ hiddenColors, onToggle, onShowAll, onClose, top = 112 }) {
  const { t } = useT()
  const allVisible = hiddenColors.size === 0
  return (
    <div style={{
      position: 'absolute',
      top, right: 16,
      width: 200,
      backgroundColor: 'var(--color-white)',
      borderRadius: 16,
      boxShadow: '0 4px 20px rgba(0,0,0,0.15)',
      border: '1px solid var(--color-warm-3)',
      zIndex: 30,
      padding: '12px 14px',
    }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
        <p style={{ fontFamily: 'var(--font-ui)', fontSize: 13, fontWeight: 700, color: 'var(--color-text)', margin: 0 }}>
          {t('Nach Farbe filtern')}
        </p>
        <button onClick={onClose} style={{ border: 'none', background: 'none', cursor: 'pointer', padding: 2, color: 'var(--color-text-light)', display: 'flex' }}>
          <X size={15} />
        </button>
      </div>

      {/* Alle einblenden */}
      <label style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 0', borderBottom: '1px solid var(--color-warm-3)', marginBottom: 6, cursor: 'pointer' }}>
        <input
          type="checkbox"
          checked={allVisible}
          onChange={onShowAll}
          style={{ accentColor: 'var(--color-warm-1)', width: 15, height: 15, cursor: 'pointer', flexShrink: 0 }}
        />
        <span style={{ fontFamily: 'var(--font-ui)', fontSize: 13, fontWeight: 600, color: 'var(--color-text)' }}>
          {t('Alle einblenden')}
        </span>
      </label>

      {COLOR_FILTER_OPTIONS.map(c => {
        const isVisible = !hiddenColors.has(c.hex)
        return (
          <label key={c.hex} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '5px 0', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={isVisible}
              onChange={() => onToggle(c.hex)}
              style={{ accentColor: 'var(--color-warm-1)', width: 15, height: 15, cursor: 'pointer', flexShrink: 0 }}
            />
            <div style={{ width: 16, height: 16, borderRadius: '50%', backgroundColor: c.hex, border: '1.5px solid rgba(0,0,0,0.12)', flexShrink: 0 }} />
            <span style={{ fontFamily: 'var(--font-ui)', fontSize: 13, color: 'var(--color-text)' }}>
              {t(c.label)}
            </span>
          </label>
        )
      })}
    </div>
  )
}

// ─── Generationen-Ansicht Panel ───────────────────────────────
function GenerationenPanel({ persons, onUpdateOverlay, onClose, top = 112 }) {
  const { t } = useT()
  const [busyIds, setBusyIds] = useState(new Set())
  // { [personId]: { maps: [{id, name}], loading: bool } }
  const [personMaps, setPersonMaps] = useState({})

  // Pre-load maps for persons that are already enabled when panel opens
  useEffect(() => {
    persons.forEach(async (p) => {
      if (!p.overlay_map_ids?.length || !p.linked_user_id) return
      setPersonMaps(prev => ({ ...prev, [p.id]: { maps: [], loading: true } }))
      const { data } = await supabase
        .from('oikos_maps')
        .select('id, name')
        .eq('user_id', p.linked_user_id)
        .neq('visibility', 'private')
      setPersonMaps(prev => ({ ...prev, [p.id]: { maps: data || [], loading: false } }))
    })
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  async function loadMapsForPerson(person) {
    setPersonMaps(prev => ({ ...prev, [person.id]: { maps: prev[person.id]?.maps || [], loading: true } }))
    const { data } = await supabase
      .from('oikos_maps')
      .select('id, name')
      .eq('user_id', person.linked_user_id)
      .neq('visibility', 'private')
    const maps = data || []
    setPersonMaps(prev => ({ ...prev, [person.id]: { maps, loading: false } }))
    return maps
  }

  async function toggleOverlay(person) {
    const isOn = person.overlay_map_ids?.length > 0
    setBusyIds(prev => new Set([...prev, person.id]))
    if (isOn) {
      await onUpdateOverlay(person.id, {
        overlay_map_ids: [],
        overlay_show_christian: true,
        overlay_show_non_christian: true,
      })
    } else {
      const maps = personMaps[person.id]?.maps ?? await loadMapsForPerson(person)
      await onUpdateOverlay(person.id, {
        overlay_map_ids: maps.map(m => m.id),
        overlay_show_christian: true,
        overlay_show_non_christian: true,
      })
    }
    setBusyIds(prev => { const s = new Set(prev); s.delete(person.id); return s })
  }

  async function toggleMap(person, mapId) {
    const currentIds = person.overlay_map_ids || []
    const nextIds = currentIds.includes(mapId)
      ? currentIds.filter(id => id !== mapId)
      : [...currentIds, mapId]
    await onUpdateOverlay(person.id, {
      overlay_map_ids: nextIds,
      overlay_show_christian: true,
      overlay_show_non_christian: true,
    })
  }

  async function allOn() {
    for (const p of persons) {
      if (!p.overlay_map_ids?.length) {
        const maps = personMaps[p.id]?.maps ?? await loadMapsForPerson(p)
        await onUpdateOverlay(p.id, {
          overlay_map_ids: maps.map(m => m.id),
          overlay_show_christian: true,
          overlay_show_non_christian: true,
        })
      }
    }
  }

  async function allOff() {
    for (const p of persons) {
      if (p.overlay_map_ids?.length) {
        await onUpdateOverlay(p.id, {
          overlay_map_ids: [],
          overlay_show_christian: true,
          overlay_show_non_christian: true,
        })
      }
    }
  }

  return (
    <div style={{
      position: 'absolute',
      top, right: 16,
      width: 264,
      backgroundColor: 'var(--color-white)',
      borderRadius: 16,
      boxShadow: '0 4px 20px rgba(0,0,0,0.15)',
      border: '1px solid var(--color-warm-3)',
      zIndex: 30,
      padding: '12px 14px',
      maxHeight: 'calc(100% - 90px)',
      overflowY: 'auto',
    }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
        <p style={{ fontFamily: 'var(--font-ui)', fontSize: 13, fontWeight: 700, color: 'var(--color-text)', margin: 0 }}>
          {t('Generationen-Ansicht')}
        </p>
        <button onClick={onClose} style={{ border: 'none', background: 'none', cursor: 'pointer', padding: 2, color: 'var(--color-text-light)', display: 'flex' }}>
          <X size={15} />
        </button>
      </div>

      <div style={{ display: 'flex', gap: 6, marginBottom: 10 }}>
        <button onClick={allOn} style={{ flex: 1, padding: '5px 0', borderRadius: 8, border: '1px solid var(--color-warm-3)', background: 'none', fontFamily: 'var(--font-ui)', fontSize: 11, color: 'var(--color-warm-1)', cursor: 'pointer' }}>
          {t('Alle ein')}
        </button>
        <button onClick={allOff} style={{ flex: 1, padding: '5px 0', borderRadius: 8, border: '1px solid var(--color-warm-3)', background: 'none', fontFamily: 'var(--font-ui)', fontSize: 11, color: 'var(--color-text-muted)', cursor: 'pointer' }}>
          {t('Alle aus')}
        </button>
      </div>

      {persons.length === 0 && (
        <p style={{ fontFamily: 'var(--font-ui)', fontSize: 12, color: 'var(--color-text-light)', fontStyle: 'italic', textAlign: 'center', padding: '8px 0', margin: 0 }}>
          {t('Noch keine verknüpften Personen.')}
        </p>
      )}

      {persons.map(person => {
        const isOn = person.overlay_map_ids?.length > 0
        const maps = personMaps[person.id]?.maps || []
        const loadingMaps = personMaps[person.id]?.loading
        return (
          <div key={person.id} style={{ borderBottom: '1px solid var(--color-warm-3)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '7px 0' }}>
              <input
                type="checkbox"
                checked={isOn}
                onChange={() => !busyIds.has(person.id) && toggleOverlay(person)}
                style={{ accentColor: 'var(--color-warm-1)', width: 15, height: 15, cursor: 'pointer', flexShrink: 0 }}
              />
              <span style={{ fontFamily: 'var(--font-ui)', fontSize: 13, color: 'var(--color-text)', flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {person.name}
              </span>
            </div>
            {isOn && (
              <div style={{ paddingLeft: 23, paddingBottom: 6 }}>
                {loadingMaps ? (
                  <p style={{ fontFamily: 'var(--font-ui)', fontSize: 11, color: 'var(--color-text-muted)', margin: '2px 0' }}>…</p>
                ) : maps.length === 0 ? (
                  <p style={{ fontFamily: 'var(--font-ui)', fontSize: 11, color: 'var(--color-text-muted)', margin: '2px 0' }}>{t('Keine Maps verfügbar')}</p>
                ) : (
                  maps.map(map => (
                    <label key={map.id} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '3px 0', cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={person.overlay_map_ids?.includes(map.id) ?? false}
                        onChange={() => toggleMap(person, map.id)}
                        style={{ accentColor: 'var(--color-warm-1)', width: 13, height: 13, cursor: 'pointer', flexShrink: 0 }}
                      />
                      <span style={{ fontFamily: 'var(--font-ui)', fontSize: 11, color: 'var(--color-text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {map.name}
                      </span>
                    </label>
                  ))
                )}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}

export default function MapView({ hideWorldMapToggle = false, initialMapId = null } = {}) {
  const { t } = useT()
  const navigate = useNavigate()
  const { showToast } = useToast()
  const [activeTab, setActiveTab] = useState('oikos')
  const { user } = useAuth()
  const {
    maps, setMaps, activeMapId, setActiveMapId, activeMap,
    people, connections, overlayData, dataMapId, loading,
    createMap, updateMap, deleteMap, addPerson, setPersonSecondary, updatePerson, deletePerson,
    movePersonPosition, createConnection, deleteConnection, updateConnectionColor,
    linkAccount, unlinkAccount, updatePersonOverlay, reloadMap,
  } = useOikosMaps({ initialMapId })

  // Systemkarte „Meine Geschwister in Christus": Kanten + Freunde von Freunden
  const isSiblingsMap = activeMap?.kind === 'siblings'
  // Daten (Personen/Verbindungen) gehören wirklich zur aktiven Karte – sonst nichts mischen
  const dataReady = !!activeMap && dataMapId === activeMapId
  const [siblingsDepth, setSiblingsDepth] = useState(() => loadSiblingsView().depth)
  const [showSiblingEdges, setShowSiblingEdges] = useState(() => loadSiblingsView().showEdges)
  const [showSiblingCommunities, setShowSiblingCommunities] = useState(() => loadSiblingsView().showCommunities)
  const siblingsGraph = useSiblingsNetwork({ active: isSiblingsMap && dataReady, depth: siblingsDepth, people, showEdges: showSiblingEdges })
  const siblingsCommunities = useSiblingsCommunities({ active: isSiblingsMap && dataReady && showSiblingCommunities, people })

  useEffect(() => {
    saveSiblingsView({ depth: siblingsDepth, showEdges: showSiblingEdges, showCommunities: showSiblingCommunities })
  }, [siblingsDepth, showSiblingEdges, showSiblingCommunities])

  const { places: rawPlaces, placeConnections: rawPlaceConnections, dataMapId: placesMapId, createPlace, updatePlace, deletePlace, connectPerson: connectPlacePerson, disconnectPerson: disconnectPlacePerson, movePlacePosition } = usePlaces(activeMapId)
  // Orte nur zeigen, wenn sie zur aktiven Karte gehören
  const places = placesMapId === activeMapId ? rawPlaces : EMPTY_LIST
  const placeConnections = placesMapId === activeMapId ? rawPlaceConnections : EMPTY_LIST

  // Muss exakt der Formel entsprechen, mit der MapCanvas den eigenen Avatar
  // zeichnet (siehe handleCleanup) — sonst würde "um den Ort herum" relativ
  // zu einer anderen Mitte berechnet als der Avatar tatsächlich sitzt.
  function mapCenter() {
    const n = people.length
    const r = n === 0 ? 150 : Math.max(150, n * 18)
    return { x: r + 70, y: r + 70 }
  }

  // Neu mit einem Ort verbundene Personen sollen sofort sichtbar um ihn
  // herum stehen, statt irgendwo anders (z. B. im Haupt-Ring) hängen zu
  // bleiben — gleiches Fächer-Muster wie bei sekundären Personen um ihren
  // Elternknoten (fanOutSecondary), fächert links/rechts der Richtung vom
  // Ort weg vom Kartenzentrum auf. Mehrere Personen werden nacheinander
  // (nicht parallel) verbunden, damit jede den jeweils aktuellen Index
  // bekommt statt alle denselben (stale) Stand zu sehen.
  async function connectPeopleToPlace(placeId, personIds, context = null) {
    const place = places.find(pl => pl.id === placeId)
    const { x: cx, y: cy } = mapCenter()
    let idx = placeConnections.filter(c => c.place_id === placeId).length
    for (const personId of personIds) {
      await connectPlacePerson(placeId, personId, context)
      if (place) {
        const pos = fanOutSecondary({ x: place.pos_x, y: place.pos_y }, cx, cy, idx, 90)
        await movePersonPosition(personId, pos.x, pos.y)
      }
      idx++
    }
  }

  // "Aufräumen" für einen einzelnen Ort — alle verbundenen Personen
  // gleichmäßig im Kreis um ihn herum anordnen (der Ort selbst bleibt stehen).
  async function cleanupPlacePeople(placeId) {
    const place = places.find(pl => pl.id === placeId)
    if (!place) return
    const memberIds = placeConnections.filter(c => c.place_id === placeId).map(c => c.person_id)
    if (memberIds.length === 0) return
    const clusterRadius = memberIds.length <= 1 ? 0 : Math.max(60, memberIds.length * 16)
    await Promise.all(memberIds.map((personId, j) => {
      const angle = memberIds.length <= 1 ? -Math.PI / 2 : (j * 2 * Math.PI / memberIds.length) - Math.PI / 2
      const pos = memberIds.length <= 1
        ? { x: place.pos_x, y: place.pos_y - 90 }
        : { x: place.pos_x + clusterRadius * Math.cos(angle), y: place.pos_y + clusterRadius * Math.sin(angle) }
      return movePersonPosition(personId, pos.x, pos.y)
    }))
  }

  // "Aufräumen" für eine einzelne Person — alle direkt mit ihr verbundenen
  // Personen gleichmäßig im Kreis um sie herum anordnen.
  async function cleanupPersonConnections(personId) {
    const person = people.find(p => p.id === personId)
    if (!person) return
    const fallback = mapCenter()
    const basePos = { x: person.pos_x ?? fallback.x, y: person.pos_y ?? fallback.y }
    const memberIds = connections
      .filter(c => c.source_person_id === personId || c.target_person_id === personId)
      .map(c => c.source_person_id === personId ? c.target_person_id : c.source_person_id)
    if (memberIds.length === 0) return
    const clusterRadius = memberIds.length <= 1 ? 0 : Math.max(60, memberIds.length * 16)
    await Promise.all(memberIds.map((id, j) => {
      const angle = memberIds.length <= 1 ? -Math.PI / 2 : (j * 2 * Math.PI / memberIds.length) - Math.PI / 2
      const pos = memberIds.length <= 1
        ? { x: basePos.x, y: basePos.y - 90 }
        : { x: basePos.x + clusterRadius * Math.cos(angle), y: basePos.y + clusterRadius * Math.sin(angle) }
      return movePersonPosition(id, pos.x, pos.y)
    }))
  }

  // "Karte aufräumen": Orte wandern auf einen äußeren Ring, ihre verbundenen
  // Personen kreisen eng um ihren Ort statt lose im Haupt-Ring zu hängen;
  // unverbundene Personen bilden wie bisher den inneren Ring um die Mitte.
  async function handleCleanup() {
    const primary = people.filter(p => !p.is_secondary)
    const secondary = people.filter(p => p.is_secondary)

    const connectedIdsByPlace = {}
    placeConnections.forEach(c => {
      if (!primary.find(p => p.id === c.person_id)) return
      ;(connectedIdsByPlace[c.place_id] ||= []).push(c.person_id)
    })
    const placeConnectedIds = new Set(Object.values(connectedIdsByPlace).flat())
    const freePeople = primary.filter(p => !placeConnectedIds.has(p.id))
    const realPlaces = places.filter(pl => !pl.is_virtual)

    const { x: cx, y: cy } = mapCenter()

    const n = freePeople.length
    const innerRingRadius = n === 0 ? 150 : Math.max(150, n * 18)

    const posById = {}
    const personUpdates = []
    freePeople.forEach((p, i) => {
      const angle = (i * 2 * Math.PI / Math.max(n, 1)) - Math.PI / 2
      const pos = { x: cx + innerRingRadius * Math.cos(angle), y: cy + innerRingRadius * Math.sin(angle) }
      posById[p.id] = pos
      personUpdates.push({ id: p.id, ...pos })
    })

    const placeRingRadius = Math.max(innerRingRadius + 150, 300)
    const placeUpdates = realPlaces.map((pl, i) => {
      const angle = (i * 2 * Math.PI / Math.max(realPlaces.length, 1)) - Math.PI / 2
      return { id: pl.id, x: cx + placeRingRadius * Math.cos(angle), y: cy + placeRingRadius * Math.sin(angle), angle }
    })
    placeUpdates.forEach(({ id: placeId, x: px, y: py, angle }) => {
      const memberIds = connectedIdsByPlace[placeId] || []
      const clusterRadius = memberIds.length <= 1 ? 0 : Math.max(60, memberIds.length * 16)
      memberIds.forEach((personId, j) => {
        const memberAngle = memberIds.length <= 1 ? angle : (j * 2 * Math.PI / memberIds.length) - Math.PI / 2
        const pos = memberIds.length <= 1
          ? { x: px + 90 * Math.cos(angle), y: py + 90 * Math.sin(angle) }
          : { x: px + clusterRadius * Math.cos(memberAngle), y: py + clusterRadius * Math.sin(memberAngle) }
        posById[personId] = pos
        personUpdates.push({ id: personId, ...pos })
      })
    })

    const childCounts = {}
    secondary.forEach(p => {
      const conn = connections.find(c => c.source_person_id === p.id || c.target_person_id === p.id)
      const parentId = conn ? (conn.source_person_id === p.id ? conn.target_person_id : conn.source_person_id) : null
      const parentPos = parentId ? posById[parentId] : null
      if (!parentPos) return
      const idx = childCounts[parentId] ?? 0
      childCounts[parentId] = idx + 1
      const pos = fanOutSecondary(parentPos, cx, cy, idx)
      personUpdates.push({ id: p.id, ...pos })
    })

    await Promise.all([
      ...personUpdates.map(u => movePersonPosition(u.id, u.x, u.y)),
      ...placeUpdates.map(u => movePlacePosition(u.id, u.x, u.y)),
    ])
  }

  // Systemkarte: virtuelle Kanten, Gen-2/3-Overlay und Community-Knoten einmischen
  const canvasConnections = isSiblingsMap ? [...connections, ...siblingsGraph.connections] : connections
  const canvasOverlayData = isSiblingsMap ? [...siblingsGraph.overlayData, ...siblingsCommunities.overlayData] : overlayData
  const canvasPlaces = isSiblingsMap ? [...places, ...siblingsCommunities.virtualPlaces] : places
  const canvasPlaceConnections = isSiblingsMap ? [...placeConnections, ...siblingsCommunities.placeConnections] : placeConnections

  const [showMapMenu, setShowMapMenu] = useState(false)
  const [showNewMap, setShowNewMap] = useState(false)
  const [showAddPerson, setShowAddPerson] = useState(false)
  const addMenuBtnRef = useRef(null)
  const [showAddMenu, setShowAddMenu] = useState(false)
  const [showAddPlace, setShowAddPlace] = useState(false)
  const [showSettings, setShowSettings] = useState(false)
  const [showBackground, setShowBackground] = useState(false)
  const [showGenerationen, setShowGenerationen] = useState(false)
  const [showColorFilter, setShowColorFilter] = useState(false)
  const cleanupBtnRef = useRef(null)
  const [showCleanupConfirm, setShowCleanupConfirm] = useState(false)
  const [cleaningUp, setCleaningUp] = useState(false)
  const [resetOverlaySignal, setResetOverlaySignal] = useState(0)
  const [hiddenColors, setHiddenColors] = useState(new Set())
  const [connectionMode, setConnectionMode] = useState(false)
  const [selectedPerson, setSelectedPerson] = useState(null)
  const [selectedOverlayPerson, setSelectedOverlayPerson] = useState(null)
  const [previewTarget, setPreviewTarget] = useState(null) // { userId, initialMapId }
  const [expandedOverlayBoxKeys, setExpandedOverlayBoxKeys] = useState([])
  const [selectedOverlayBoxOd, setSelectedOverlayBoxOd] = useState(null)
  const [selectedOverlayPlace, setSelectedOverlayPlace] = useState(null)
  const [selectedPlace, setSelectedPlace] = useState(null)
  // linkedProfile cache: { [userId]: profile }
  const [linkedProfiles, setLinkedProfiles] = useState({})
  const [searchParams, setSearchParams] = useSearchParams()

  // Gebetsmodus für die Personen dieser Map
  const [mapPrayerItems, setMapPrayerItems] = useState(null)
  const [loadingPrayerMode, setLoadingPrayerMode] = useState(false)

  const userName = user?.user_metadata?.full_name || user?.email?.split('@')[0] || t('Du')

  async function startMapPrayerMode() {
    if (loadingPrayerMode) return
    const ids = people.map(p => p.id).filter(Boolean)
    if (ids.length === 0) { showToast(t('Diese Map hat noch keine Personen')); return }
    setLoadingPrayerMode(true)
    try {
      // Ohne Profil-Embed laden – ein nicht auflösbarer Join würde sonst die
      // ganze Abfrage scheitern lassen ("Keine offenen Gebete" trotz vorhandener).
      const { data, error } = await supabase
        .from('prayer_requests')
        .select('*')
        .in('person_id', ids)
        .eq('owner_id', user.id)
        .eq('is_answered', false)
        .order('created_at', { ascending: false })
      if (error) throw error
      // Name der betreffenden Person als Anzeige-Label anhängen.
      const nameById = Object.fromEntries(people.map(p => [p.id, p.name]))
      const items = (data || []).map(r => ({
        type: 'oikos',
        request: { ...r, profiles: { full_name: nameById[r.person_id] || t('Person') } },
        ampel: null,
      }))
      if (items.length === 0) { showToast(t('Keine offenen Gebete in dieser Map')); return }
      setMapPrayerItems(items)
    } catch {
      showToast(t('Fehler beim Laden'), 'error')
    } finally {
      setLoadingPrayerMode(false)
    }
  }

  // Load linked profiles whenever people changes
  useEffect(() => {
    const linkedIds = people
      .filter(p => p.linked_user_id)
      .map(p => p.linked_user_id)
      .filter(id => !linkedProfiles[id])

    if (linkedIds.length === 0) return

    supabase
      .from('profiles')
      .select('id, full_name, username, avatar_url, bio_text, bio, city, country, church_name, show_bio, show_city, show_church, has_location')
      .in('id', linkedIds)
      .then(({ data }) => {
        if (!data) return
        setLinkedProfiles(prev => {
          const next = { ...prev }
          data.forEach(profile => { next[profile.id] = profile })
          return next
        })
      })
  }, [people])

  // Deep-link: ?openPerson=PERSON_ID → open that person's sheet
  useEffect(() => {
    const personId = searchParams.get('openPerson')
    if (!personId || !people.length) return
    const person = people.find(p => p.id === personId)
    if (person) {
      setSelectedPerson(person)
      // Remove the param so refreshing doesn't re-open
      setSearchParams(prev => { prev.delete('openPerson'); return prev }, { replace: true })
    }
  }, [searchParams, people])

  // Keep selectedPerson in sync with people state (e.g. after updates)
  useEffect(() => {
    if (!selectedPerson) return
    const updated = people.find(p => p.id === selectedPerson.id)
    if (updated) setSelectedPerson(updated)
  }, [people])

  const selectedLinkedProfile = selectedPerson?.linked_user_id
    ? linkedProfiles[selectedPerson.linked_user_id] || null
    : null

  // Ohne Oikos/Weltkarte-Umschalter (eigene Map aus dem Profil) sitzt die Leiste
  // ganz oben – sonst bleibt über ihr 46 px Leerraum. Alles darunter rückt mit.
  const barTop = hideWorldMapToggle ? 8 : 54
  const shiftUp = 54 - barTop

  if (loading) {
    return (
      <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', backgroundColor: 'var(--color-bg)' }}>
        <div style={{ width: 32, height: 32, borderRadius: '50%', border: '3px solid var(--color-warm-3)', borderTopColor: 'var(--color-warm-1)', animation: 'spin 0.8s linear infinite' }} />
        <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
      </div>
    )
  }

  return (
    <div className="h-full flex flex-col bg-bg relative overflow-hidden" style={{ overscrollBehavior: 'none' }}>

      {/* Tab Toggle (only shown when not embedded inside Home) */}
      {!hideWorldMapToggle && (
        <>
          <div style={{ position: 'absolute', top: 10, left: '50%', transform: 'translateX(-50%)', zIndex: 50, display: 'flex', background: 'var(--color-bg)', borderRadius: 12, padding: 3, border: '1px solid var(--color-border)' }}>
            <button
              onClick={() => setActiveTab('oikos')}
              style={{ padding: '7px 14px', borderRadius: 9, border: 'none', background: activeTab === 'oikos' ? 'var(--color-accent)' : 'transparent', color: activeTab === 'oikos' ? 'var(--color-on-accent)' : 'var(--color-text-secondary)', fontSize: 13, fontWeight: activeTab === 'oikos' ? 600 : 500, cursor: 'pointer', whiteSpace: 'nowrap' }}
            >
              {t('Mein OIKOS')}
            </button>
            <button
              onClick={() => setActiveTab('world')}
              style={{ padding: '7px 14px', borderRadius: 9, border: 'none', background: activeTab === 'world' ? 'var(--color-accent)' : 'transparent', color: activeTab === 'world' ? 'var(--color-on-accent)' : 'var(--color-text-secondary)', fontSize: 13, fontWeight: activeTab === 'world' ? 600 : 500, cursor: 'pointer', whiteSpace: 'nowrap' }}
            >
              {t('Weltkarte')}
            </button>
          </div>

          {activeTab === 'world' && (
            <div style={{ position: 'absolute', inset: 0, paddingTop: 0, zIndex: 10 }}>
              <WorldMapView onNavigateToProfile={() => navigate('/profile')} />
            </div>
          )}
        </>
      )}

      {/* Header Island (OIKOS mode only) */}
      <div className="tour-map-header absolute left-4 right-4 md:left-1/2 md:-translate-x-1/2 md:right-auto md:w-[calc(100%-2rem)] md:max-w-2xl bg-surface border border-warm-3 px-4 py-2.5 flex items-center justify-between z-30 shadow-glass rounded-2xl" style={{ top: barTop, display: activeTab === 'oikos' ? undefined : 'none' }}>
        {/* Eigene Map (aus dem Profil geöffnet): klarer Zurück-Pfeil zum Profil */}
        {hideWorldMapToggle && (
          <button
            onClick={() => {
              // Direkt geöffnet (kein Verlauf, z. B. Deep-Link) → Profil statt App verlassen
              if (window.history.state?.idx > 0) navigate(-1)
              else navigate('/profile')
            }}
            aria-label={t('Zurück zum Profil')}
            className="tour-map-back shrink-0 -ml-1.5 mr-1 w-9 h-9 flex items-center justify-center rounded-full border-none bg-accent-light text-dark cursor-pointer active:scale-95 transition-transform"
          >
            <ArrowLeft size={20} strokeWidth={2.5} />
          </button>
        )}
        <button
          onClick={() => setShowMapMenu(!showMapMenu)}
          className="flex items-center gap-2 border-none bg-transparent cursor-pointer text-[16px] font-semibold text-dark rounded-lg min-w-0 flex-1 mr-2 text-left hover:opacity-80 transition-opacity"
        >
          <span className="overflow-hidden text-ellipsis whitespace-nowrap">
            {siblingsMapTitle(activeMap)}
          </span>
          <ChevronDown size={18} className="text-dark-muted shrink-0" />
        </button>

        {activeMap && isSiblingsMap && (
          <div className="flex gap-1 items-center shrink-0">
            <button
              onClick={() => setShowColorFilter(v => !v)}
              title={t('Nach Farbe filtern')}
              className={`p-1 rounded-full transition-colors flex items-center ${showColorFilter || hiddenColors.size > 0 ? 'text-warm-1 bg-accent-light' : 'text-dark-muted hover:bg-black/5'}`}
            >
              <Filter size={18} />
            </button>
          </div>
        )}
        {activeMap && !isSiblingsMap && (
          <div className="flex gap-1 items-center shrink-0">
            <button
              onClick={() => setConnectionMode(v => !v)}
              title={t('Verbindungsmodus')}
              className={`p-1 rounded-full transition-colors flex items-center ${connectionMode ? 'text-warm-1 bg-accent-light' : 'text-dark-muted hover:bg-black/5'}`}
            >
              <Link size={18} />
            </button>
            <button
              onClick={() => setShowColorFilter(v => !v)}
              title={t('Nach Farbe filtern')}
              className={`p-1 rounded-full transition-colors flex items-center ${showColorFilter || hiddenColors.size > 0 ? 'text-warm-1 bg-accent-light' : 'text-dark-muted hover:bg-black/5'}`}
            >
              <Filter size={18} />
            </button>
            <button
              onClick={() => setShowGenerationen(v => !v)}
              title={t('Generationen-Ansicht')}
              className={`p-1 rounded-full transition-colors flex items-center ${showGenerationen ? 'text-warm-1 bg-accent-light' : 'text-dark-muted hover:bg-black/5'}`}
            >
              <Layers size={18} />
            </button>
            <button
              ref={cleanupBtnRef}
              onClick={() => setShowCleanupConfirm(v => !v)}
              title={t('Karte aufräumen')}
              className="p-1 rounded-full transition-colors flex items-center text-dark-muted hover:bg-black/5"
            >
              <Wand2 size={18} />
            </button>
            {showCleanupConfirm && (
              <AnchoredMenu anchorRef={cleanupBtnRef} onClose={() => setShowCleanupConfirm(false)} minWidth={240}>
                <div style={{ padding: '12px 14px 10px' }}>
                  <p style={{ fontFamily: 'var(--font-ui)', fontSize: 13, color: 'var(--color-text)', lineHeight: 1.5, margin: '0 0 10px' }}>
                    {t('Alle Personen wieder sauber im Kreis anordnen? Manuell verschobene Positionen gehen dabei verloren.')}
                  </p>
                  <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                    <button
                      onClick={() => setShowCleanupConfirm(false)}
                      style={{ padding: '6px 12px', borderRadius: 8, border: 'none', background: 'none', fontFamily: 'var(--font-ui)', fontSize: 13, color: 'var(--color-text-muted)', cursor: 'pointer' }}
                    >
                      {t('Abbrechen')}
                    </button>
                    <button
                      disabled={cleaningUp}
                      onClick={async () => {
                        setCleaningUp(true)
                        await handleCleanup()
                        setCleaningUp(false)
                        setShowCleanupConfirm(false)
                        setResetOverlaySignal(s => s + 1)
                        setExpandedOverlayBoxKeys([])
                        setSelectedOverlayBoxOd(null)
                      }}
                      style={{ padding: '6px 12px', borderRadius: 8, border: 'none', background: 'var(--color-accent)', fontFamily: 'var(--font-ui)', fontSize: 13, fontWeight: 600, color: 'var(--color-on-accent)', cursor: cleaningUp ? 'default' : 'pointer', opacity: cleaningUp ? 0.7 : 1 }}
                    >
                      {cleaningUp ? t('Räume auf…') : t('Ja, aufräumen')}
                    </button>
                  </div>
                </div>
              </AnchoredMenu>
            )}
            <div>
              <button
                ref={addMenuBtnRef}
                onClick={() => setShowAddMenu(v => !v)}
                aria-label={t('Hinzufügen')}
                className="flex items-center gap-1 bg-accent hover:opacity-90 text-[color:var(--color-on-accent)] border-none rounded-xl px-3 py-1.5 text-[13px] font-medium cursor-pointer shrink-0 shadow-sm transition-all active:scale-95"
              >
                {/* Text erst ab ~420px: auf iPhone-Breite (390–402px) schob er
                    die Leiste sonst über den rechten Bildschirmrand hinaus. */}
                <Plus size={15} /> <span className="hidden min-[420px]:inline">{t('Hinzufügen')}</span>
              </button>
              {showAddMenu && (
                <AnchoredMenu anchorRef={addMenuBtnRef} onClose={() => setShowAddMenu(false)} minWidth={160}>
                  <button
                    onClick={() => { setShowAddMenu(false); setShowAddPerson(true) }}
                    style={anchoredMenuItemStyle}
                  >
                    <User size={14} className="text-warm-1" /> {t('Person hinzufügen')}
                  </button>
                  <button
                    onClick={() => { setShowAddMenu(false); setShowAddPlace(true) }}
                    style={anchoredMenuItemStyle}
                  >
                    <MapPin size={14} className="text-warm-1" /> {t('Ort hinzufügen')}
                  </button>
                </AnchoredMenu>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Gebetsmodus-Button (babyblau, unter der Menübar) */}
      {/* Im Verbindungsmodus ausgeblendet – er lag sonst über dem „Aktiv"-Hinweis */}
      {activeTab === 'oikos' && activeMap && !connectionMode && (
        <button
          onClick={startMapPrayerMode}
          disabled={loadingPrayerMode}
          aria-label={t('Gebetsmodus starten')}
          className="absolute left-1/2 -translate-x-1/2 z-20 flex items-center gap-1.5 rounded-full border-none px-4 py-2 text-[13px] font-semibold cursor-pointer shadow-md transition-all active:scale-95 disabled:opacity-60"
          style={{ top: 114 - shiftUp, backgroundColor: 'var(--color-accent)', color: 'var(--color-on-accent)' }}
        >
          <HandHeart size={16} /> {loadingPrayerMode ? t('Lädt…') : t('Gebetsmodus')}
        </button>
      )}

      {/* Ansicht der Systemkarte: unten, nicht über den Personen */}
      {activeTab === 'oikos' && isSiblingsMap && dataReady && (
        <SiblingsToggles
          depth={siblingsDepth} onDepth={setSiblingsDepth}
          showEdges={showSiblingEdges} onShowEdges={setShowSiblingEdges}
          showCommunities={showSiblingCommunities} onShowCommunities={setShowSiblingCommunities}
          friendCount={people.length}
          furtherCount={siblingsGraph.overlayData.reduce((n, g) => n + (g.persons?.length || 0), 0)}
          communityCount={siblingsCommunities.communityTotal}
          loadingMore={siblingsGraph.loadingMore}
        />
      )}

      {/* Dropdown-Menü für Map-Auswahl */}
      {showMapMenu && activeTab === 'oikos' && (
        <>
          <div onClick={() => setShowMapMenu(false)} style={{ position: 'fixed', inset: 0, zIndex: 10 }} />
          <div style={{ top: 110 - shiftUp }} className="absolute left-4 right-4 md:left-1/2 md:-translate-x-1/2 md:right-auto md:w-[calc(100%-2rem)] md:max-w-2xl bg-paper rounded-2xl z-30 shadow-glass border border-warm-3 overflow-hidden">
            {maps.map((m) => (
              <button
                key={m.id}
                onClick={() => { setActiveMapId(m.id); setShowMapMenu(false) }}
                style={{
                  display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                  width: '100%', textAlign: 'left',
                  padding: '13px 16px',
                  border: 'none',
                  background: m.id === activeMapId ? 'var(--color-warm-4)' : 'transparent',
                  fontFamily: 'var(--font-ui)', fontSize: 15,
                  color: m.id === activeMapId ? 'var(--color-warm-1)' : 'var(--color-text)',
                  fontWeight: m.id === activeMapId ? 600 : 400,
                  cursor: 'pointer',
                }}
              >
                <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  {m.kind === 'siblings' && <Pin size={13} aria-label={t('Angepinnt')} />}
                  {siblingsMapTitle(m, m.name)}
                </span>
                {m.is_public && (
                  <span style={{ fontSize: 11, color: 'var(--color-text-light)' }}>{t('öffentlich')}</span>
                )}
              </button>
            ))}
              <div className="border border-warm-3 border-t-0 bg-warm-4 flex">
                {!isSiblingsMap && (<>
                <button
                  onClick={() => { setShowMapMenu(false); setShowSettings(true) }}
                  className="flex-1 py-3 border-none bg-transparent hover:bg-black/5 text-[13px] text-dark-muted font-medium cursor-pointer transition-colors flex items-center justify-center gap-1.5"
                >
                  <SlidersHorizontal size={13} /> {t('Einstellungen')}
                </button>
                <div className="w-[1px] bg-warm-3" />
                </>)}
                {activeMap && isSiblingsMap && (<>
                <button
                  onClick={() => { setShowMapMenu(false); setShowBackground(true) }}
                  className="flex-1 py-3 border-none bg-transparent hover:bg-black/5 text-[13px] text-dark-muted font-medium cursor-pointer transition-colors flex items-center justify-center gap-1.5"
                >
                  <Palette size={13} /> {t('Hintergrund')}
                </button>
                <div className="w-[1px] bg-warm-3" />
                </>)}
                <button
                  onClick={() => { setShowMapMenu(false); setShowNewMap(true) }}
                  className="flex-1 py-3 border-none bg-transparent hover:bg-black/5 text-[13px] text-warm-1 font-semibold cursor-pointer transition-colors flex items-center justify-center gap-1.5"
                >
                  <Plus size={14} /> {t('Neue Map')}
                </button>
              </div>
          </div>
        </>
      )}

      {/* Canvas (OIKOS mode only) */}
      <div style={{ flex: 1, minHeight: 0, display: activeTab === 'oikos' ? 'flex' : 'none', alignItems: 'center', justifyContent: 'center', padding: 8, overflow: 'hidden', position: 'relative', touchAction: 'none', overscrollBehavior: 'none', ...mapBackgroundStyle(activeMap) }}>
        {!activeMap ? (
          <div style={{ textAlign: 'center', padding: 32 }}>
            <p style={{ fontFamily: 'var(--font-ui)', fontSize: 17, color: 'var(--color-text-muted)', fontStyle: 'italic', marginBottom: 24, lineHeight: 1.6 }}>
              {t('Du hast noch keine Oikos Map.')}
            </p>
            <button
              onClick={() => setShowNewMap(true)}
              style={{
                backgroundColor: 'var(--color-accent)', color: 'var(--color-on-accent)',
                border: 'none', borderRadius: 14, padding: '14px 32px',
                fontFamily: 'var(--font-ui)', fontSize: 16, fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              {t('Erste Map erstellen')}
            </button>
          </div>
        ) : (
          !dataReady ? (
            <div style={{ width: 32, height: 32, borderRadius: '50%', border: '3px solid var(--color-warm-3)', borderTopColor: 'var(--color-warm-1)', animation: 'spin 0.8s linear infinite' }}>
              <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
            </div>
          ) : (
          <>
            <MapCanvas
              key={activeMapId}
              bannerTop={114 - shiftUp}
              userName={userName}
              centerName={activeMap?.center_name}
              centerColor={activeMap?.center_color}
              people={people}
              connections={canvasConnections}
              overlayData={canvasOverlayData}
              places={canvasPlaces}
              placeConnections={canvasPlaceConnections}
              onPersonClick={setSelectedPerson}
              onPersonMoved={(personId, x, y) => movePersonPosition(personId, x, y)}
              onCreateConnection={(sourceId, targetId, label) => createConnection(sourceId, targetId, label)}
              onOverlayPersonClick={(op) => (
                op.is_virtual ? navigate(`/user/${op.user_id}`) : setSelectedOverlayPerson(op)
              )}
              onOverlayPlaceClick={setSelectedOverlayPlace}
              connectionMode={connectionMode && !isSiblingsMap}
              onConnectionColorChange={updateConnectionColor}
              onDeleteConnection={deleteConnection}
              onAddConnectedPerson={async (name, connectedToPersonId) => {
                const newPerson = await addPerson(name, true)
                await createConnection(newPerson.id, connectedToPersonId, null)
                return newPerson
              }}
              onCenterLineColorChange={(personId, color) => updatePerson(personId, { center_line_color: color })}
              onPlaceClick={(pl) => (pl.is_virtual ? navigate(`/community/${pl.community_id}`) : setSelectedPlace(pl))}
              onPlaceMoved={movePlacePosition}
              onConnectPlacePerson={(placeId, personId) => connectPeopleToPlace(placeId, [personId])}
              onDisconnectPlacePerson={disconnectPlacePerson}
              hiddenColors={hiddenColors}
              ownerDisconnectedIds={new Set(people.filter(p => p.owner_disconnected).map(p => p.id))}
              resetOverlaySignal={resetOverlaySignal}
              onPreviewPersonMap={userId => setPreviewTarget({ userId, initialMapId: null })}
              expandedOverlayBoxKeys={expandedOverlayBoxKeys}
              onToggleOverlayBoxExpanded={key => setExpandedOverlayBoxKeys(prev => (
                prev.includes(key) ? prev.filter(k => k !== key) : [...prev, key]
              ))}
              onOverlayBoxClick={setSelectedOverlayBoxOd}
            />
            {showColorFilter && (
              <ColorFilterPanel
                top={112 - shiftUp}
                hiddenColors={hiddenColors}
                onToggle={(hex) => setHiddenColors(prev => {
                  const next = new Set(prev)
                  if (next.has(hex)) next.delete(hex)
                  else next.add(hex)
                  return next
                })}
                onShowAll={() => setHiddenColors(new Set())}
                onClose={() => setShowColorFilter(false)}
              />
            )}
            {showGenerationen && (
              <GenerationenPanel
                top={112 - shiftUp}
                persons={people.filter(p => p.linked_user_id)}
                onUpdateOverlay={updatePersonOverlay}
                onClose={() => setShowGenerationen(false)}
              />
            )}
          </>
          )
        )}
      </div>

      {/* Modals & Sheets */}
      {showNewMap && (
        <NewMapModal onClose={() => setShowNewMap(false)} onCreate={createMap} />
      )}
      {showBackground && activeMap && (
        <MapBackgroundSheet map={activeMap} updateMap={updateMap} onClose={() => setShowBackground(false)} />
      )}
      {showSettings && activeMap && (
        <MapSettingsSheet map={activeMap} updateMap={updateMap} deleteMap={deleteMap} onClose={() => setShowSettings(false)} />
      )}
      {showAddPerson && (
        <AddPersonModal
          onClose={() => setShowAddPerson(false)}
          people={people}
          places={places}
          onAdd={async (name, target) => {
            if (!target || target.type === 'me') return addPerson(name)
            const p = await addPerson(name, true, { owner_disconnected: true })
            if (target.type === 'place') await connectPeopleToPlace(target.id, [p.id])
            if (target.type === 'person') await createConnection(p.id, target.id)
            return p
          }}
        />
      )}
      {selectedOverlayPerson && (() => {
        const od = overlayData.find(od => (od.persons || []).some(p => p.id === selectedOverlayPerson.id))
        return (
          <OverlayPersonSheet
            person={selectedOverlayPerson}
            onClose={() => setSelectedOverlayPerson(null)}
            hostConnections={connections}
            hostPeople={people}
            hostOverlayData={overlayData}
            mapName={od?.mapName}
          />
        )
      })()}
      {selectedOverlayBoxOd && (() => {
        const key = selectedOverlayBoxOd.overlayMapId
          ? `${selectedOverlayBoxOd.parentPersonId}::${selectedOverlayBoxOd.overlayMapId}`
          : selectedOverlayBoxOd.parentPersonId
        return (
          <OverlayMapPeopleSheet
            od={selectedOverlayBoxOd}
            isExpanded={expandedOverlayBoxKeys.includes(key)}
            onToggleExpanded={() => setExpandedOverlayBoxKeys(prev => (
              prev.includes(key) ? prev.filter(k => k !== key) : [...prev, key]
            ))}
            onClose={() => setSelectedOverlayBoxOd(null)}
            onSelectPerson={person => { setSelectedOverlayBoxOd(null); setSelectedOverlayPerson(person) }}
          />
        )
      })()}
      {selectedOverlayPlace && (() => {
        const od = overlayData.find(od => (od.places || []).some(pl => pl.id === selectedOverlayPlace.id))
        const connectedPersonNames = (od?.placeConnections || [])
          .filter(c => c.place_id === selectedOverlayPlace.id)
          .map(c => od.persons.find(p => p.id === c.person_id)?.name)
          .filter(Boolean)
        return (
          <OverlayPlaceSheet
            place={selectedOverlayPlace}
            onClose={() => setSelectedOverlayPlace(null)}
            connectedPersonNames={connectedPersonNames}
            mapName={od?.mapName}
          />
        )
      })()}
      {selectedPerson && (
        <Suspense fallback={null}><PersonDetailSheet
          person={selectedPerson}
          onClose={() => setSelectedPerson(null)}
          onUpdate={(updates) => updatePerson(selectedPerson.id, updates)}
          onDelete={() => { deletePerson(selectedPerson.id); setSelectedPerson(null) }}
          connections={connections}
          people={people}
          overlayData={overlayData}
          mapOwnerName={userName}
          ownerDisconnected={selectedPerson.owner_disconnected ?? false}
          onOwnerDisconnect={() => updatePerson(selectedPerson.id, { owner_disconnected: true })}
          onDeleteConnection={deleteConnection}
          onCreateConnection={createConnection}
          onUpdateConnectionColor={updateConnectionColor}
          onAddConnectedPerson={async (name, connectedToPersonId) => {
            const newPerson = await addPerson(name, true)
            await createConnection(newPerson.id, connectedToPersonId, null)
            return newPerson
          }}
          onSetSecondary={(id, val) => setPersonSecondary(id, val)}
          linkedProfile={selectedLinkedProfile}
          onLinkAccount={(personId, profileId) => {
            linkAccount(personId, profileId)
            supabase
              .from('profiles')
              .select('id, full_name, username, avatar_url, bio_text, bio, city, country, church_name, show_bio, show_city, show_church, has_location')
              .eq('id', profileId)
              .single()
              .then(({ data }) => {
                if (data) setLinkedProfiles(prev => ({ ...prev, [data.id]: data }))
              })
          }}
          onUnlinkAccount={unlinkAccount}
          onUpdateOverlay={updatePersonOverlay}
          placeConnections={placeConnections}
          places={places}
          onDisconnectFromPlace={disconnectPlacePerson}
          onCleanup={cleanupPersonConnections}
        /></Suspense>
      )}
      {selectedPlace && (
        <PlaceDetailSheet
          place={selectedPlace}
          people={people}
          placeConnections={placeConnections}
          onClose={() => setSelectedPlace(null)}
          onUpdate={updatePlace}
          onDelete={(id) => { deletePlace(id); setSelectedPlace(null) }}
          onConnectPeople={connectPeopleToPlace}
          onDisconnectPerson={disconnectPlacePerson}
          onAddPersonToPlace={async (placeId, name) => {
            const p = await addPerson(name, true, { owner_disconnected: true })
            await connectPeopleToPlace(placeId, [p.id])
            return p
          }}
          onCleanup={cleanupPlacePeople}
        />
      )}
      {showAddPlace && (
        <AddPlaceSheet
          onClose={() => setShowAddPlace(false)}
          onCreate={async (opts) => {
            const pl = await createPlace({ ...opts, posX: 0, posY: 0 })
            if (pl) setSelectedPlace(pl)
          }}
        />
      )}
      {previewTarget && (
        <MapPreviewSheet userId={previewTarget.userId} initialMapId={previewTarget.initialMapId} onClose={() => setPreviewTarget(null)} />
      )}

      {/* Gebetsmodus für die Personen dieser Map */}
      {mapPrayerItems && (
        <GuidedPrayerMode
          items={mapPrayerItems}
          onClose={() => setMapPrayerItems(null)}
        />
      )}
    </div>
  )
}
