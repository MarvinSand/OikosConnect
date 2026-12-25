import { useState, useRef, useEffect, useMemo } from 'react'
import { isDark } from './MapBackgroundSheet'
import { User, X } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useT } from '../../i18n'
import { relaxLayout, findFreeSpot, fanOutSecondary, overlayDiscRadius, buildRigidShape, placeRigidShape } from './mapLayout'

const CONN_COLORS = [
  { label: 'Standard', hex: '#C8BFB0' },
  { label: 'Grün', hex: '#66BB6A' },
  { label: 'Rot', hex: '#EF5350' },
  { label: 'Blau', hex: '#42A5F5' },
  { label: 'Orange', hex: '#FFA726' },
  { label: 'Gelb', hex: '#FFEE58' },
  { label: 'Lila', hex: '#AB47BC' },
  { label: 'Pink', hex: '#EC407A' },
]

// Standardfarben der Linien folgen dem Theme (--map-line-* in index.css).
// '#C8BFB0' (Standard-Farbpunkt der Verbindungen) und '#8A7060' (Standard-
// farbe jedes Ortes) stehen oft explizit in der DB und zählen daher wie
// "keine Farbe"; selbst gewählte Farben bleiben unverändert.
const connLineColor = c => (!c || c === '#C8BFB0') ? 'var(--map-line-conn)' : c
const placeLineColor = c => (!c || c === '#8A7060') ? 'var(--map-line-place)' : c

// Debounce helper
function debounce(fn, delay) {
  let timer = null
  return function (...args) {
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => { fn(...args); timer = null }, delay)
  }
}

// Stable default for array props — a fresh [] default would get a new
// identity on every render and re-trigger every effect that depends on it
const EMPTY_ARR = []

export default function MapCanvas({
  userName,
  centerName = null,
  centerColor = null,
  people,
  connections = EMPTY_ARR,
  overlayData = EMPTY_ARR,
  places = EMPTY_ARR,
  placeConnections = EMPTY_ARR,
  onPersonClick,
  onPersonMoved,
  onCreateConnection,
  onOverlayPersonClick,
  onOverlayPlaceClick,
  onConnectionColorChange,
  onDeleteConnection,
  onAddConnectedPerson,
  onCenterLineColorChange,
  onPlaceClick,
  onPlaceMoved,
  onConnectPlacePerson,
  onDisconnectPlacePerson,
  readOnly = false,
  connectionMode = false,
  bannerTop = 114,
  hiddenColors,
  ownerDisconnectedIds = new Set(),
  resetOverlaySignal,
  onPreviewPersonMap,
  expandedOverlayBoxKeys = EMPTY_ARR,
  onOverlayBoxClick,
}) {
  const { t } = useT()
  const navigate = useNavigate()
  const n = people.length
  const ringRadius = n === 0 ? 150 : Math.max(150, n * 18)
  const pad = 70
  const vbSize = ringRadius * 2 + pad * 2
  const cx = vbSize / 2
  const cy = vbSize / 2
  const userR = 48
  const personR = 38
  // Radius, mit dem ein Eigene-Map-Kästchen gegenüber ANDEREM Inhalt
  // (anderen Kästchen, Personen, Orten) Abstand hält — größer als die reine
  // Kästchen-Hälfte-Diagonale (100x48 ≈ 55px), damit mehrere Kästchen
  // sichtbar getrennt wirken statt aneinanderzukleben. Getrennt von
  // `centerR` weiter unten, das steuert, wie eng die EIGENEN Mitglieder um
  // das Kästchen fächern dürfen — unverändert.
  const boxFootprintR = 75
  // Basis-Abstand eines Eigene-Map-Kästchens zu seiner eigenen Elternperson —
  // das Kästchen ist bewusst von der Hindernisvermeidung gegenüber dem
  // EIGENEN Elternteil ausgenommen (siehe resolveOverlayBoxAnchor), diese
  // Distanz ist daher die einzige Stellschraube für den Abstand zwischen
  // einem eingeblendeten Kästchen und der eigenen Karte. Dieselbe Basis wird
  // an drei Stellen gebraucht (Radius-Reservierung der Elternperson,
  // Fächer-Anker des Kästchens, Auto-Fit-Zoom-Schätzung für zugeklappte
  // Kästchen) — ein gemeinsamer Wert verhindert, dass sie auseinanderlaufen.
  const boxFanBaseDist = 220
  // Mindest-Luft zwischen einem Kästchen bzw. einer eingeblendeten Map und
  // jedem fremden Inhalt — vom Nutzer per Hand demonstrierter Abstand.
  const groupGap = 150

  // Local positions state (initialized/updated from people prop)
  const [positions, setPositions] = useState({})
  // Overlay person positions (local only, not persisted to DB)
  const [overlayPositions, setOverlayPositions] = useState({})
  // Eigene-Map-Kästchen: frei verschiebbar (lokal, nicht persistiert).
  const [overlayBoxPositions, setOverlayBoxPositions] = useState({})
  // Ob ein Kästchen aufgeklappt ist (Personen auf der Karte sichtbar) wird
  // vom Elternteil gesteuert — der Schalter dafür sitzt im neuen
  // OverlayMapPeopleSheet, das außerhalb von MapCanvas gerendert wird
  // (gleiches Muster wie selectedOverlayPerson/previewTarget).
  const expandedOverlayBoxes = useMemo(() => new Set(expandedOverlayBoxKeys), [expandedOverlayBoxKeys])
  // Beim Einblenden immer automatisch frei platzieren — eine alte, im
  // zugeklappten Zustand gezogene Position würde die Map sonst wieder auf
  // die eigene Karte legen. Während des Renderns (nicht im Effekt), damit
  // der Auto-Zoom beim Aufklappen schon die neue Position sieht.
  const [prevExpandedOverlayBoxes, setPrevExpandedOverlayBoxes] = useState(expandedOverlayBoxes)
  if (prevExpandedOverlayBoxes !== expandedOverlayBoxes) {
    setPrevExpandedOverlayBoxes(expandedOverlayBoxes)
    const stale = [...expandedOverlayBoxes].filter(k => !prevExpandedOverlayBoxes.has(k) && k in overlayBoxPositions)
    if (stale.length > 0) {
      const next = { ...overlayBoxPositions }
      stale.forEach(k => { delete next[k] })
      setOverlayBoxPositions(next)
    }
  }
  // "Karte aufräumen" löscht auch lokal verschobene Overlay-Personen, damit
  // sie wieder im sauberen Kreis um ihren Elternknoten landen
  useEffect(() => {
    if (resetOverlaySignal) { setOverlayPositions({}); setOverlayBoxPositions({}) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetOverlaySignal])
  // Dragging state
  const [dragging, setDragging] = useState(null)
  // Mirrors `dragging` for effects that must read it without depending on
  // it (depending on it would re-run them on every drag-move frame)
  const draggingRef = useRef(null)
  draggingRef.current = dragging
  // Connection mode selection state
  const [firstSelected, setFirstSelected] = useState(null) // stores an ID
  const [firstSelectedType, setFirstSelectedType] = useState(null) // 'person' | 'place'
  // Label modal for new connection
  const [labelModal, setLabelModal] = useState(null) // { sourceId, targetId } or null
  const [labelInput, setLabelInput] = useState('')
  // "Already connected" remove modal
  const [removeModal, setRemoveModal] = useState(null) // { conn } | null
  // Add person from connection mode
  const [addPersonModal, setAddPersonModal] = useState(null) // { connectedToId } | null
  const [addPersonName, setAddPersonName] = useState('')
  const [addingPersonBusy, setAddingPersonBusy] = useState(false)
  // Connection color picker: { conn, x, y } | null
  const [connColorPicker, setConnColorPicker] = useState(null)
  // Draft color while picker is open (not yet saved)
  const [connPickerDraft, setConnPickerDraft] = useState('#C8BFB0')
  // Local connection color overrides (confirmed saves)
  const [connColors, setConnColors] = useState({})
  // Center-line color picker: { personId?, placeId?, x, y } | null
  const [centerLinePicker, setCenterLinePicker] = useState(null)
  const [centerLinePickerDraft, setCenterLinePickerDraft] = useState('#C8BFB0')
  const [centerLineColors, setCenterLineColors] = useState({})
  // Separate color overrides for place center lines
  const [placeCenterLineColors, setPlaceCenterLineColors] = useState({})
  // Place-connection (person↔place) color picker
  const [placeConnColorPicker, setPlaceConnColorPicker] = useState(null) // { conn, x, y } | null
  const [placeConnPickerDraft, setPlaceConnPickerDraft] = useState('#8A7060')
  const [placeConnColors, setPlaceConnColors] = useState({})

  // Place positions (local, synced from props)
  const [placePositions, setPlacePositions] = useState({})
  const debouncedPlaceMoveRef = useRef(null)

  useEffect(() => {
    setPlacePositions(prev => {
      const next = { ...prev }
      let changed = false
      const virtualPlaces = places.filter(q => q.is_virtual)
      // Der Ring-Radius für Community-Knoten war bisher fest (ringRadius+110),
      // egal wie viele Mitglieder eine Community hat — bei großen Communities
      // (z. B. 35 Mitglieder → bRingRadius 630) reichte der feste Abstand
      // zwischen den Ring-Ankern nicht aus, ihre aufgefächerten Mitglieder
      // blieben dann trotz Hindernisvermeidung teils überlappt, weil für
      // beide Scheiben schlicht nicht genug Platz zwischen den Ankern war.
      // Fix: Ring-Radius wächst mit der größten sichtbaren Community mit —
      // gibt ALLEN Community-Ankern mehr Bogenlänge (= mehr Abstand)
      // zueinander, wenn irgendeine von ihnen viel Platz braucht.
      const maxCommunityBRingRadius = virtualPlaces.reduce((max, pl) => {
        const od = overlayData.find(o => o.parentPersonId === pl.id)
        if (!od) return max
        const bCount = od.personCount ?? od.persons.length
        const bRingRadius = bCount === 0 ? 150 : Math.max(150, bCount * 18)
        return Math.max(max, bRingRadius)
      }, 150)
      const communityRingRadius = ringRadius + 110 + Math.max(0, maxCommunityBRingRadius - 150)
      places.forEach(pl => {
        if (!(pl.id in next)) {
          if (pl.is_virtual && pl.pos_x == null) {
            // Community-Knoten: gleichmäßig auf einem Ring außerhalb der Personen
            const a = (virtualPlaces.indexOf(pl) * 2 * Math.PI / Math.max(virtualPlaces.length, 1)) - Math.PI / 2 + Math.PI / 6
            next[pl.id] = { x: cx + communityRingRadius * Math.cos(a), y: cy + communityRingRadius * Math.sin(a) }
          } else {
            next[pl.id] = { x: pl.pos_x ?? cx, y: pl.pos_y ?? cy }
          }
          changed = true
        } else if (!pl.is_virtual && pl.pos_x != null && pl.pos_y != null) {
          // Extern geänderte Position (z. B. "Karte aufräumen") sofort
          // übernehmen, statt erst nach einem Reload — außer der Ort wird
          // gerade selbst gezogen.
          const isDraggingThis = draggingRef.current?.id === pl.id && draggingRef.current?.isPlace
          const cur = next[pl.id]
          if (!isDraggingThis && (cur.x !== pl.pos_x || cur.y !== pl.pos_y)) {
            next[pl.id] = { x: pl.pos_x, y: pl.pos_y }
            changed = true
          }
        }
      })
      Object.keys(next).forEach(id => {
        if (!places.find(pl => pl.id === id)) { delete next[id]; changed = true }
      })
      return changed ? next : prev
    })
  }, [places, cx, cy, ringRadius, overlayData])

  useEffect(() => {
    debouncedPlaceMoveRef.current = debounce((placeId, x, y) => {
      if (String(placeId).startsWith('c:')) return // virtuelle Community-Knoten: nur lokal
      onPlaceMoved?.(placeId, x, y)
    }, 800)
  }, [onPlaceMoved])

  // Zoom + pan
  const [zoom, setZoom] = useState(1)
  const [viewOrigin, setViewOrigin] = useState({ x: 0, y: 0 })
  const [panning, setPanning] = useState(null) // { startClientX, startClientY, startOriginX, startOriginY }
  const pinchRef = useRef(null) // { dist, svgMidX, svgMidY, zoom, originX, originY }

  const svgRef = useRef(null)
  const debouncedMoveRef = useRef(null)
  // Guards against persisting a freshly computed spot twice (effect re-runs,
  // StrictMode double-invoke) before the people prop reflects the new pos_x
  const persistedIdsRef = useRef(new Set())

  // Sync positions from people prop for newly added people
  useEffect(() => {
    const newlyPlaced = []
    const next = { ...positions }
    let changed = false

    // Positionen, die extern geändert wurden (z. B. per "Aufräumen"-Button
    // oder beim Verbinden mit einem Ort), sofort übernehmen statt erst nach
    // einem Reload — nur nicht für die Person, die gerade selbst gezogen
    // wird, sonst würde ihr Drag unterbrochen.
    function syncIfExternallyMoved(p) {
      const isDraggingThis = draggingRef.current?.id === p.id && !draggingRef.current?.overlayKey && !draggingRef.current?.isPlace
      if (isDraggingThis || p.pos_x == null || p.pos_y == null) return false
      const cur = next[p.id]
      if (cur && (cur.x !== p.pos_x || cur.y !== p.pos_y)) {
        next[p.id] = { x: p.pos_x, y: p.pos_y }
        return true
      }
      return false
    }

    // First pass: 1st generation people — stored position or a free ring spot
    people.forEach((p) => {
      if (p.is_secondary) return
      if (p.id in next) {
        if (syncIfExternallyMoved(p)) changed = true
        return
      }
      if (p.pos_x != null && p.pos_y != null) {
        next[p.id] = { x: p.pos_x, y: p.pos_y }
      } else {
        const existing = people.filter(q => q.id !== p.id && next[q.id]).map(q => next[q.id])
        next[p.id] = findFreeSpot(existing, cx, cy, ringRadius, personR)
        newlyPlaced.push({ id: p.id, ...next[p.id] })
      }
      changed = true
    })

    // Second pass: 2nd generation people — fan out behind their parent
    people.forEach((p) => {
      if (!p.is_secondary) return
      if (p.id in next) {
        if (syncIfExternallyMoved(p)) changed = true
        return
      }
      // Respect manually dragged position
      if (p.pos_x != null && p.pos_y != null) {
        next[p.id] = { x: p.pos_x, y: p.pos_y }
        changed = true
        return
      }
      // Find connected parent — skip if connection not yet loaded (re-runs when connections change)
      const conn = connections.find(c =>
        c.source_person_id === p.id || c.target_person_id === p.id
      )
      if (!conn) return
      const parentId = conn.source_person_id === p.id ? conn.target_person_id : conn.source_person_id
      const parentPos = next[parentId]
      if (!parentPos) return
      // Count secondary siblings of the same parent already placed, so
      // multiple children fan out instead of stacking on the same point
      const siblingCount = people.filter(q => {
        if (q.id === p.id || !q.is_secondary || !(q.id in next)) return false
        return connections.some(c =>
          (c.source_person_id === q.id && c.target_person_id === parentId) ||
          (c.target_person_id === q.id && c.source_person_id === parentId)
        )
      }).length
      next[p.id] = fanOutSecondary(parentPos, cx, cy, siblingCount)
      newlyPlaced.push({ id: p.id, ...next[p.id] })
      changed = true
    })

    // Remove positions for deleted people
    Object.keys(next).forEach(id => {
      if (!people.find(p => p.id === id)) { delete next[id]; changed = true }
    })

    if (changed) setPositions(next)

    // Persist computed spots right away so reloads show the same layout.
    // Direct call, NOT via debouncedMoveRef — the debounce holds a single
    // shared timer, so multiple calls within 800ms would cancel each other.
    if (!readOnly && onPersonMoved) {
      newlyPlaced.forEach(({ id, x, y }) => {
        if (persistedIdsRef.current.has(id)) return
        persistedIdsRef.current.add(id)
        onPersonMoved(id, x, y)
      })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [people, connections, cx, cy, ringRadius])

  // Drop stale overlay drag offsets when an overlay is toggled off
  useEffect(() => {
    setOverlayPositions(prev => {
      const active = new Set(overlayData.map(od => od.parentPersonId))
      const keys = Object.keys(prev)
      const keep = keys.filter(k => active.has(k.split('__')[0]))
      if (keep.length === keys.length) return prev
      return Object.fromEntries(keep.map(k => [k, prev[k]]))
    })
  }, [overlayData])

  // Reset selection when connection mode turns off; show banner when it turns on
  const [showActiveBanner, setShowActiveBanner] = useState(false)
  useEffect(() => {
    if (!connectionMode) {
      setFirstSelected(null)
      setLabelModal(null)
      setLabelInput('')
      setShowActiveBanner(false)
      setAddPersonModal(null)
      setAddPersonName('')
    } else {
      setShowActiveBanner(true)
      const t = setTimeout(() => setShowActiveBanner(false), 2200)
      return () => clearTimeout(t)
    }
  }, [connectionMode])

  // Setup debounced save
  useEffect(() => {
    debouncedMoveRef.current = debounce((personId, x, y) => {
      onPersonMoved?.(personId, x, y)
    }, 800)
  }, [onPersonMoved])

  function getDefaultPos(index, total, centerX, centerY, radius) {
    const angle = (index * 2 * Math.PI / Math.max(total, 1)) - Math.PI / 2
    return {
      x: centerX + radius * Math.cos(angle),
      y: centerY + radius * Math.sin(angle),
    }
  }

  // Derived display layout: raw positions + overlay push-out + collision
  // relaxation. Purely visual — `positions` stays the persisted source of
  // truth, so hiding an overlay returns nodes to their original spots.
  // Effective radius per primary person — a parent with an active overlay
  // occupies its whole overlay disc, so other primary people (via `layout`'s
  // own relaxLayout) and overlay groups (via `overlayLayout`'s `obstacles`)
  // keep clear of it. Extracted into its own memo so both consumers share
  // the exact same computation instead of duplicating it.
  const personRadii = useMemo(() => {
    const radii = {}
    people.forEach(p => { radii[p.id] = personR })

    // Mehrere gleichzeitig eingeblendete Maps derselben Person fächern sich
    // um ihren Knoten herum auf (siehe getOverlayGroupMeta), statt sich zu
    // überlappen — die Push-out-Distanz muss deshalb über ALLE Einträge
    // desselben Elternteils aggregiert werden (max), nicht den letzten
    // gewinnen lassen.
    const parentGroups = {}
    overlayData.forEach(od => { (parentGroups[od.parentPersonId] ||= []).push(od) })
    // Eigene-Map-Overlays (od.overlayMapId gesetzt) werden als kompaktes
    // Kästchen dargestellt statt als explodierte Personenliste — dafür reicht
    // ein kleiner, fester Abstand unabhängig von der Personenzahl der Map.
    // Geschwister-/Community-Overlays (kein overlayMapId) bleiben wie bisher.
    const boxGroups = {}
    overlayData.forEach(od => { if (od.overlayMapId) (boxGroups[od.parentPersonId] ||= []).push(od) })
    overlayData.forEach(od => {
      const parent = people.find(p => p.id === od.parentPersonId)
      if (!parent) return
      if (od.overlayMapId) {
        if (!od.showChristian && !od.showNonChristian) return
        const n = boxGroups[od.parentPersonId].length
        const dist = n <= 1 ? boxFanBaseDist : Math.max(boxFanBaseDist, n * 26)
        radii[parent.id] = Math.max(radii[parent.id] ?? personR, dist + 50)
        return
      }
      const visible = od.persons.filter(op =>
        (op.is_christian && od.showChristian) || (!op.is_christian && od.showNonChristian)
      )
      if (visible.length === 0) return
      const bCount = od.personCount ?? od.persons.length
      const bRingRadius = bCount === 0 ? 150 : Math.max(150, bCount * 18)
      const bVbSize = bRingRadius * 2 + 140
      const discR = overlayDiscRadius(visible, bVbSize / 2, bVbSize / 2, bRingRadius, personR)
      const fanDist = parentGroups[od.parentPersonId].length > 1 ? bRingRadius + 70 : 0
      radii[parent.id] = Math.max(radii[parent.id] ?? personR, fanDist + discR)
    })
    return radii
  }, [people, overlayData])

  const layout = useMemo(() => {
    const base = {}
    people.forEach((p, i) => {
      base[p.id] = positions[p.id] || getDefaultPos(i, people.length, cx, cy, ringRadius)
    })

    // Push overlay parents outward (keeping their angle) so their overlay
    // disc(s) clear the center node — unless the user is dragging that parent
    Object.keys(personRadii).forEach(parentId => {
      if (personRadii[parentId] === personR) return
      const parent = people.find(p => p.id === parentId)
      if (!parent) return
      const isDraggingParent = dragging?.id === parent.id && !dragging?.overlayKey && !dragging?.isPlace
      if (isDraggingParent) return
      const pos = base[parent.id]
      let dx = pos.x - cx
      let dy = pos.y - cy
      let d = Math.sqrt(dx * dx + dy * dy)
      if (d < 1) { dx = 0; dy = -1; d = 1 }
      const required = userR + personRadii[parentId] + 24
      if (d < required) {
        base[parent.id] = { x: cx + (dx / d) * required, y: cy + (dy / d) * required }
      }
    })

    const nodes = people.map(p => ({
      id: p.id,
      r: personRadii[p.id],
      fixed: dragging?.id === p.id && !dragging?.overlayKey && !dragging?.isPlace,
    }))
    // Personen sollen möglichst nicht auf fremden Linien landen (best-effort,
    // siehe relaxLayout) — Verbindungen zwischen Personen, aber auch die
    // Zentrum→Ort- und Ort→Person-Linien. Orte/Zentrum selbst bewegen sich
    // dabei nicht (extraPositions), sie dienen nur als Linien-Endpunkte.
    const edges = connections.map(c => ({ a: c.source_person_id, b: c.target_person_id }))
    const extraPositions = { __center__: { x: cx, y: cy } }
    places.forEach(pl => {
      const pp = placePositions[pl.id]
      if (!pp) return
      extraPositions[pl.id] = pp
      edges.push({ a: '__center__', b: pl.id })
    })
    placeConnections.forEach(c => {
      if (extraPositions[c.place_id]) edges.push({ a: c.place_id, b: c.person_id })
    })
    return relaxLayout(base, nodes, { cx, cy, centerR: userR, edges, extraPositions })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [positions, people, overlayData, dragging, cx, cy, ringRadius, connections, places, placeConnections, placePositions, personRadii])

  function getPos(person, index) {
    if (layout[person.id]) return layout[person.id]
    return getDefaultPos(index, people.length, cx, cy, ringRadius)
  }

  // Start-Positionen der mit einem Ort verbundenen Personen beim Beginn
  // eines Ort-Drags — zieht man den Ort, wandern sie im selben Kreis mit,
  // statt am alten Fleck zurückzubleiben.
  function getConnectedPeopleStart(placeId) {
    return placeConnections
      .filter(c => c.place_id === placeId)
      .map(c => {
        const idx = people.findIndex(p => p.id === c.person_id)
        if (idx === -1) return null
        const pos = getPos(people[idx], idx)
        return { id: c.person_id, x: pos.x, y: pos.y }
      })
      .filter(Boolean)
  }

  // Elternposition eines Overlays: Person (Freund) oder Ort/Community-Knoten
  function getParentPos(parentId) {
    const idx = people.findIndex(p => p.id === parentId)
    if (idx !== -1) return getPos(people[idx], idx)
    return placePositions[parentId] || null
  }

  // Auto-fit the view when overlays are toggled: a pushed-out overlay group
  // can lie outside the initial viewBox, so zoom out to keep everything visible.
  // Der Inhalt dieses Blocks wurde nach overlayLayout verschoben (siehe dort),
  // da er jetzt dessen hindernis-bewusste Kästchen-Positionen (boxAnchors)
  // liest — contentRadiusRef bleibt hier, da es schon ab hier referenziert wird.
  const contentRadiusRef = useRef(vbSize / 2)
  const overlayCount = overlayData.length
  const virtualPlaceCount = places.filter(q => q.is_virtual).length
  // Eigene-Map-Kästchen können auf-/zugeklappt werden, ohne dass sich
  // overlayCount ändert — der Schlüssel muss daher mit in die Abhängigkeiten,
  // sonst zoomt/schwenkt die Karte nicht neu, wenn ein Kästchen aufklappt.
  const expandedOverlayBoxesKey = [...expandedOverlayBoxes].sort().join(',')
  useEffect(() => {
    if (overlayCount > 0 || virtualPlaceCount > 0) {
      // placePositions wird erst nach diesem Effekt gesetzt → Ring der Community-Knoten direkt einrechnen
      const r = Math.max(contentRadiusRef.current, virtualPlaceCount > 0 ? ringRadius + 110 + 80 + pad / 2 : 0)
      const newZoom = Math.min(1, vbSize / (2 * r))
      setZoom(newZoom)
      setViewOrigin({ x: cx - r, y: cy - r })
    } else {
      setZoom(1)
      setViewOrigin({ x: 0, y: 0 })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [overlayCount, virtualPlaceCount, expandedOverlayBoxesKey])

  // Overlay helpers
  function overlayKey(parentId, personId) {
    return `${parentId}__${personId}`
  }

  // Identifiziert einen Overlay-"Slot" eindeutig über (Elternperson, Map) —
  // eine Person kann mehrere eigene Maps gleichzeitig eingeblendet haben.
  function overlayGroupKey(od) {
    return od.overlayMapId ? `${od.parentPersonId}::${od.overlayMapId}` : od.parentPersonId
  }

  // Mehrere gleichzeitig eingeblendete Maps derselben Person dürfen sich
  // nicht exakt überlappen (unmöglich zu unterscheiden) — jede bekommt einen
  // eigenen Anker-Punkt, der vom echten Elternknoten aus in eine eigene
  // Richtung versetzt ist ("Fächer"). Bei nur einer Map bleibt der Anker
  // exakt auf dem Elternknoten (unverändertes Verhalten).
  function getOverlayGroupMeta(parentPos, od) {
    const siblings = overlayData.filter(o => o.parentPersonId === od.parentPersonId)
    const n = siblings.length
    const idx = Math.max(0, siblings.indexOf(od))
    const bCount = od.personCount ?? od.persons.length
    const bRingRadius = bCount === 0 ? 150 : Math.max(150, bCount * 18)
    const angle = n > 1 ? (idx * 2 * Math.PI / n) - Math.PI / 2 : -Math.PI / 2
    const fanDist = n > 1 ? bRingRadius + 70 : 0
    const anchor = { x: parentPos.x + fanDist * Math.cos(angle), y: parentPos.y + fanDist * Math.sin(angle) }
    return { anchor, bRingRadius }
  }

  // Anker für ein Eigene-Map-Overlay-Kästchen: mehrere gleichzeitig gezeigte
  // Maps derselben Person fächern sich in einem festen, kleinen Radius ring-
  // förmig auf (nicht nur "weg vom Zentrum" wie bei der explodierten Ansicht,
  // da ein Kästchen klein ist und mehrere Kästchen gut rundherum passen).
  // Kästchen liegen "hinter" ihrer Elternperson (radial weg von der Mitte);
  // mehrere Kästchen derselben Person fächern sich um diese Richtung auf.
  function getOverlayBoxPlacement(parentPos, od) {
    const siblings = overlayData
      .filter(o => o.parentPersonId === od.parentPersonId && o.overlayMapId)
      .map(overlayGroupKey)
      .sort()
    const n = siblings.length
    const idx = Math.max(0, siblings.indexOf(overlayGroupKey(od)))
    const dx = parentPos.x - cx
    const dy = parentPos.y - cy
    const radial = Math.hypot(dx, dy) < 1 ? -Math.PI / 2 : Math.atan2(dy, dx)
    const angle = radial + (idx - (n - 1) / 2) * (Math.PI / 3)
    const dist = n <= 1 ? boxFanBaseDist : Math.max(boxFanBaseDist, n * 26)
    return { angle, dist }
  }

  function getOverlayBoxAnchor(parentPos, od) {
    const { angle, dist } = getOverlayBoxPlacement(parentPos, od)
    return { x: parentPos.x + dist * Math.cos(angle), y: parentPos.y + dist * Math.sin(angle) }
  }

  // Tatsächliche Position eines Kästchens: manuell verschoben (lokal) oder
  // der berechnete Fächer-Anker.
  function getOverlayBoxPos(od, parentPos) {
    const key = overlayGroupKey(od)
    if (overlayBoxPositions[key]) return overlayBoxPositions[key]
    return getOverlayBoxAnchor(parentPos, od)
  }

  // Hindernis-bewusste Position eines Kästchens: eine manuell gezogene
  // Position hat immer Vorrang (auch während des Ziehens, siehe
  // handleMouseMove/-TouchMove — overlayBoxPositions[key] wird dort schon
  // live beim Ziehen gesetzt), sonst die erste freie Stelle auf dem Weg
  // nach außen hinter der Elternperson.
  function resolveOverlayBoxAnchor(od, parentPos, obstacles) {
    const key = overlayGroupKey(od)
    if (overlayBoxPositions[key]) return overlayBoxPositions[key]
    // Gerichtete Suche statt iterativem Wegdrücken — Letzteres pendelte bei
    // vielen Hindernissen und blieb teils mitten auf Personen stehen.
    const { angle, dist } = getOverlayBoxPlacement(parentPos, od)
    const boxShape = { circles: [{ x: 0, y: 0, r: boxFootprintR }], D: boxFootprintR }
    return placeRigidShape(boxShape, parentPos, angle, obstacles, { gap: groupGap, minDist: dist })
  }

  function getOverlayPos(parentId, person, parentPos, brotherCx, brotherCy, bRingRadius, allOverlayPersons) {
    const key = overlayKey(parentId, person.id)
    // Stored drag offsets are relative to the parent, so overlay children
    // follow when the parent gets pushed or dragged
    if (overlayPositions[key]) {
      return { x: parentPos.x + overlayPositions[key].x, y: parentPos.y + overlayPositions[key].y }
    }
    // Use saved position from brother's map, translated so brother's center → parentPos
    if (person.pos_x != null && person.pos_y != null) {
      return {
        x: parentPos.x + (person.pos_x - brotherCx),
        y: parentPos.y + (person.pos_y - brotherCy),
      }
    }
    // Replicate brother's default layout using his ring radius and ordering
    const brotherIdx = allOverlayPersons.findIndex(op => op.id === person.id)
    const brotherTotal = allOverlayPersons.length
    const angle = (brotherIdx * 2 * Math.PI / Math.max(brotherTotal, 1)) - Math.PI / 2
    return {
      x: parentPos.x + bRingRadius * Math.cos(angle),
      y: parentPos.y + bRingRadius * Math.sin(angle),
    }
  }

  // Overlay-Geschwister dürfen sich — genau wie die eigenen Personen — nicht
  // überlappen: getOverlayPos liefert nur die "rohe" (übersetzte/gespeicherte)
  // Position; hier wird sie wie bei den eigenen Personen per relaxLayout
  // pro Overlay-Gruppe aufgelöst, inkl. während des Ziehens.
  //
  // Jede Gruppe (Eigene-Map-Kästchen, Freund-von-Freund-Netzwerk, Community)
  // bekam bisher einen komplett isolierten relaxLayout-Aufruf, der nichts von
  // anderen Gruppen oder den primären Personen weiß (außer dem einen
  // gemeinsamen Anker-Punkt) — bei mehreren gleichzeitig aktiven Gruppen
  // überlappten sich deren Kreise beliebig. Fix: eine wachsende Liste
  // bereits belegter Kreise wird durch alle Gruppen in fester, sortierter
  // Reihenfolge durchgereicht, sodass jede Gruppe auch die primären Personen,
  // alle Orte UND alle vorher verarbeiteten Gruppen als Hindernisse kennt.
  // Aufgeklappte Kästchen: die eingeblendete Map wird als STARRE Form um den
  // Ursprung aufgebaut (nur ihre eigenen Konstanten) und danach als Ganzes
  // verschoben — einzelne Mitglieder zwischen fremde Personen zu drücken
  // klappt bei großen Maps nicht. Unabhängig von `layout`, damit Ziehen
  // anderer Personen die Form nicht jedes Mal neu berechnet.
  const overlayShapes = useMemo(() => {
    const shapes = {}
    overlayData.forEach(od => {
      if (!od.overlayMapId) return
      const key = overlayGroupKey(od)
      if (!expandedOverlayBoxes.has(key)) return
      const bCount = od.personCount ?? od.persons.length
      const bRingRadius = bCount === 0 ? 150 : Math.max(150, bCount * 18)
      const bVbSize = bRingRadius * 2 + 140
      const brotherCx = bVbSize / 2
      const brotherCy = bVbSize / 2
      const origin = { x: 0, y: 0 }
      const visible = od.persons.filter(op =>
        (op.is_christian && od.showChristian) || (!op.is_christian && od.showNonChristian)
      )
      const base = {}
      visible.forEach(op => {
        base[op.id] = getOverlayPos(od.parentPersonId, op, origin, brotherCx, brotherCy, bRingRadius, od.persons)
      })
      const nodes = visible.map(op => ({ id: op.id, r: personR, fixed: false }))
      const edges = (od.connections || []).map(c => ({ a: c.source_person_id, b: c.target_person_id }))
      const extraPositions = { __parent__: origin }
      const placeCircles = []
      ;(od.places || []).forEach(pl => {
        const pos = { x: (pl.pos_x ?? brotherCx) - brotherCx, y: (pl.pos_y ?? brotherCy) - brotherCy }
        extraPositions[pl.id] = pos
        placeCircles.push({ x: pos.x, y: pos.y, r: 48 })
        edges.push({ a: '__parent__', b: pl.id })
      })
      ;(od.placeConnections || []).forEach(c => {
        if (extraPositions[c.place_id]) edges.push({ a: c.place_id, b: c.person_id })
      })
      shapes[key] = buildRigidShape(base, nodes, {
        centerR: 58, boxR: boxFootprintR, gap: 12, edges, extraPositions, placeCircles,
      })
    })
    return shapes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [overlayData, overlayPositions, expandedOverlayBoxes])

  const overlayLayout = useMemo(() => {
    const result = {}
    // Hindernis-bewusst aufgelöste Kästchen-Positionen (manuell verschoben
    // oder von Hindernissen weggedrückt) — damit Rendering, Auto-Fit-Zoom und
    // Drag-Start alle dieselbe Position sehen statt sie unabhängig
    // voneinander neu zu berechnen.
    const boxAnchors = {}

    // Primäre Personen (mit ihrem echten effektiven Radius) und alle Orte
    // (inkl. virtueller Community-Knoten) sind von Anfang an "belegt" — sie
    // bewegen sich hier nicht, dienen aber als Hindernisse für Overlay-
    // Gruppen. `id` bleibt dran, damit eine Gruppe ihren EIGENEN Elternknoten
    // aus ihrer eigenen Hindernisliste herausfiltern kann — der ist über
    // centerPos/centerR schon korrekt berücksichtigt, ein zweiter Eintrag mit
    // dem (ggf. viel größeren) personRadii-Wert würde die eigenen Mitglieder
    // unnötig weit nach außen drücken.
    const baseObstacles = []
    people.forEach(p => {
      const pos = layout[p.id]
      if (pos) baseObstacles.push({ id: p.id, x: pos.x, y: pos.y, r: personRadii[p.id] ?? personR })
    })
    places.forEach(pl => {
      const pos = placePositions[pl.id]
      if (pos) baseObstacles.push({ id: pl.id, x: pos.x, y: pos.y, r: 48 })
    })

    // Deterministische Reihenfolge statt Array-Reihenfolge von overlayData —
    // sonst würde sich beim Ziehen (oder bei jedem Neuladen) zufällig ändern,
    // welche Gruppe welche andere als Hindernis sieht, und das Layout würde
    // zwischen Renders hin- und herspringen.
    // Fest verankerte Gruppen zuerst, die beweglichsten (automatisch
    // platzierte, eingeblendete Maps) zuletzt — die weichen dann allem aus.
    const groupRank = od => {
      if (!od.overlayMapId) return 0
      const key = overlayGroupKey(od)
      if (!expandedOverlayBoxes.has(key)) return 1
      return overlayBoxPositions[key] ? 2 : 3
    }
    const sortedOverlayData = [...overlayData].sort((a, b) => {
      const ra = groupRank(a)
      const rb = groupRank(b)
      if (ra !== rb) return ra - rb
      const ka = overlayGroupKey(a)
      const kb = overlayGroupKey(b)
      return ka < kb ? -1 : ka > kb ? 1 : 0
    })

    // Die eigene Karte als Scheibe um die Mitte: eine eingeblendete Map muss
    // KOMPLETT außerhalb davon liegen ("nach hinten gezogen"), sonst rutschen
    // ihre Personen in Lücken zwischen die eigenen.
    let ownMapR = userR
    people.forEach(p => {
      const pos = layout[p.id]
      if (pos) ownMapR = Math.max(ownMapR, Math.hypot(pos.x - cx, pos.y - cy) + personR)
    })
    places.forEach(pl => {
      const pos = placePositions[pl.id]
      if (pos && !pl.is_virtual) ownMapR = Math.max(ownMapR, Math.hypot(pos.x - cx, pos.y - cy) + 48)
    })
    // Für eingeblendete Maps zählen die echten Kreise — der aufgeblähte
    // personRadii-Wert reserviert nur Platz für ein zugeklapptes Kästchen.
    const rigidBaseObstacles = [{ id: '__center__', x: cx, y: cy, r: userR }]
    people.forEach(p => {
      const pos = layout[p.id]
      if (pos) rigidBaseObstacles.push({ id: p.id, x: pos.x, y: pos.y, r: personR })
    })
    places.forEach(pl => {
      const pos = placePositions[pl.id]
      if (pos) rigidBaseObstacles.push({ id: pl.id, x: pos.x, y: pos.y, r: 48 })
    })

    // Von vorherigen Gruppen bereits aufgelöste Kreise — wächst mit jeder
    // verarbeiteten Gruppe.
    const groupObstacles = []

    sortedOverlayData.forEach(od => {
      const parentPos = getParentPos(od.parentPersonId)
      if (!parentPos) return
      const isBox = !!od.overlayMapId
      const shape = isBox ? overlayShapes[overlayGroupKey(od)] : null
      if (shape) {
        const key = overlayGroupKey(od)
        let anchor = overlayBoxPositions[key]
        if (!anchor) {
          const expandedSiblings = overlayData
            .filter(o => o.parentPersonId === od.parentPersonId && o.overlayMapId && expandedOverlayBoxes.has(overlayGroupKey(o)))
            .map(overlayGroupKey)
            .sort()
          const n = expandedSiblings.length
          const idx = Math.max(0, expandedSiblings.indexOf(key))
          const dx = parentPos.x - cx
          const dy = parentPos.y - cy
          const baseAngle = Math.hypot(dx, dy) < 1 ? -Math.PI / 2 : Math.atan2(dy, dx)
          const angle = baseAngle + (idx - (n - 1) / 2) * (Math.PI / 6)
          anchor = placeRigidShape(shape, { x: cx, y: cy }, angle, [...rigidBaseObstacles, ...groupObstacles], {
            gap: groupGap,
            minDist: ownMapR + shape.D + groupGap,
          })
        }
        boxAnchors[key] = anchor
        const members = {}
        Object.entries(shape.rel).forEach(([id, p]) => {
          members[id] = { x: anchor.x + p.x, y: anchor.y + p.y }
        })
        result[key] = members
        shape.circles.forEach(c => groupObstacles.push({ x: anchor.x + c.x, y: anchor.y + c.y, r: c.r }))
        return
      }
      // Zugeklappte Eigene-Map-Kästchen: nur der Kästchen-Footprint wird als
      // Hindernis für ANDERE Gruppen reserviert.
      // Die eigene Elternperson ist ausgenommen — ihren Abstand regelt
      // boxFanBaseDist (minDist der Suche).
      if (isBox) {
        const boxPos = resolveOverlayBoxAnchor(od, parentPos, [
          ...rigidBaseObstacles.filter(o => o.id !== od.parentPersonId),
          ...groupObstacles,
        ])
        boxAnchors[overlayGroupKey(od)] = boxPos
        groupObstacles.push({ x: boxPos.x, y: boxPos.y, r: boxFootprintR })
        return
      }

      const { anchor, bRingRadius } = getOverlayGroupMeta(parentPos, od)
      const centerPos = parentPos
      const centerR = personR + 8
      const bVbSize = bRingRadius * 2 + 140
      const brotherCx = bVbSize / 2
      const brotherCy = bVbSize / 2

      const visible = od.persons.filter(op =>
        (op.is_christian && od.showChristian) || (!op.is_christian && od.showNonChristian)
      )

      const base = {}
      visible.forEach(op => {
        base[op.id] = getOverlayPos(od.parentPersonId, op, anchor, brotherCx, brotherCy, bRingRadius, od.persons)
      })
      const nodes = visible.map(op => ({
        id: op.id,
        r: personR,
        fixed: dragging?.overlayKey === overlayKey(od.parentPersonId, op.id) && dragging?.moved,
      }))
      // Auch bei eingeblendeten Personen sollen sie möglichst nicht auf
      // fremden Linien derselben Overlay-Gruppe landen — Verbindungen
      // zwischen Personen, aber auch die Eltern→Ort- und Ort→Person-Linien
      // (gleiche Übersetzung wie getOverlayPlacePos im Rendering).
      const edges = (od.connections || []).map(c => ({ a: c.source_person_id, b: c.target_person_id }))
      const extraPositions = { __parent__: centerPos }
      ;(od.places || []).forEach(pl => {
        extraPositions[pl.id] = {
          x: anchor.x + ((pl.pos_x ?? brotherCx) - brotherCx),
          y: anchor.y + ((pl.pos_y ?? brotherCy) - brotherCy),
        }
        edges.push({ a: '__parent__', b: pl.id })
      })
      ;(od.placeConnections || []).forEach(c => {
        if (extraPositions[c.place_id]) edges.push({ a: c.place_id, b: c.person_id })
      })

      // Eigener Elternknoten raus — er ist das Zentrum dieser Gruppe und
      // schon über centerPos/centerR abgedeckt.
      const obstacles = [
        ...baseObstacles.filter(o => o.id !== od.parentPersonId),
        ...groupObstacles,
      ]
      const resolved = relaxLayout(base, nodes, {
        cx: centerPos.x, cy: centerPos.y, centerR, gap: 12, edges, extraPositions, obstacles,
      })
      result[overlayGroupKey(od)] = resolved

      // Eigene aufgelöste Kreise für NACHFOLGENDE Gruppen reservieren.
      visible.forEach(op => {
        const p = resolved[op.id]
        if (p) groupObstacles.push({ x: p.x, y: p.y, r: personR })
      })
    })
    return { members: result, boxAnchors }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [overlayData, layout, places, placePositions, overlayPositions, overlayBoxPositions, expandedOverlayBoxes, overlayShapes, dragging?.overlayKey, dragging?.moved, people, personRadii])

  // Auto-fit the view when overlays are toggled: a pushed-out overlay group
  // can lie outside the initial viewBox, so zoom out to keep everything
  // visible. Liest overlayLayout.boxAnchors, damit die Zoom-Berechnung die
  // tatsächliche (hindernis-bewusste) Kästchen-Position sieht, nicht die rohe
  // Fächer-Position.
  {
    let maxExtent = ringRadius + personR
    people.forEach(p => {
      const pos = layout[p.id]
      if (pos) maxExtent = Math.max(maxExtent, Math.hypot(pos.x - cx, pos.y - cy) + personR)
    })
    overlayData.forEach(od => {
      const parentPos = getParentPos(od.parentPersonId)
      if (!parentPos) return
      if (od.overlayMapId) {
        const n = overlayData.filter(o => o.parentPersonId === od.parentPersonId && o.overlayMapId).length
        const dist = n <= 1 ? boxFanBaseDist : Math.max(boxFanBaseDist, n * 26)
        const boxPos = overlayLayout.boxAnchors[overlayGroupKey(od)] || getOverlayBoxPos(od, parentPos)
        const shape = overlayShapes[overlayGroupKey(od)]
        if (shape) {
          maxExtent = Math.max(maxExtent, Math.hypot(boxPos.x - cx, boxPos.y - cy) + shape.D)
        } else {
          maxExtent = Math.max(maxExtent, Math.hypot(parentPos.x - cx, parentPos.y - cy) + dist + 60)
        }
        return
      }
      const siblingCount = overlayData.filter(o => o.parentPersonId === od.parentPersonId).length
      const bCount = od.personCount ?? od.persons.length
      const bRingRadius = bCount === 0 ? 150 : Math.max(150, bCount * 18)
      const fanDist = siblingCount > 1 ? bRingRadius + 70 : 0
      maxExtent = Math.max(maxExtent, Math.hypot(parentPos.x - cx, parentPos.y - cy) + fanDist + bRingRadius + personR)
    })
    // Places can be dragged freely too — include them so panning/zoom limits
    // account for the actual visible content, not just the person ring
    Object.values(placePositions).forEach(pos => {
      maxExtent = Math.max(maxExtent, Math.hypot(pos.x - cx, pos.y - cy) + 60)
    })
    contentRadiusRef.current = maxExtent + pad / 2
  }

  function getOverlayDisplayPos(parentId, person, overlayMapId) {
    const key = overlayMapId ? `${parentId}::${overlayMapId}` : parentId
    return overlayLayout.members[key]?.[person.id] || { x: 0, y: 0 }
  }

  // Resolves any person ID to { person, pos } — works for both main and overlay persons
  function resolvePersonPos(personId) {
    const mainIdx = people.findIndex(p => p.id === personId)
    if (mainIdx !== -1) {
      return { person: people[mainIdx], pos: getPos(people[mainIdx], mainIdx) }
    }
    for (const od of overlayData) {
      const parentPos = getParentPos(od.parentPersonId)
      if (!parentPos) continue
      const visible = od.persons.filter(op =>
        (op.is_christian && od.showChristian) || (!op.is_christian && od.showNonChristian)
      )
      const found = visible.find(op => op.id === personId)
      if (found) {
        return { person: found, pos: getOverlayDisplayPos(od.parentPersonId, found, od.overlayMapId) }
      }
    }
    return null
  }

  function findOverlayPerson(personId) {
    for (const od of overlayData) {
      const found = od.persons.find(p => p.id === personId)
      if (found) return found
    }
    return null
  }

  // Eigener Name in der Mitte: bis zu 3 Zeilen à ≤ 10 Zeichen, lange Wörter gekürzt
  function wrapCenterName(name) {
    const words = String(name).trim().split(/\s+/).filter(Boolean).map(w => (w.length > 10 ? w.slice(0, 9) + '…' : w))
    const lines = []
    for (const w of words) {
      const last = lines[lines.length - 1]
      if (last && (last + ' ' + w).length <= 10) lines[lines.length - 1] = last + ' ' + w
      else lines.push(w)
    }
    if (lines.length > 3) { lines.length = 3; lines[2] = lines[2].replace(/…?$/, '…') }
    return lines.length ? lines : ['?']
  }

  function shortName(name) {
    if (!name) return '?'
    const first = name.trim().split(' ')[0]
    return first.length > 9 ? first.slice(0, 8) + '…' : first
  }

  // Convert client coordinates to SVG coordinates (accounts for zoom/pan)
  function clientToSVG(clientX, clientY) {
    const svg = svgRef.current
    if (!svg) return { x: 0, y: 0 }
    const rect = svg.getBoundingClientRect()
    const viewW = vbSize / zoom
    const viewH = vbSize / zoom
    return {
      x: viewOrigin.x + (clientX - rect.left) / rect.width * viewW,
      y: viewOrigin.y + (clientY - rect.top) / rect.height * viewH,
    }
  }

  // Ab wann eine Bewegung als Ziehen statt Antippen zählt — in Bildschirm-
  // Pixeln: als feste SVG-Einheit wäre die Schwelle stark herausgezoomt
  // (z. B. bei eingeblendeter großer Map) kleiner als ein Pixel.
  function dragThresholdSVG() {
    const w = svgRef.current?.getBoundingClientRect().width
    return w ? 6 * (vbSize / zoom) / w : 5
  }

  // Smallest zoom (largest zoom-out) that still fits all content — grows
  // as far out as needed instead of a fixed floor that cuts off far-away people
  function getMinZoom() {
    const r = contentRadiusRef.current
    return Math.max(0.01, Math.min(0.1, vbSize / (2 * (r + 150))))
  }

  function clampOrigin(ox, oy, z) {
    const viewW = vbSize / z
    const viewH = vbSize / z
    // Pan range follows the actual content extent (people, overlays, places)
    // instead of a fixed vbSize multiple, so it never falls short for
    // far-dragged nodes or a pushed-out generations overlay
    const r = Math.max(contentRadiusRef.current, vbSize / 2)
    const boundMin = cx - r * 2
    const boundMax = cx + r * 2
    // Once the viewport is wider than the whole padded content area,
    // clamping to a corner would just jam the view into a fixed point —
    // center on the content instead
    if (viewW >= boundMax - boundMin) {
      return { x: cx - viewW / 2, y: cy - viewH / 2 }
    }
    const minX = boundMin
    const minY = boundMin
    const maxX = boundMax - viewW
    const maxY = boundMax - viewH
    return {
      x: Math.max(minX, Math.min(maxX, ox)),
      y: Math.max(minY, Math.min(maxY, oy)),
    }
  }

  function handleWheel(e) {
    e.preventDefault()
    const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12
    const newZoom = Math.min(10, Math.max(getMinZoom(), zoom * factor))
    const rect = svgRef.current.getBoundingClientRect()
    const viewW = vbSize / zoom
    const viewH = vbSize / zoom
    const cursorSVGX = viewOrigin.x + (e.clientX - rect.left) / rect.width * viewW
    const cursorSVGY = viewOrigin.y + (e.clientY - rect.top) / rect.height * viewH
    const newViewW = vbSize / newZoom
    const newViewH = vbSize / newZoom
    const fracX = (e.clientX - rect.left) / rect.width
    const fracY = (e.clientY - rect.top) / rect.height
    const raw = {
      x: cursorSVGX - fracX * newViewW,
      y: cursorSVGY - fracY * newViewH,
    }
    const clamped = clampOrigin(raw.x, raw.y, newZoom)
    setZoom(newZoom)
    setViewOrigin(clamped)
  }

  // --- Drag handlers ---
  function handlePersonMouseDown(e, person) {
    if (connectionMode) return
    e.stopPropagation()
    e.preventDefault()
    const pos = layout[person.id] || getDefaultPos(people.findIndex(p => p.id === person.id), people.length, cx, cy, ringRadius)
    const svgPos = clientToSVG(e.clientX, e.clientY)
    setDragging({
      id: person.id,
      overlayKey: null,
      overlayPersonObj: null,
      startSVGX: svgPos.x,
      startSVGY: svgPos.y,
      startPersonX: pos.x,
      startPersonY: pos.y,
      startTime: Date.now(),
      moved: false,
    })
  }

  function handlePersonTouchStart(e, person) {
    if (connectionMode) return
    e.stopPropagation()
    const touch = e.touches[0]
    const pos = layout[person.id] || getDefaultPos(people.findIndex(p => p.id === person.id), people.length, cx, cy, ringRadius)
    const svgPos = clientToSVG(touch.clientX, touch.clientY)
    setDragging({
      id: person.id,
      overlayKey: null,
      overlayPersonObj: null,
      startSVGX: svgPos.x,
      startSVGY: svgPos.y,
      startPersonX: pos.x,
      startPersonY: pos.y,
      startTime: Date.now(),
      moved: false,
    })
  }

  function handleOverlayMouseDown(e, op, parentPersonId, pos) {
    if (connectionMode) return
    e.stopPropagation()
    e.preventDefault()
    const svgPos = clientToSVG(e.clientX, e.clientY)
    setDragging({
      id: op.id,
      overlayKey: overlayKey(parentPersonId, op.id),
      overlayPersonObj: op,
      parentPersonId,
      startSVGX: svgPos.x,
      startSVGY: svgPos.y,
      startPersonX: pos.x,
      startPersonY: pos.y,
      startTime: Date.now(),
      moved: false,
    })
  }

  function handleOverlayTouchStart(e, op, parentPersonId, pos) {
    if (connectionMode) return
    e.stopPropagation()
    const touch = e.touches[0]
    const svgPos = clientToSVG(touch.clientX, touch.clientY)
    setDragging({
      id: op.id,
      overlayKey: overlayKey(parentPersonId, op.id),
      overlayPersonObj: op,
      parentPersonId,
      startSVGX: svgPos.x,
      startSVGY: svgPos.y,
      startPersonX: pos.x,
      startPersonY: pos.y,
      startTime: Date.now(),
      moved: false,
    })
  }

  function handleMouseMove(e) {
    if (dragging) {
      const svgPos = clientToSVG(e.clientX, e.clientY)
      const dx = svgPos.x - dragging.startSVGX
      const dy = svgPos.y - dragging.startSVGY
      const dist = Math.sqrt(dx * dx + dy * dy)
      const isDrag = dist > dragThresholdSVG()
      setDragging(prev => ({ ...prev, moved: isDrag }))
      const newPos = { x: dragging.startPersonX + dx, y: dragging.startPersonY + dy }
      if (dragging.isPlace) {
        setPlacePositions(prev => ({ ...prev, [dragging.id]: newPos }))
        if (dragging.connectedPeopleStart?.length) {
          setPositions(prev => {
            const next = { ...prev }
            dragging.connectedPeopleStart.forEach(cp => { next[cp.id] = { x: cp.x + dx, y: cp.y + dy } })
            return next
          })
        }
      } else if (dragging.isOverlayBox) {
        // Erst ab echtem Ziehen speichern — Finger-Zittern beim Antippen
        // würde das Kästchen sonst als "manuell platziert" festnageln.
        if (isDrag || dragging.moved) setOverlayBoxPositions(prev => ({ ...prev, [dragging.id]: newPos }))
      } else if (dragging.overlayKey) {
        const parentPos = getParentPos(dragging.parentPersonId) || { x: cx, y: cy }
        setOverlayPositions(prev => ({
          ...prev,
          [dragging.overlayKey]: { x: newPos.x - parentPos.x, y: newPos.y - parentPos.y },
        }))
      } else {
        setPositions(prev => ({ ...prev, [dragging.id]: newPos }))
      }
    } else if (panning) {
      const rect = svgRef.current?.getBoundingClientRect()
      if (!rect) return
      const viewW = vbSize / zoom
      const viewH = vbSize / zoom
      const dxClient = e.clientX - panning.startClientX
      const dyClient = e.clientY - panning.startClientY
      const raw = {
        x: panning.startOriginX - dxClient / rect.width * viewW,
        y: panning.startOriginY - dyClient / rect.height * viewH,
      }
      setViewOrigin(clampOrigin(raw.x, raw.y, zoom))
    }
  }

  function handleTouchMove(e) {
    e.preventDefault()
    if (e.touches.length === 2) {
      // Pinch zoom
      const t0 = e.touches[0]
      const t1 = e.touches[1]
      const dist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY)
      const midClientX = (t0.clientX + t1.clientX) / 2
      const midClientY = (t0.clientY + t1.clientY) / 2

      if (pinchRef.current) {
        const { dist: prevDist, zoom: prevZoom, originX, originY } = pinchRef.current
        const newZoom = Math.min(10, Math.max(getMinZoom(), prevZoom * (dist / prevDist)))
        const rect = svgRef.current?.getBoundingClientRect()
        if (rect) {
          const prevViewW = vbSize / prevZoom
          const prevViewH = vbSize / prevZoom
          const svgMidX = originX + (midClientX - rect.left) / rect.width * prevViewW
          const svgMidY = originY + (midClientY - rect.top) / rect.height * prevViewH
          const newViewW = vbSize / newZoom
          const newViewH = vbSize / newZoom
          const raw = {
            x: svgMidX - (midClientX - rect.left) / rect.width * newViewW,
            y: svgMidY - (midClientY - rect.top) / rect.height * newViewH,
          }
          const clamped = clampOrigin(raw.x, raw.y, newZoom)
          setZoom(newZoom)
          setViewOrigin(clamped)
          pinchRef.current = { dist, zoom: newZoom, originX: clamped.x, originY: clamped.y }
        }
      } else {
        pinchRef.current = { dist, zoom, originX: viewOrigin.x, originY: viewOrigin.y }
      }
      return
    }

    if (!dragging) {
      // Single-finger pan
      if (panning && e.touches.length === 1) {
        const touch = e.touches[0]
        const rect = svgRef.current?.getBoundingClientRect()
        if (rect) {
          const viewW = vbSize / zoom
          const viewH = vbSize / zoom
          const dxClient = touch.clientX - panning.startClientX
          const dyClient = touch.clientY - panning.startClientY
          const raw = {
            x: panning.startOriginX - dxClient / rect.width * viewW,
            y: panning.startOriginY - dyClient / rect.height * viewH,
          }
          setViewOrigin(clampOrigin(raw.x, raw.y, zoom))
        }
      }
      return
    }
    const touch = e.touches[0]
    const svgPos = clientToSVG(touch.clientX, touch.clientY)
    const dx = svgPos.x - dragging.startSVGX
    const dy = svgPos.y - dragging.startSVGY
    const dist = Math.sqrt(dx * dx + dy * dy)
    const isDrag = dist > dragThresholdSVG()
    setDragging(prev => ({ ...prev, moved: isDrag }))
    const newPos = { x: dragging.startPersonX + dx, y: dragging.startPersonY + dy }
    if (dragging.isPlace) {
      setPlacePositions(prev => ({ ...prev, [dragging.id]: newPos }))
      if (dragging.connectedPeopleStart?.length) {
        setPositions(prev => {
          const next = { ...prev }
          dragging.connectedPeopleStart.forEach(cp => { next[cp.id] = { x: cp.x + dx, y: cp.y + dy } })
          return next
        })
      }
    } else if (dragging.isOverlayBox) {
      if (isDrag || dragging.moved) setOverlayBoxPositions(prev => ({ ...prev, [dragging.id]: newPos }))
    } else if (dragging.overlayKey) {
      const parentPos = getParentPos(dragging.parentPersonId) || { x: cx, y: cy }
      setOverlayPositions(prev => ({
        ...prev,
        [dragging.overlayKey]: { x: newPos.x - parentPos.x, y: newPos.y - parentPos.y },
      }))
    } else {
      setPositions(prev => ({ ...prev, [dragging.id]: newPos }))
    }
  }

  function handleMouseUp() {
    if (dragging) {
      const elapsed = Date.now() - dragging.startTime
      const wasClick = !dragging.moved && elapsed < 200
      if (wasClick) {
        if (dragging.isPlace) {
          const place = places.find(pl => pl.id === dragging.id)
          if (place) onPlaceClick?.(place)
        } else if (dragging.isOverlayBox) {
          const od = overlayData.find(o => overlayGroupKey(o) === dragging.id)
          if (od) onOverlayBoxClick?.(od)
        } else if (dragging.overlayKey) {
          const op = dragging.overlayPersonObj || findOverlayPerson(dragging.id)
          if (op) {
            if (connectionMode) handlePersonTap({ id: dragging.id })
            else onOverlayPersonClick?.(op)
          }
        } else {
          const person = people.find(p => p.id === dragging.id)
          if (person) onPersonClick?.(person)
        }
      } else if (dragging.isPlace) {
        const pos = placePositions[dragging.id]
        if (pos) debouncedPlaceMoveRef.current?.(dragging.id, pos.x, pos.y)
        // Mitgezogene verbundene Personen direkt speichern (nicht debounced —
        // der Debounce-Timer ist pro Hook geteilt, mehrere Aufrufe kurz
        // hintereinander würden sich sonst gegenseitig canceln)
        dragging.connectedPeopleStart?.forEach(cp => {
          const cpPos = positions[cp.id]
          if (cpPos) onPersonMoved?.(cp.id, cpPos.x, cpPos.y)
        })
      } else if (!dragging.overlayKey) {
        const pos = positions[dragging.id]
        if (pos) debouncedMoveRef.current?.(dragging.id, pos.x, pos.y)
      }
      setDragging(null)
    }
    if (panning) setPanning(null)
  }

  function handleTouchEnd() {
    pinchRef.current = null
    if (panning) setPanning(null)
    if (!dragging) return
    const elapsed = Date.now() - dragging.startTime
    const wasClick = !dragging.moved && elapsed < 200
    if (wasClick) {
      if (dragging.isPlace) {
        const place = places.find(pl => pl.id === dragging.id)
        if (place) onPlaceClick?.(place)
      } else if (dragging.isOverlayBox) {
        const od = overlayData.find(o => overlayGroupKey(o) === dragging.id)
        if (od) onOverlayBoxClick?.(od)
      } else if (dragging.overlayKey) {
        const op = dragging.overlayPersonObj || findOverlayPerson(dragging.id)
        if (op) {
          if (connectionMode) handlePersonTap({ id: dragging.id })
          else onOverlayPersonClick?.(op)
        }
      } else {
        const person = people.find(p => p.id === dragging.id)
        if (person) handlePersonTap(person)
      }
    } else if (dragging.isPlace) {
      const pos = placePositions[dragging.id]
      if (pos) debouncedPlaceMoveRef.current?.(dragging.id, pos.x, pos.y)
      dragging.connectedPeopleStart?.forEach(cp => {
        const cpPos = positions[cp.id]
        if (cpPos) onPersonMoved?.(cp.id, cpPos.x, cpPos.y)
      })
    } else if (!dragging.overlayKey) {
      const pos = positions[dragging.id]
      if (pos) debouncedMoveRef.current?.(dragging.id, pos.x, pos.y)
    }
    setDragging(null)
  }

  function handleBackgroundMouseDown(e) {
    if (connectionMode || dragging) return
    setPanning({
      startClientX: e.clientX,
      startClientY: e.clientY,
      startOriginX: viewOrigin.x,
      startOriginY: viewOrigin.y,
    })
  }

  function handleBackgroundTouchStart(e) {
    if (connectionMode || dragging) return
    if (e.touches.length !== 1) {
      // Multi-finger: cancel any active panning (pinch takes over)
      setPanning(null)
      return
    }
    const touch = e.touches[0]
    setPanning({
      startClientX: touch.clientX,
      startClientY: touch.clientY,
      startOriginX: viewOrigin.x,
      startOriginY: viewOrigin.y,
    })
  }

  function changeZoom(factor) {
    const newZoom = Math.min(10, Math.max(getMinZoom(), zoom * factor))
    const newViewW = vbSize / newZoom
    const newViewH = vbSize / newZoom
    // Zoom toward center
    const raw = {
      x: viewOrigin.x + (vbSize / zoom - newViewW) / 2,
      y: viewOrigin.y + (vbSize / zoom - newViewH) / 2,
    }
    setZoom(newZoom)
    setViewOrigin(clampOrigin(raw.x, raw.y, newZoom))
  }

  function resolvePersonRadius(personId) {
    return personR
  }

  function resolvePersonName(personId) {
    const main = people.find(p => p.id === personId)
    if (main) return main.name
    for (const od of overlayData) {
      const found = od.persons.find(p => p.id === personId)
      if (found) return found.name
    }
    return '?'
  }

  // --- Connection mode tap ---
  function handlePersonTap(person) {
    if (!connectionMode) {
      onPersonClick?.(person)
      return
    }
    if (firstSelected === null) {
      setFirstSelected(person.id)
      setFirstSelectedType('person')
    } else if (firstSelected === person.id && firstSelectedType === 'person') {
      setFirstSelected(null)
      setFirstSelectedType(null)
    } else if (firstSelectedType === 'place') {
      // Connect this person to the selected place
      const alreadyConnected = placeConnections.find(c =>
        c.place_id === firstSelected && c.person_id === person.id
      )
      if (!alreadyConnected) {
        onConnectPlacePerson?.(firstSelected, person.id)
      }
      setFirstSelected(null)
      setFirstSelectedType(null)
    } else {
      // person → person connection
      const existing = connections.find(c =>
        (c.source_person_id === firstSelected && c.target_person_id === person.id) ||
        (c.source_person_id === person.id && c.target_person_id === firstSelected)
      )
      if (existing) {
        setRemoveModal({ conn: existing, nameA: resolvePersonName(firstSelected), nameB: resolvePersonName(person.id) })
        setFirstSelected(null)
        setFirstSelectedType(null)
      } else {
        // Open label modal
        setLabelModal({ sourceId: firstSelected, targetId: person.id })
        setLabelInput('')
        setFirstSelected(null)
        setFirstSelectedType(null)
      }
    }
  }

  function handlePlaceTap(place) {
    if (!connectionMode) {
      onPlaceClick?.(place)
      return
    }
    if (firstSelected === null) {
      setFirstSelected(place.id)
      setFirstSelectedType('place')
    } else if (firstSelected === place.id && firstSelectedType === 'place') {
      setFirstSelected(null)
      setFirstSelectedType(null)
    } else if (firstSelectedType === 'person') {
      // Connect this place to the selected person
      const alreadyConnected = placeConnections.find(c =>
        c.place_id === place.id && c.person_id === firstSelected
      )
      if (!alreadyConnected) {
        onConnectPlacePerson?.(place.id, firstSelected)
      }
      setFirstSelected(null)
      setFirstSelectedType(null)
    } else {
      // place → place: switch selection to new place
      setFirstSelected(place.id)
      setFirstSelectedType('place')
    }
  }

  function handlePersonClick(e, person) {
    if (dragging) return
    handlePersonTap(person)
  }

  async function handleCreateConnectionWithLabel(label) {
    if (!labelModal) return
    try {
      await onCreateConnection?.(labelModal.sourceId, labelModal.targetId, label || null)
    } catch (err) {
      // ignore
    }
    setLabelModal(null)
    setLabelInput('')
  }

  async function handleAddPersonFromMode() {
    if (!addPersonName.trim() || addingPersonBusy || !addPersonModal) return
    setAddingPersonBusy(true)
    try {
      await onAddConnectedPerson?.(addPersonName.trim(), addPersonModal.connectedToId)
      setAddPersonModal(null)
      setAddPersonName('')
      setFirstSelected(null)
    } catch {
      // ignore
    }
    setAddingPersonBusy(false)
  }

  // React hängt `touchmove` und `wheel` als *passive* Listener an den Root –
  // `preventDefault()` darin ist wirkungslos und erzeugt die Konsolen-Warnung
  // "Unable to preventDefault inside passive event listener invocation".
  // Beide Gesten (Pan/Pinch auf der Karte, Zoom per Mausrad) brauchen aber
  // preventDefault, sonst scrollt/zoomt der Browser mit. Darum native
  // Listener mit `{ passive: false }` registrieren. Der Handler wird über
  // eine Ref gelesen, damit der Listener nur einmal registriert wird und
  // trotzdem immer den aktuellen State sieht.
  const rootRef = useRef(null)
  const gestureHandlers = useRef({})
  gestureHandlers.current.touchMove = handleTouchMove
  gestureHandlers.current.wheel = handleWheel

  useEffect(() => {
    const root = rootRef.current
    const svg = svgRef.current
    if (!root || !svg) return
    const onTouchMove = e => gestureHandlers.current.touchMove(e)
    const onWheel = e => gestureHandlers.current.wheel(e)
    root.addEventListener('touchmove', onTouchMove, { passive: false })
    svg.addEventListener('wheel', onWheel, { passive: false })
    return () => {
      root.removeEventListener('touchmove', onTouchMove)
      svg.removeEventListener('wheel', onWheel)
    }
  }, [])

  return (
    <div
      ref={rootRef}
      style={{ position: 'relative', width: '100%', height: '100%', touchAction: 'none' }}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseDown={handleBackgroundMouseDown}
      onTouchStart={handleBackgroundTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      {/* Zoom buttons */}
      <div style={{ position: 'absolute', bottom: 106, right: 16, display: 'flex', flexDirection: 'column', gap: 8, zIndex: 10 }}>
        {[['＋', 1.3], ['－', 1 / 1.3]].map(([label, factor]) => (
          <button
            key={label}
            onMouseDown={e => e.stopPropagation()}
            onClick={() => changeZoom(factor)}
            style={{
              width: 38, height: 38, borderRadius: 12,
              border: '1.5px solid var(--color-warm-3)',
              backgroundColor: 'var(--color-white)',
              color: 'var(--color-text)',
              fontFamily: 'var(--font-ui)', fontSize: 20, fontWeight: 600,
              cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
              boxShadow: '0 2px 8px rgba(0,0,0,0.10)',
              lineHeight: 1,
            }}
          >{label}</button>
        ))}
      </div>

      {/* Connection mode banner + hint */}
      {connectionMode && (
        <div style={{
          // unterhalb der Menüleiste (54px + ~50px Höhe) – bei 72 lag der
          // „Aktiv"-Hinweis zur Hälfte dahinter
          position: 'absolute', top: bannerTop, left: '50%', transform: 'translateX(-50%)',
          zIndex: 10,
          display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6,
        }}>
          {/* "Aktiv" banner — fades out after 2s */}
          <span style={{
            fontFamily: 'var(--font-ui)', fontSize: 13, fontWeight: 700,
            color: 'var(--color-bg)',
            backgroundColor: 'var(--color-warm-1)',
            padding: '6px 16px', borderRadius: 20,
            boxShadow: '0 2px 10px rgba(0,0,0,0.20)',
            opacity: showActiveBanner ? 1 : 0,
            transition: 'opacity 0.5s ease',
            pointerEvents: 'none',
          }}>
            {t('Verbindungsmodus ist Aktiv')}
          </span>
          {/* Ongoing hint */}
          <span style={{
            fontFamily: 'var(--font-ui)', fontSize: 11, color: 'var(--color-text-muted)',
            fontStyle: 'italic', backgroundColor: 'var(--color-surface-blur)',
            padding: '4px 12px', borderRadius: 12,
            boxShadow: '0 1px 6px rgba(0,0,0,0.10)',
            pointerEvents: 'none',
          }}>
            {firstSelectedType === 'place' ? t('Wähle eine Person zum verbinden') : firstSelected ? t('Wähle eine zweite Person oder einen Ort') : t('Tippe Personen oder Orte an um sie zu verbinden')}
          </span>
          {/* + Person button when a person is selected */}
          {firstSelected && firstSelectedType === 'person' && (
            <button
              onMouseDown={e => e.stopPropagation()}
              onClick={e => {
                e.stopPropagation()
                setAddPersonModal({ connectedToId: firstSelected })
                setAddPersonName('')
              }}
              style={{
                padding: '7px 18px', borderRadius: 10,
                border: 'none', backgroundColor: 'var(--color-accent)',
                color: 'var(--color-on-accent)', fontFamily: 'var(--font-ui)', fontSize: 13,
                fontWeight: 600, cursor: 'pointer',
                boxShadow: '0 2px 10px rgba(0,0,0,0.22)',
              }}
            >
              + Person
            </button>
          )}
        </div>
      )}

      {/* SVG Map */}
      <svg
        ref={svgRef}
        viewBox={`${viewOrigin.x} ${viewOrigin.y} ${vbSize / zoom} ${vbSize / zoom}`}
        style={{ width: '100%', height: '100%', cursor: dragging?.moved ? 'grabbing' : panning ? 'grabbing' : 'grab' }}
        xmlns="http://www.w3.org/2000/svg"
      >
        {/* Transparent background to catch pan gestures */}
        <rect
          x={viewOrigin.x} y={viewOrigin.y}
          width={vbSize / zoom} height={vbSize / zoom}
          fill="transparent"
          onMouseDown={e => { e.stopPropagation(); handleBackgroundMouseDown(e) }}
        />

        {/* Ring um Zentrum */}
        <circle
          cx={cx} cy={cy}
          r={userR + 20}
          fill="none"
          stroke="var(--color-warm-3)"
          strokeWidth={1.2}
        />

        {/* Center-to-person Verbindungslinien (nur für direkte / 1. Generation).
            Ist die Person stattdessen mit einem Ort verbunden, zeigt nur die
            Ort-Linie die Zugehörigkeit — keine doppelte Linie zum Besitzer. */}
        {people.map((p, i) => {
          if (p.is_secondary) return null
          if (ownerDisconnectedIds.has(p.id)) return null
          if (placeConnections.some(c => c.person_id === p.id)) return null
          const pos = getPos(p, i)
          const lineColor = centerLineColors[p.id] || p.center_line_color || 'var(--map-line-center)'
          const isPickerOpen = centerLinePicker?.personId === p.id
          return (
            <g key={p.id + '_centerline'}>
              {!readOnly && (
                <line
                  x1={cx} y1={cy} x2={pos.x} y2={pos.y}
                  stroke="transparent" strokeWidth={14}
                  style={{ cursor: 'pointer' }}
                  onClick={e => {
                    e.stopPropagation()
                    if (isPickerOpen) { setCenterLinePicker(null); return }
                    setCenterLinePickerDraft(centerLineColors[p.id] || p.center_line_color || '#C8BFB0')
                    setCenterLinePicker({ personId: p.id, x: e.clientX, y: e.clientY })
                  }}
                />
              )}
              <line
                x1={cx} y1={cy} x2={pos.x} y2={pos.y}
                stroke={lineColor}
                strokeWidth={isPickerOpen ? 2.5 : 1.5}
                style={{ pointerEvents: 'none' }}
              />
            </g>
          )
        })}

        {/* Overlay persons (from linked accounts' public maps) */}
        {overlayData.flatMap(od => {
          const parentPos = getParentPos(od.parentPersonId)
          if (!parentPos) return []

          // Eigene-Map-Overlays: kompaktes, frei verschiebbares Kästchen mit
          // Linie zur Elternperson statt alle Personen/Orte der Map einzeln
          // zu explodieren — sonst stapeln sich bei mehreren gleichzeitig
          // gezeigten Maps einer Person alle Personen übereinander. Antippen
          // klappt die Personen dieser Map direkt auf der Karte auf/zu
          // (rund um das Kästchen, nicht um die Person).
          const isBox = !!od.overlayMapId
          if (isBox && !od.showChristian && !od.showNonChristian) return []
          const boxKey = isBox ? overlayGroupKey(od) : null
          const isExpanded = isBox && expandedOverlayBoxes.has(boxKey)
          let boxPos, parentLine, box
          if (isBox) {
            const parent = people.find(p => p.id === od.parentPersonId)
            boxPos = overlayLayout.boxAnchors[boxKey] || getOverlayBoxPos(od, parentPos)
            const w = 100, h = 48, rx = 10
            const dx = boxPos.x - parentPos.x
            const dy = boxPos.y - parentPos.y
            const dist = Math.hypot(dx, dy) || 1
            const ux = dx / dist, uy = dy / dist
            const x1 = parentPos.x + ux * personR
            const y1 = parentPos.y + uy * personR
            const label = (od.mapName || t('Map'))
            const shortLabel = label.length > 14 ? label.slice(0, 13) + '…' : label
            const count = od.personCount ?? od.persons.length
            const isDraggingBox = dragging?.id === boxKey && dragging?.isOverlayBox && dragging?.moved
            parentLine = (
              <line
                key={`ovbox_line_${boxKey}`}
                x1={x1} y1={y1} x2={boxPos.x} y2={boxPos.y}
                stroke="var(--map-line-center)" strokeWidth={1.5} opacity={0.7}
                style={{ pointerEvents: 'none' }}
              />
            )
            box = (
              <g
                key={`ovbox_${boxKey}`}
                style={{ cursor: isDraggingBox ? 'grabbing' : 'grab' }}
                onMouseDown={e => {
                  e.stopPropagation(); e.preventDefault()
                  const svgPos = clientToSVG(e.clientX, e.clientY)
                  setDragging({ id: boxKey, isOverlayBox: true, overlayKey: null, isPlace: false, startSVGX: svgPos.x, startSVGY: svgPos.y, startPersonX: boxPos.x, startPersonY: boxPos.y, startTime: Date.now(), moved: false })
                }}
                onTouchStart={e => {
                  e.stopPropagation()
                  const touch = e.touches[0]
                  const svgPos = clientToSVG(touch.clientX, touch.clientY)
                  setDragging({ id: boxKey, isOverlayBox: true, overlayKey: null, isPlace: false, startSVGX: svgPos.x, startSVGY: svgPos.y, startPersonX: boxPos.x, startPersonY: boxPos.y, startTime: Date.now(), moved: false })
                }}
              >
                {/* Eigene, theme-unabhängige Füllfarbe statt var(--color-warm-1)
                    — das ist die "hoher Kontrast"-Variable (schwarz im Hellen,
                    WEISS im Dunkelmodus) und machte das Kästchen samt weißem
                    Text im Dark Mode unsichtbar (weiß auf weiß). */}
                <rect
                  x={boxPos.x - w / 2} y={boxPos.y - h / 2} width={w} height={h} rx={rx}
                  fill="#3A5F8A" stroke="rgba(255,255,255,0.35)" strokeWidth={1.5}
                  style={{ filter: 'drop-shadow(0 2px 4px rgba(0,0,0,0.25))' }}
                />
                <text
                  x={boxPos.x} y={boxPos.y - 7} textAnchor="middle" dominantBaseline="middle"
                  fill="white" fontSize={10} fontWeight="700" fontFamily="var(--font-ui)"
                  style={{ pointerEvents: 'none' }}
                >
                  {shortLabel}
                </text>
                <text
                  x={boxPos.x} y={boxPos.y + 9} textAnchor="middle" dominantBaseline="middle"
                  fill="rgba(255,255,255,0.8)" fontSize={9} fontFamily="var(--font-ui)"
                  style={{ pointerEvents: 'none' }}
                >
                  {count === 1 ? t('1 Person') : t('{n} Personen', { n: count })}
                </text>
              </g>
            )
            if (!isExpanded) return [parentLine, box]
          }

          // Für die Orte: gleiche Übersetzung wie bei den Personen (gleicher
          // Bezugsrahmen des Geschwister-Accounts), aber ohne Kollisions-
          // Auflösung — Orte sind hier rein lesend. Bei aufgeklappten
          // Kästchen ist der Bezugsrahmen das Kästchen selbst, nicht die
          // Elternperson.
          const originPos = isBox ? boxPos : parentPos
          const { anchor, bRingRadius } = isBox
            ? { anchor: boxPos, bRingRadius: (od.personCount ?? od.persons.length) === 0 ? 150 : Math.max(150, (od.personCount ?? od.persons.length) * 18) }
            : getOverlayGroupMeta(parentPos, od)
          const bVbSize = bRingRadius * 2 + 140
          const brotherCx = bVbSize / 2
          const brotherCy = bVbSize / 2
          // Orte ohne gespeicherte Position (nie verschoben) fallen wie auf der
          // eigenen Map auf die Kartenmitte zurück, statt ganz zu verschwinden.
          const getOverlayPlacePos = (pl) => ({
            x: anchor.x + ((pl.pos_x ?? brotherCx) - brotherCx),
            y: anchor.y + ((pl.pos_y ?? brotherCy) - brotherCy),
          })

          const visibleSet = new Set(
            od.persons
              .filter(op => (op.is_christian && od.showChristian) || (!op.is_christian && od.showNonChristian))
              .map(op => op.id)
          )
          const visible = od.persons.filter(op => visibleSet.has(op.id))

          const overlayPlaces = od.places || []
          const placeConnectedIds = new Set((od.placeConnections || []).map(c => c.person_id))

          // Eltern-zu-Ort-Linie — wie auf der eigenen Map bekommt jeder Ort
          // eine Linie vom Besitzer (hier: der Overlay-Elternperson), unabhängig
          // davon, ob auch eine Person damit verbunden ist.
          const placeCenterLines = overlayPlaces.map(pl => {
            const pos = getOverlayPlacePos(pl)
            const dx = pos.x - originPos.x
            const dy = pos.y - originPos.y
            const dist = Math.sqrt(dx * dx + dy * dy) || 1
            const ux = dx / dist
            const uy = dy / dist
            const x1 = originPos.x + ux * personR
            const y1 = originPos.y + uy * personR
            return (
              <line
                key={`overlay_cpl_${od.parentPersonId}_${pl.id}`}
                x1={x1} y1={y1} x2={pos.x} y2={pos.y}
                stroke={pl.color ? placeLineColor(pl.color) : 'var(--map-line-center)'}
                strokeWidth={1.5}
                opacity={0.7}
                style={{ pointerEvents: 'none' }}
              />
            )
          })

          const placeConnLines = (od.placeConnections || [])
            .filter(c => visibleSet.has(c.person_id))
            .map(c => {
              const pl = overlayPlaces.find(p => p.id === c.place_id)
              const person = od.persons.find(p => p.id === c.person_id)
              if (!pl || !person) return null
              const placePos = getOverlayPlacePos(pl)
              const personPos = getOverlayDisplayPos(od.parentPersonId, person, od.overlayMapId)
              return (
                <line
                  key={`overlay_pc_${od.parentPersonId}_${c.id}`}
                  x1={placePos.x} y1={placePos.y}
                  x2={personPos.x} y2={personPos.y}
                  stroke={pl.color || '#8A7060'}
                  strokeWidth={1.5}
                  opacity={0.6}
                  style={{ pointerEvents: 'none' }}
                />
              )
            }).filter(Boolean)

          const TYPE_EMOJIS = { sport: '🏋️', work: '💼', school: '🏫', church: '⛪', place: '📍', other: '🗺️' }
          const placeNodes = overlayPlaces.map(pl => {
            const pos = getOverlayPlacePos(pl)
            const w = 84, h = 46, rx = 9
            const emoji = TYPE_EMOJIS[pl.type] || '📍'
            const plName = pl.name.length > 9 ? pl.name.slice(0, 8) + '…' : pl.name
            return (
              <g
                key={`overlay_place_${od.parentPersonId}_${pl.id}`}
                opacity={0.9}
                style={{ cursor: onOverlayPlaceClick ? 'pointer' : 'default' }}
                onClick={e => { e.stopPropagation(); onOverlayPlaceClick?.(pl) }}
              >
                {/* Gleiche gefüllte Box wie eigene Orte — bisher nur weiß mit
                    farbigem Rand, dadurch wirkte die Ortsfarbe "nicht angezeigt". */}
                <rect
                  x={pos.x - w / 2} y={pos.y - h / 2} width={w} height={h} rx={rx}
                  fill={pl.color || '#8A7060'}
                  stroke="rgba(255,255,255,0.35)"
                  strokeWidth={1.5}
                  style={{ filter: 'drop-shadow(0 2px 4px rgba(0,0,0,0.15))' }}
                />
                <text x={pos.x - w / 2 + 12} y={pos.y + 1} textAnchor="middle" dominantBaseline="middle" fontSize={13} style={{ pointerEvents: 'none', userSelect: 'none' }}>
                  {emoji}
                </text>
                <text
                  x={pos.x + 4} y={pos.y} textAnchor="middle" dominantBaseline="middle"
                  fill="white" fontSize={9} fontWeight="600" fontFamily="var(--font-ui)"
                  style={{ pointerEvents: 'none' }}
                >
                  {plName}
                </text>
              </g>
            )
          })

          const connLines = (od.connections || [])
            .filter(c => visibleSet.has(c.source_person_id) && visibleSet.has(c.target_person_id))
            .map(c => {
              const src = od.persons.find(p => p.id === c.source_person_id)
              const tgt = od.persons.find(p => p.id === c.target_person_id)
              if (!src || !tgt) return null
              const srcPos = getOverlayDisplayPos(od.parentPersonId, src, od.overlayMapId)
              const tgtPos = getOverlayDisplayPos(od.parentPersonId, tgt, od.overlayMapId)
              return (
                <line
                  key={`overlay_conn_${od.parentPersonId}_${c.id}`}
                  x1={srcPos.x} y1={srcPos.y}
                  x2={tgtPos.x} y2={tgtPos.y}
                  stroke={connLineColor(c.color)}
                  strokeWidth={1.5}
                  opacity={0.7}
                  style={{ pointerEvents: 'none' }}
                />
              )
            }).filter(Boolean)

          const personNodes = visible.map((op) => {
            const pos = getOverlayDisplayPos(od.parentPersonId, op, od.overlayMapId)
            const ox = pos.x
            const oy = pos.y
            const personColor = op.circle_color || '#E8E4DC'
            const isDraggingThis = dragging?.overlayKey === overlayKey(od.parentPersonId, op.id) && dragging?.moved
            const isSelected = firstSelected === op.id
            const stageColor = (op.impact_stage ?? 0) >= 5
              ? 'var(--color-accent)'
              : (op.impact_stage ?? 0) >= 3
                ? 'var(--color-gold)'
                : 'var(--color-warm-1)'

            return (
              <g
                key={`overlay_${od.parentPersonId}_${op.id}`}
                style={{ cursor: isBox ? 'default' : (isDraggingThis ? 'grabbing' : (connectionMode ? 'pointer' : 'grab')) }}
                onMouseDown={isBox ? undefined : e => handleOverlayMouseDown(e, op, od.parentPersonId, pos)}
                onTouchStart={isBox ? undefined : e => handleOverlayTouchStart(e, op, od.parentPersonId, pos)}
                onClick={e => {
                  e.stopPropagation()
                  if (connectionMode) handlePersonTap({ id: op.id })
                  else onOverlayPersonClick?.(op)
                }}
              >
                {/* Line from parent to overlay person — nur für direkte (nicht-sekundäre)
                    Personen, und nicht wenn die Person stattdessen an einen Ort
                    angebunden ist (dann verbindet nur die Ort-Linie, wie auf der
                    eigenen Map). Bezugspunkt ist bei aufgeklappten Kästchen das
                    Kästchen selbst (originPos), sonst die Elternperson. */}
                {!op.is_secondary && !placeConnectedIds.has(op.id) && (
                  <line
                    x1={originPos.x} y1={originPos.y}
                    x2={ox} y2={oy}
                    stroke={op.center_line_color || 'var(--map-line-center)'}
                    strokeWidth={1.5}
                    opacity={0.7}
                    style={{ pointerEvents: 'none' }}
                  />
                )}
                {/* Drop shadow when dragging */}
                {isDraggingThis && (
                  <circle cx={ox} cy={oy} r={personR * 1.15} fill="rgba(0,0,0,0.10)" />
                )}
                {/* Person circle — same styling as own-map people */}
                <circle
                  cx={ox} cy={oy} r={isDraggingThis ? personR * 1.1 : personR}
                  fill={personColor}
                  stroke={isSelected ? 'var(--color-gold)' : (op.circle_color ? op.circle_color : 'var(--color-warm-3)')}
                  strokeWidth={isSelected ? 4 : 1.5}
                  opacity={0.9}
                  style={{
                    transition: 'r 0.15s ease',
                    filter: isDraggingThis ? 'drop-shadow(0 4px 8px rgba(0,0,0,0.20))' : 'none',
                  }}
                />
                {/* Impact stage arc */}
                {(op.impact_stage ?? 0) > 0 && (
                  <circle
                    cx={ox} cy={oy}
                    r={isDraggingThis ? personR * 1.1 : personR}
                    fill="none"
                    stroke={stageColor}
                    strokeWidth={3}
                    strokeLinecap="round"
                    strokeDasharray={`${((op.impact_stage ?? 0) / 6) * 2 * Math.PI * (isDraggingThis ? personR * 1.1 : personR)} 1000`}
                    transform={`rotate(-90 ${ox} ${oy})`}
                    opacity={0.8}
                  />
                )}
                {/* Name */}
                <text
                  x={ox} y={oy}
                  textAnchor="middle"
                  dy="0.35em"
                  fill={op.name_color || '#3A2E24'}
                  fontSize={10}
                  fontFamily="var(--font-ui)"
                  style={{ pointerEvents: 'none' }}
                >
                  {shortName(op.name)}
                </text>
                {/* Linked account indicator — die verlinkte Person hat selbst
                    einen OIKOS-Account, genau wie bei eigenen Personen */}
                {op.linked_user_id && (
                  <g
                    onClick={e => { e.stopPropagation(); onPreviewPersonMap ? onPreviewPersonMap(op.linked_user_id) : navigate(`/user/${op.linked_user_id}`) }}
                    style={{ cursor: 'pointer' }}
                  >
                    <circle
                      cx={ox + personR * 0.707}
                      cy={oy + personR * 0.707}
                      r={7}
                      fill="white"
                      stroke="var(--color-warm-3)"
                      strokeWidth={1}
                    />
                    <foreignObject
                      x={ox + personR * 0.707 - 4}
                      y={oy + personR * 0.707 - 4}
                      width={8}
                      height={8}
                      style={{ pointerEvents: 'none' }}
                    >
                      <User size={8} color="#3A2E24" />
                    </foreignObject>
                  </g>
                )}
              </g>
            )
          })

          // Welche Map ein eingeblendeter Knoten/Ort stammt, zeigt — statt
          // einem schwebenden Label auf der Karte — erst das Detail-Sheet
          // beim Antippen (siehe OverlayPersonSheet/OverlayPlaceSheet).
          const expandedContent = [...placeCenterLines, ...placeConnLines, ...placeNodes, ...connLines, ...personNodes]
          // Kästchen zuletzt zeichnen (nach den Linien, die an seinem
          // Mittelpunkt enden) — genau wie bei einem Ort deckt das opake
          // Rechteck dann den Teil der Linie ab, der auf seiner Fläche liegt,
          // sodass sie optisch an der Außenkante endet statt sichtbar
          // hineinzulaufen.
          return isBox ? [parentLine, ...expandedContent, box] : expandedContent
        })}

        {/* Inter-person connections */}
        {connections.map(conn => {
          const src = resolvePersonPos(conn.source_person_id)
          const tgt = resolvePersonPos(conn.target_person_id)
          if (!src || !tgt) return null
          const srcPos = src.pos
          const tgtPos = tgt.pos
          const dx = tgtPos.x - srcPos.x
          const dy = tgtPos.y - srcPos.y
          const dist = Math.sqrt(dx * dx + dy * dy) || 1
          const ux = dx / dist
          const uy = dy / dist
          const srcR = resolvePersonRadius(conn.source_person_id)
          const tgtR = resolvePersonRadius(conn.target_person_id)
          const x1 = srcPos.x + ux * srcR
          const y1 = srcPos.y + uy * srcR
          const x2 = tgtPos.x - ux * tgtR
          const y2 = tgtPos.y - uy * tgtR
          const midX = (x1 + x2) / 2
          const midY = (y1 + y2) / 2
          const connColor = connLineColor(connColors[conn.id] || conn.color)
          const isPickerOpen = connColorPicker?.conn?.id === conn.id
          return (
            <g key={conn.id}>
              {/* Wide invisible hit area for easy clicking (Auto-Kanten der Systemkarte nicht editierbar) */}
              {!readOnly && !conn.auto && (
                <line
                  x1={x1} y1={y1}
                  x2={x2} y2={y2}
                  stroke="transparent"
                  strokeWidth={16}
                  style={{ cursor: 'pointer' }}
                  onClick={e => {
                    e.stopPropagation()
                    if (isPickerOpen) {
                      setConnColorPicker(null)
                    } else {
                      const initColor = connColors[conn.id] || conn.color || '#C8BFB0'
                      setConnPickerDraft(initColor)
                      setConnColorPicker({ conn, x: e.clientX, y: e.clientY })
                    }
                  }}
                />
              )}
              <line
                x1={x1} y1={y1}
                x2={x2} y2={y2}
                stroke={connColor}
                strokeWidth={isPickerOpen ? 2.5 : 1.5}
                style={{ pointerEvents: 'none' }}
              />
              {conn.label && (
                <text
                  x={midX} y={midY}
                  textAnchor="middle"
                  dy="-4"
                  fill={connColor}
                  fontSize={9}
                  fontFamily="var(--font-ui)"
                  fontStyle="italic"
                  style={{ pointerEvents: 'none' }}
                >
                  {conn.label}
                </text>
              )}
            </g>
          )
        })}

        {/* Zentrum – User */}
        <circle cx={cx} cy={cy} r={userR} fill={centerColor || 'var(--color-warm-1)'} />
        <text
          x={cx} y={cy}
          textAnchor="middle"
          fill={centerColor ? (isDark(centerColor) ? '#FFFFFF' : '#111111') : 'var(--color-bg)'}
          fontSize={13}
          fontFamily="var(--font-ui)"
          fontWeight="600"
        >
          {(() => {
            const lines = centerName ? wrapCenterName(centerName) : [shortName(userName)]
            return lines.map((line, i) => (
              <tspan key={i} x={cx} dy={i === 0 ? `${0.35 - (lines.length - 1) * 0.55}em` : '1.1em'}>{line}</tspan>
            ))
          })()}
        </text>

        {/* Center-to-place lines (start at edge of center circle, like person lines) */}
        {places.map(pl => {
          const pos = placePositions[pl.id]
          if (!pos) return null
          const dx = pos.x - cx
          const dy = pos.y - cy
          const dist = Math.sqrt(dx * dx + dy * dy) || 1
          const ux = dx / dist
          const uy = dy / dist
          const x1 = cx + ux * userR
          const y1 = cy + uy * userR
          const rawPlaceLine = placeCenterLineColors[pl.id] || pl.color
          const lineColor = rawPlaceLine ? placeLineColor(rawPlaceLine) : 'var(--map-line-center)'
          const isPickerOpen = centerLinePicker?.placeId === pl.id
          return (
            <g key={`cpl_${pl.id}`}>
              {!readOnly && !pl.is_virtual && (
                <line
                  x1={x1} y1={y1} x2={pos.x} y2={pos.y}
                  stroke="transparent" strokeWidth={14}
                  style={{ cursor: 'pointer' }}
                  onClick={e => {
                    e.stopPropagation()
                    if (isPickerOpen) { setCenterLinePicker(null); return }
                    setCenterLinePickerDraft(placeCenterLineColors[pl.id] || pl.color || '#C8BFB0')
                    setCenterLinePicker({ placeId: pl.id, x: e.clientX, y: e.clientY })
                  }}
                />
              )}
              <line
                x1={x1} y1={y1} x2={pos.x} y2={pos.y}
                stroke={lineColor}
                strokeWidth={isPickerOpen ? 2.5 : 1.5}
                style={{ pointerEvents: 'none' }}
              />
            </g>
          )
        })}

        {/* Place-to-person lines */}
        {placeConnections.map(conn => {
          const placePos = placePositions[conn.place_id]
          const personIdx = people.findIndex(p => p.id === conn.person_id)
          if (!placePos || personIdx === -1) return null
          const personPos = getPos(people[personIdx], personIdx)
          const pl = places.find(p => p.id === conn.place_id)
          const lineColor = placeLineColor(placeConnColors[conn.id] || pl?.color)
          const isPickerOpen = placeConnColorPicker?.conn?.id === conn.id
          return (
            <g key={`pc_${conn.id}`}>
              {/* Wide invisible hit area (virtuelle Community-Linien nicht färbbar) */}
              {!pl?.is_virtual && <line
                x1={placePos.x} y1={placePos.y}
                x2={personPos.x} y2={personPos.y}
                stroke="transparent" strokeWidth={14}
                style={{ cursor: 'pointer' }}
                onClick={e => {
                  e.stopPropagation()
                  if (isPickerOpen) { setPlaceConnColorPicker(null); return }
                  setPlaceConnPickerDraft(placeConnColors[conn.id] || pl?.color || '#8A7060')
                  setPlaceConnColorPicker({ conn, x: e.clientX, y: e.clientY })
                }}
              />}
              <line
                x1={placePos.x} y1={placePos.y}
                x2={personPos.x} y2={personPos.y}
                stroke={lineColor}
                strokeWidth={isPickerOpen ? 2.5 : 1.5}
                opacity={0.75}
                style={{ pointerEvents: 'none' }}
              />
            </g>
          )
        })}

        {/* Place nodes (rounded rectangles) */}
        {places.map(pl => {
          const pos = placePositions[pl.id] || { x: cx, y: cy }
          const isDraggingThis = dragging?.id === pl.id && dragging?.isPlace && dragging?.moved
          const isPlaceSelected = firstSelected === pl.id && firstSelectedType === 'place'
          const w = 84, h = 46, rx = 9
          const connCount = placeConnections.filter(c => c.place_id === pl.id).length
          const TYPE_EMOJIS = { sport: '🏋️', work: '💼', school: '🏫', church: '⛪', place: '📍', other: '🗺️' }
          const emoji = pl.is_virtual ? '👥' : (TYPE_EMOJIS[pl.type] || '📍')
          const plName = pl.name.length > 9 ? pl.name.slice(0, 8) + '…' : pl.name
          return (
            <g
              key={pl.id}
              style={{ cursor: isDraggingThis ? 'grabbing' : (connectionMode ? 'pointer' : 'grab'), opacity: 0.9 }}
              onMouseDown={e => {
                if (connectionMode) return
                e.stopPropagation(); e.preventDefault()
                const svgPos = clientToSVG(e.clientX, e.clientY)
                setDragging({ id: pl.id, isPlace: true, overlayKey: null, overlayPersonObj: null, startSVGX: svgPos.x, startSVGY: svgPos.y, startPersonX: pos.x, startPersonY: pos.y, startTime: Date.now(), moved: false, connectedPeopleStart: getConnectedPeopleStart(pl.id) })
              }}
              onTouchStart={e => {
                if (connectionMode) return
                e.stopPropagation()
                const touch = e.touches[0]
                const svgPos = clientToSVG(touch.clientX, touch.clientY)
                setDragging({ id: pl.id, isPlace: true, overlayKey: null, overlayPersonObj: null, startSVGX: svgPos.x, startSVGY: svgPos.y, startPersonX: pos.x, startPersonY: pos.y, startTime: Date.now(), moved: false, connectedPeopleStart: getConnectedPeopleStart(pl.id) })
              }}
              onClick={e => { e.stopPropagation(); if (!dragging?.moved) handlePlaceTap(pl) }}
            >
              {isDraggingThis && (
                <rect x={pos.x - w / 2 - 4} y={pos.y - h / 2 - 4} width={w + 8} height={h + 8} rx={rx + 4} fill="rgba(0,0,0,0.10)" />
              )}
              {isPlaceSelected && (
                <rect x={pos.x - w / 2 - 5} y={pos.y - h / 2 - 5} width={w + 10} height={h + 10} rx={rx + 5} fill="none" stroke="var(--color-gold)" strokeWidth={3} />
              )}
              <rect
                x={pos.x - w / 2} y={pos.y - h / 2}
                width={w} height={h} rx={rx}
                fill={pl.color || '#8A7060'}
                stroke="rgba(255,255,255,0.35)"
                strokeWidth={1.5}
                style={{ filter: isDraggingThis ? 'drop-shadow(0 4px 10px rgba(0,0,0,0.25))' : 'drop-shadow(0 2px 4px rgba(0,0,0,0.15))' }}
              />
              {/* Emoji icon left */}
              <text x={pos.x - w / 2 + 12} y={pos.y + 1} textAnchor="middle" dominantBaseline="middle" fontSize={13} style={{ pointerEvents: 'none', userSelect: 'none' }}>
                {emoji}
              </text>
              {/* Place name */}
              <text
                x={pos.x + 4} y={pos.y}
                textAnchor="middle" dominantBaseline="middle"
                fill="white" fontSize={9}
                fontFamily="var(--font-ui)"
                fontWeight="600"
                style={{ pointerEvents: 'none' }}
              >
                {plName}
              </text>
              {/* Person count badge bottom-right */}
              {connCount > 0 && (
                <g>
                  <circle cx={pos.x + w / 2 - 1} cy={pos.y + h / 2 - 1} r={8} fill="white" stroke={pl.color || '#8A7060'} strokeWidth={1.5} />
                  <text x={pos.x + w / 2 - 1} y={pos.y + h / 2 - 1} textAnchor="middle" dominantBaseline="middle" fill={pl.color || '#8A7060'} fontSize={7} fontFamily="var(--font-ui)" fontWeight="700" style={{ pointerEvents: 'none' }}>
                    {connCount}
                  </text>
                </g>
              )}
            </g>
          )
        })}

        {/* Personen */}
        {people.map((p, i) => {
          const personColor = p.circle_color || '#E8E4DC'
          if (hiddenColors && hiddenColors.size > 0 && hiddenColors.has(personColor)) return null

          const pos = getPos(p, i)
          const isDraggingThis = dragging?.id === p.id && dragging?.moved
          const isFirstSelected = firstSelected === p.id
          const stageColor = p.impact_stage >= 5
            ? 'var(--color-accent)'
            : p.impact_stage >= 3
              ? 'var(--color-gold)'
              : 'var(--color-warm-1)'

          return (
            <g
              key={p.id}
              data-person-id={p.id}
              style={{ cursor: isDraggingThis ? 'grabbing' : (connectionMode ? 'pointer' : 'grab') }}
              onMouseDown={e => handlePersonMouseDown(e, p)}
              onTouchStart={e => handlePersonTouchStart(e, p)}
              onClick={e => { e.stopPropagation(); handlePersonClick(e, p) }}
            >
              {/* Drop shadow when dragging */}
              {isDraggingThis && (
                <circle
                  cx={pos.x} cy={pos.y}
                  r={personR * 1.15}
                  fill="rgba(0,0,0,0.10)"
                />
              )}
              <circle
                cx={pos.x} cy={pos.y}
                r={isDraggingThis ? personR * 1.1 : personR}
                fill={p.circle_color || '#E8E4DC'}
                stroke={isFirstSelected ? 'var(--color-gold)' : (p.circle_color ? p.circle_color : 'var(--color-warm-3)')}
                strokeWidth={isFirstSelected ? 4 : 1.5}
                style={{
                  transition: 'r 0.15s ease',
                  filter: isDraggingThis ? 'drop-shadow(0 4px 8px rgba(0,0,0,0.20))' : 'none',
                }}
              />
              {/* Stufen-Bogen */}
              <circle
                cx={pos.x} cy={pos.y}
                r={isDraggingThis ? personR * 1.1 : personR}
                fill="none"
                stroke={stageColor}
                strokeWidth={3}
                strokeLinecap="round"
                strokeDasharray={`${(p.impact_stage / 6) * 2 * Math.PI * (isDraggingThis ? personR * 1.1 : personR)} 1000`}
                transform={`rotate(-90 ${pos.x} ${pos.y})`}
                opacity={0.8}
              />
              <text
                x={pos.x} y={pos.y}
                textAnchor="middle"
                dy="0.35em"
                fill={p.name_color || '#3A2E24'}
                fontSize={10}
                fontFamily="var(--font-ui)"
              >
                {shortName(p.name)}
              </text>

              {/* Linked account indicator */}
              {p.linked_user_id && (
                <g
                  onClick={e => { e.stopPropagation(); onPreviewPersonMap ? onPreviewPersonMap(p.linked_user_id) : navigate(`/user/${p.linked_user_id}`) }}
                  style={{ cursor: 'pointer' }}
                >
                  <circle
                    cx={pos.x + personR * 0.707}
                    cy={pos.y + personR * 0.707}
                    r={7}
                    fill="white"
                    stroke="var(--color-warm-3)"
                    strokeWidth={1}
                  />
                  <foreignObject
                    x={pos.x + personR * 0.707 - 4}
                    y={pos.y + personR * 0.707 - 4}
                    width={8}
                    height={8}
                    style={{ pointerEvents: 'none' }}
                  >
                    <User size={8} color="#3A2E24" />
                  </foreignObject>
                </g>
              )}
            </g>
          )
        })}

        {/* Leerer Zustand */}
        {n === 0 && (
          <text
            x={cx} y={cy + userR + 44}
            textAnchor="middle"
            fill="var(--color-text-light)"
            fontSize={12}
            fontFamily="var(--font-ui)"
            fontStyle="italic"
          >
            Tippe „+ Person" um zu beginnen
          </text>
        )}
      </svg>

      {/* Label Modal for new connection */}
      {labelModal && (
        <>
          <div
            onClick={() => { setLabelModal(null); setLabelInput('') }}
            style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.5)', zIndex: 60 }}
          />
          <div style={{
            position: 'fixed', top: '50%', left: '50%',
            transform: 'translate(-50%, -50%)',
            backgroundColor: 'var(--color-white)',
            borderRadius: 16, padding: 24, width: 300, maxWidth: '90vw',
            zIndex: 70, boxShadow: '0 8px 32px rgba(0,0,0,0.18)',
          }}>
            <h3 style={{ fontFamily: 'var(--font-ui)', fontSize: 16, fontWeight: 700, color: 'var(--color-text)', marginBottom: 6 }}>
              {t('Verbindung hinzufügen')}
            </h3>
            <p style={{ fontFamily: 'var(--font-ui)', fontSize: 12, color: 'var(--color-text-muted)', marginBottom: 16, lineHeight: 1.5 }}>
              {people.find(p => p.id === labelModal.sourceId)?.name} ↔ {people.find(p => p.id === labelModal.targetId)?.name}
            </p>
            <input
              type="text"
              value={labelInput}
              onChange={e => setLabelInput(e.target.value)}
              placeholder={t('Wie sind sie verbunden? (optional)')}
              autoFocus
              style={{
                width: '100%', padding: '10px 12px', borderRadius: 10,
                border: '1.5px solid var(--color-warm-3)',
                backgroundColor: 'var(--color-white)',
                fontFamily: 'var(--font-ui)', fontSize: 14, color: 'var(--color-text)',
                display: 'block', boxSizing: 'border-box', marginBottom: 14,
              }}
            />
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                onClick={() => handleCreateConnectionWithLabel(null)}
                style={{
                  flex: 1, padding: '10px 0', borderRadius: 10,
                  border: '1px solid var(--color-warm-3)', background: 'none',
                  fontFamily: 'var(--font-ui)', fontSize: 13, cursor: 'pointer',
                  color: 'var(--color-text-muted)',
                }}
              >
                {t('Überspringen')}
              </button>
              <button
                onClick={() => handleCreateConnectionWithLabel(labelInput.trim())}
                style={{
                  flex: 2, padding: '10px 0', borderRadius: 10,
                  border: 'none', backgroundColor: 'var(--color-accent)',
                  color: 'var(--color-on-accent)', fontFamily: 'var(--font-ui)', fontSize: 13,
                  fontWeight: 600, cursor: 'pointer',
                }}
              >
                {t('Verbinden')}
              </button>
            </div>
          </div>
        </>
      )}

      {/* Add person from connection mode modal */}
      {addPersonModal && (
        <>
          <div
            onClick={() => { setAddPersonModal(null); setAddPersonName('') }}
            style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.5)', zIndex: 60 }}
          />
          <div style={{
            position: 'fixed', top: '50%', left: '50%',
            transform: 'translate(-50%, -50%)',
            backgroundColor: 'var(--color-white)',
            borderRadius: 16, padding: 24, width: 300, maxWidth: '90vw',
            zIndex: 70, boxShadow: '0 8px 32px rgba(0,0,0,0.18)',
          }}>
            <h3 style={{ fontFamily: 'var(--font-ui)', fontSize: 16, fontWeight: 700, color: 'var(--color-text)', marginBottom: 6 }}>
              {t('Person hinzufügen')}
            </h3>
            <p style={{ fontFamily: 'var(--font-ui)', fontSize: 12, color: 'var(--color-text-muted)', marginBottom: 16, lineHeight: 1.5 }}>
              Wird verbunden mit: <strong>{resolvePersonName(addPersonModal.connectedToId)}</strong>
            </p>
            <input
              type="text"
              value={addPersonName}
              onChange={e => setAddPersonName(e.target.value)}
              placeholder={t('Name der Person…')}
              autoFocus
              style={{
                width: '100%', padding: '10px 12px', borderRadius: 10,
                border: '1.5px solid var(--color-warm-3)',
                backgroundColor: 'var(--color-white)',
                fontFamily: 'var(--font-ui)', fontSize: 14, color: 'var(--color-text)',
                display: 'block', boxSizing: 'border-box', marginBottom: 14,
              }}
              onKeyDown={e => { if (e.key === 'Enter' && addPersonName.trim()) handleAddPersonFromMode() }}
            />
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                onClick={() => { setAddPersonModal(null); setAddPersonName('') }}
                style={{
                  flex: 1, padding: '10px 0', borderRadius: 10,
                  border: '1px solid var(--color-warm-3)', background: 'none',
                  fontFamily: 'var(--font-ui)', fontSize: 13, cursor: 'pointer',
                  color: 'var(--color-text-muted)',
                }}
              >
                {t('Abbrechen')}
              </button>
              <button
                onClick={handleAddPersonFromMode}
                disabled={!addPersonName.trim() || addingPersonBusy}
                style={{
                  flex: 2, padding: '10px 0', borderRadius: 10,
                  border: 'none',
                  backgroundColor: addPersonName.trim() && !addingPersonBusy ? 'var(--color-accent)' : 'var(--color-fill)',
                  color: addPersonName.trim() && !addingPersonBusy ? 'var(--color-on-accent)' : 'var(--color-text-tertiary)', fontFamily: 'var(--font-ui)', fontSize: 13,
                  fontWeight: 600, cursor: 'pointer',
                }}
              >
                {addingPersonBusy ? t('Wird hinzugefügt…') : t('Hinzufügen')}
              </button>
            </div>
          </div>
        </>
      )}

      {/* Remove connection modal */}
      {removeModal && (
        <>
          <div
            onClick={() => setRemoveModal(null)}
            style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.5)', zIndex: 60 }}
          />
          <div style={{
            position: 'fixed', top: '50%', left: '50%',
            transform: 'translate(-50%, -50%)',
            backgroundColor: 'var(--color-white)',
            borderRadius: 16, padding: 24, width: 300, maxWidth: '90vw',
            zIndex: 70, boxShadow: '0 8px 32px rgba(0,0,0,0.18)',
          }}>
            <h3 style={{ fontFamily: 'var(--font-ui)', fontSize: 16, fontWeight: 700, color: 'var(--color-text)', marginBottom: 6 }}>
              {t('Bereits verbunden')}
            </h3>
            <p style={{ fontFamily: 'var(--font-ui)', fontSize: 13, color: 'var(--color-text-muted)', marginBottom: 18, lineHeight: 1.5 }}>
              {t('{a} und {b} sind bereits verbunden. Verbindung entfernen?', { a: removeModal.nameA, b: removeModal.nameB })}
            </p>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                onClick={() => setRemoveModal(null)}
                style={{
                  flex: 1, padding: '10px 0', borderRadius: 10,
                  border: '1px solid var(--color-warm-3)', background: 'none',
                  fontFamily: 'var(--font-ui)', fontSize: 13, cursor: 'pointer',
                  color: 'var(--color-text-muted)',
                }}
              >
                {t('Nein')}
              </button>
              <button
                onClick={() => {
                  onDeleteConnection?.(removeModal.conn.id)
                  setRemoveModal(null)
                }}
                style={{
                  flex: 2, padding: '10px 0', borderRadius: 10,
                  border: 'none', backgroundColor: '#C0392B',
                  color: 'white', fontFamily: 'var(--font-ui)', fontSize: 13,
                  fontWeight: 600, cursor: 'pointer',
                }}
              >
                {t('Ja, entfernen')}
              </button>
            </div>
          </div>
        </>
      )}

      {/* Connection color picker */}
      {connColorPicker && (() => {
        const pickerW = 232
        const vw = window.innerWidth
        const vh = window.innerHeight
        const left = Math.min(connColorPicker.x + 8, vw - pickerW - 12)
        const top = Math.min(connColorPicker.y + 8, vh - 200)
        return (
          <>
            <div
              onClick={() => setConnColorPicker(null)}
              style={{ position: 'fixed', inset: 0, zIndex: 50 }}
            />
            <div
              onMouseDown={e => e.stopPropagation()}
              style={{
                position: 'fixed', left, top: Math.max(8, top),
                width: pickerW, zIndex: 51,
                backgroundColor: 'var(--color-white)',
                borderRadius: 16,
                boxShadow: '0 8px 32px rgba(0,0,0,0.18)',
                border: '1px solid var(--color-warm-3)',
                padding: 16,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <span style={{ fontFamily: 'var(--font-ui)', fontSize: 13, fontWeight: 700, color: 'var(--color-text)' }}>
                  {t('Verbindungsfarbe')}
                </span>
                <button onClick={() => setConnColorPicker(null)} style={{ border: 'none', background: 'none', cursor: 'pointer', display: 'flex', padding: 2, color: 'var(--color-text-muted)' }}>
                  <X size={15} />
                </button>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
                {CONN_COLORS.map(c => (
                  <button
                    key={c.hex}
                    title={t(c.label)}
                    onMouseDown={e => e.stopPropagation()}
                    onClick={() => {
                      setConnPickerDraft(c.hex)
                      setConnColors(prev => ({ ...prev, [connColorPicker.conn.id]: c.hex }))
                    }}
                    style={{
                      width: 32, height: 32, borderRadius: '50%', backgroundColor: c.hex,
                      border: connPickerDraft === c.hex ? '3px solid var(--color-text)' : '2px solid rgba(0,0,0,0.12)',
                      cursor: 'pointer', padding: 0, flexShrink: 0,
                      boxShadow: connPickerDraft === c.hex ? '0 0 0 2px white inset' : 'none',
                    }}
                  />
                ))}
              </div>
              <button
                onMouseDown={e => e.stopPropagation()}
                onClick={() => {
                  onConnectionColorChange?.(connColorPicker.conn.id, connPickerDraft)
                  setConnColorPicker(null)
                }}
                style={{
                  width: '100%',
                  padding: '10px 0', borderRadius: 10,
                  border: 'none', backgroundColor: 'var(--color-accent)',
                  color: 'var(--color-on-accent)', fontFamily: 'var(--font-ui)', fontSize: 13,
                  fontWeight: 600, cursor: 'pointer',
                }}
              >
                {t('Speichern')}
              </button>
              <button
                onMouseDown={e => e.stopPropagation()}
                onClick={() => {
                  onDeleteConnection?.(connColorPicker.conn.id)
                  setConnColorPicker(null)
                }}
                style={{
                  marginTop: 8, width: '100%',
                  padding: '9px 0', borderRadius: 10,
                  border: '1px solid #E8C0B8', backgroundColor: 'transparent',
                  color: '#C0392B', fontFamily: 'var(--font-ui)', fontSize: 13,
                  fontWeight: 600, cursor: 'pointer',
                }}
              >
                {t('Verbindung entfernen')}
              </button>
            </div>
          </>
        )
      })()}

      {/* Place-connection color picker */}
      {placeConnColorPicker && (() => {
        const pickerW = 232
        const vw = window.innerWidth
        const vh = window.innerHeight
        const left = Math.min(placeConnColorPicker.x + 8, vw - pickerW - 12)
        const top = Math.min(placeConnColorPicker.y + 8, vh - 200)
        return (
          <>
            <div onClick={() => setPlaceConnColorPicker(null)} style={{ position: 'fixed', inset: 0, zIndex: 50 }} />
            <div
              onMouseDown={e => e.stopPropagation()}
              style={{
                position: 'fixed', left, top: Math.max(8, top),
                width: pickerW, zIndex: 51,
                backgroundColor: 'var(--color-white)',
                borderRadius: 16,
                boxShadow: '0 8px 32px rgba(0,0,0,0.18)',
                border: '1px solid var(--color-warm-3)',
                padding: 16,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <span style={{ fontFamily: 'var(--font-ui)', fontSize: 13, fontWeight: 700, color: 'var(--color-text)' }}>
                  {t('Verbindungsfarbe')}
                </span>
                <button onClick={() => setPlaceConnColorPicker(null)} style={{ border: 'none', background: 'none', cursor: 'pointer', display: 'flex', padding: 2, color: 'var(--color-text-muted)' }}>
                  <X size={15} />
                </button>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
                {CONN_COLORS.map(c => (
                  <button
                    key={c.hex}
                    title={t(c.label)}
                    onMouseDown={e => e.stopPropagation()}
                    onClick={() => {
                      setPlaceConnPickerDraft(c.hex)
                      setPlaceConnColors(prev => ({ ...prev, [placeConnColorPicker.conn.id]: c.hex }))
                    }}
                    style={{
                      width: 32, height: 32, borderRadius: '50%', backgroundColor: c.hex,
                      border: placeConnPickerDraft === c.hex ? '3px solid var(--color-text)' : '2px solid rgba(0,0,0,0.12)',
                      cursor: 'pointer', padding: 0, flexShrink: 0,
                      boxShadow: placeConnPickerDraft === c.hex ? '0 0 0 2px white inset' : 'none',
                    }}
                  />
                ))}
              </div>
              <button
                onMouseDown={e => e.stopPropagation()}
                onClick={() => setPlaceConnColorPicker(null)}
                style={{
                  width: '100%',
                  padding: '10px 0', borderRadius: 10,
                  border: 'none', backgroundColor: 'var(--color-accent)',
                  color: 'var(--color-on-accent)', fontFamily: 'var(--font-ui)', fontSize: 13,
                  fontWeight: 600, cursor: 'pointer',
                }}
              >
                {t('Speichern')}
              </button>
              <button
                onMouseDown={e => e.stopPropagation()}
                onClick={() => {
                  const c = placeConnColorPicker.conn
                  onDisconnectPlacePerson?.(c.place_id, c.person_id)
                  setPlaceConnColorPicker(null)
                }}
                style={{
                  marginTop: 8, width: '100%',
                  padding: '9px 0', borderRadius: 10,
                  border: '1px solid #E8C0B8', backgroundColor: 'transparent',
                  color: '#C0392B', fontFamily: 'var(--font-ui)', fontSize: 13,
                  fontWeight: 600, cursor: 'pointer',
                }}
              >
                {t('Verbindung entfernen')}
              </button>
            </div>
          </>
        )
      })()}

      {/* Center-line color picker */}
      {centerLinePicker && (() => {
        const pickerW = 232
        const vw = window.innerWidth
        const vh = window.innerHeight
        const left = Math.min(centerLinePicker.x + 8, vw - pickerW - 12)
        const top = Math.min(centerLinePicker.y + 8, vh - 200)
        return (
          <>
            <div onClick={() => setCenterLinePicker(null)} style={{ position: 'fixed', inset: 0, zIndex: 50 }} />
            <div
              onMouseDown={e => e.stopPropagation()}
              style={{
                position: 'fixed', left, top: Math.max(8, top),
                width: pickerW, zIndex: 51,
                backgroundColor: 'var(--color-white)',
                borderRadius: 16,
                boxShadow: '0 8px 32px rgba(0,0,0,0.18)',
                border: '1px solid var(--color-warm-3)',
                padding: 16,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <span style={{ fontFamily: 'var(--font-ui)', fontSize: 13, fontWeight: 700, color: 'var(--color-text)' }}>
                  {t('Linienfarbe')}
                </span>
                <button onClick={() => setCenterLinePicker(null)} style={{ border: 'none', background: 'none', cursor: 'pointer', display: 'flex', padding: 2, color: 'var(--color-text-muted)' }}>
                  <X size={15} />
                </button>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
                {CONN_COLORS.map(c => (
                  <button
                    key={c.hex}
                    title={t(c.label)}
                    onMouseDown={e => e.stopPropagation()}
                    onClick={() => {
                      setCenterLinePickerDraft(c.hex)
                      if (centerLinePicker.placeId) {
                        setPlaceCenterLineColors(prev => ({ ...prev, [centerLinePicker.placeId]: c.hex }))
                      } else {
                        setCenterLineColors(prev => ({ ...prev, [centerLinePicker.personId]: c.hex }))
                      }
                    }}
                    style={{
                      width: 32, height: 32, borderRadius: '50%', backgroundColor: c.hex,
                      border: centerLinePickerDraft === c.hex ? '3px solid var(--color-text)' : '2px solid rgba(0,0,0,0.12)',
                      cursor: 'pointer', padding: 0, flexShrink: 0,
                      boxShadow: centerLinePickerDraft === c.hex ? '0 0 0 2px white inset' : 'none',
                    }}
                  />
                ))}
              </div>
              <button
                onMouseDown={e => e.stopPropagation()}
                onClick={() => {
                  if (!centerLinePicker.placeId) {
                    onCenterLineColorChange?.(centerLinePicker.personId, centerLinePickerDraft)
                  }
                  setCenterLinePicker(null)
                }}
                style={{
                  width: '100%', padding: '10px 0', borderRadius: 10,
                  border: 'none', backgroundColor: 'var(--color-accent)',
                  color: 'var(--color-on-accent)', fontFamily: 'var(--font-ui)', fontSize: 13,
                  fontWeight: 600, cursor: 'pointer',
                }}
              >
                {t('Speichern')}
              </button>
            </div>
          </>
        )
      })()}
    </div>
  )
}
