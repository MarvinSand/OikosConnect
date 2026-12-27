import { useState, useEffect, lazy, Suspense } from 'react'
import { useParams, useNavigate, useSearchParams } from 'react-router-dom'
import { useGoBack } from '../hooks/useGoBack'
import { ArrowLeft } from 'lucide-react'
import { useT } from '../i18n'
import { usePublicMap } from '../hooks/usePublicMap'
import { useSiblingsNetwork } from '../hooks/useSiblingsNetwork'
import { useSiblingsCommunities } from '../hooks/useSiblingsCommunities'
import SiblingsToggles, { loadSiblingsView, saveSiblingsView, siblingsMapTitle } from '../components/map/SiblingsToggles'
import MapCanvas from '../components/map/MapCanvas'
import { mapBackgroundStyle } from '../components/map/MapBackgroundSheet'
import OverlayPersonSheet from '../components/map/OverlayPersonSheet'
import OverlayMapPeopleSheet from '../components/map/OverlayMapPeopleSheet'
import OverlayPlaceSheet from '../components/map/OverlayPlaceSheet'
import MapPreviewSheet from '../components/map/MapPreviewSheet'
const PersonDetailSheet = lazy(() => import('../components/map/PersonDetailSheet'))

// ─── PublicMapView (Main) ─────────────────────────────────────
export default function PublicMapView() {
  const { t } = useT()
  const { id: userId, mapId } = useParams()
  const navigate = useNavigate()
  const goBack = useGoBack()
  const { map, people, connections, places, placeConnections, ownerName, linkedProfiles, overlayData, togglePersonMapOverlay, loading } = usePublicMap(userId, mapId)
  const [selectedPerson, setSelectedPerson] = useState(null)
  const [selectedOverlayPerson, setSelectedOverlayPerson] = useState(null)
  const [selectedOverlayPlace, setSelectedOverlayPlace] = useState(null)
  const [previewTarget, setPreviewTarget] = useState(null) // { userId, initialMapId }
  const [expandedOverlayBoxKeys, setExpandedOverlayBoxKeys] = useState([])
  const [selectedOverlayBoxOd, setSelectedOverlayBoxOd] = useState(null)
  // Systemkarte „Meine Geschwister in Christus": Auto-Kanten + Freunde von Freunden
  const [siblingsDepth, setSiblingsDepth] = useState(() => loadSiblingsView().depth)
  const isSiblingsMap = map?.kind === 'siblings'
  const [showSiblingEdges, setShowSiblingEdges] = useState(() => loadSiblingsView().showEdges)
  const [showSiblingCommunities, setShowSiblingCommunities] = useState(() => loadSiblingsView().showCommunities)
  const siblingsGraph = useSiblingsNetwork({ active: isSiblingsMap, depth: siblingsDepth, people, ownerId: userId, showEdges: showSiblingEdges })
  const siblingsCommunities = useSiblingsCommunities({ active: isSiblingsMap && showSiblingCommunities, ownerId: userId, people })

  useEffect(() => {
    saveSiblingsView({ depth: siblingsDepth, showEdges: showSiblingEdges, showCommunities: showSiblingCommunities })
  }, [siblingsDepth, showSiblingEdges, showSiblingCommunities])
  const [searchParams, setSearchParams] = useSearchParams()

  // Deep-link: ?openPerson=PERSON_ID → open that person's sheet (used by notifications)
  useEffect(() => {
    const personId = searchParams.get('openPerson')
    if (!personId || !people.length) return
    const person = people.find(p => p.id === personId)
    if (person) {
      setSelectedPerson(person)
      setSearchParams(prev => { prev.delete('openPerson'); return prev }, { replace: true })
    }
  }, [searchParams, people])

  if (loading) {
    return (
      <div style={{ height: '100%', display: 'flex', flexDirection: 'column', backgroundColor: 'var(--color-bg)' }}>
        <div style={headerStyle}>
          <button onClick={goBack} style={backBtn}><ArrowLeft size={20} /></button>
          <div style={{ height: 18, width: 140, borderRadius: 8, backgroundColor: 'var(--color-warm-3)' }} />
          <div style={{ width: 36 }} />
        </div>
        <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ width: 32, height: 32, borderRadius: '50%', border: '3px solid var(--color-warm-3)', borderTopColor: 'var(--color-warm-1)', animation: 'spin 0.8s linear infinite' }} />
          <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
        </div>
      </div>
    )
  }

  if (!map) {
    return (
      <div style={{ height: '100%', display: 'flex', flexDirection: 'column', backgroundColor: 'var(--color-bg)' }}>
        <div style={headerStyle}>
          <button onClick={goBack} style={backBtn}><ArrowLeft size={20} /></button>
          <span style={headerTitle}>{t('Nicht gefunden')}</span>
          <div style={{ width: 36 }} />
        </div>
        <p style={{ padding: 24, fontFamily: 'var(--font-ui)', fontSize: 14, color: 'var(--color-text-muted)', textAlign: 'center' }}>
          {t('Diese Map ist nicht verfügbar.')}
        </p>
      </div>
    )
  }

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', backgroundColor: 'var(--color-bg)' }} className="page-col">
      {/* Header */}
      <div style={headerStyle}>
        <button onClick={goBack} style={backBtn}><ArrowLeft size={20} /></button>
        <span style={headerTitle}>{siblingsMapTitle(map)}</span>
        <div style={{ width: 36 }} />
      </div>

      <div style={{ flex: 1, minHeight: 0, padding: 8, overflow: 'hidden', position: 'relative', ...mapBackgroundStyle(map) }}>
        <MapCanvas
          userName={ownerName}
          centerName={map?.center_name}
          centerColor={map?.center_color}
          people={people}
          connections={isSiblingsMap ? [...connections, ...siblingsGraph.connections] : connections}
          places={isSiblingsMap ? [...places, ...siblingsCommunities.virtualPlaces] : places}
          placeConnections={isSiblingsMap ? [...placeConnections, ...siblingsCommunities.placeConnections] : placeConnections}
          overlayData={isSiblingsMap ? [...siblingsGraph.overlayData, ...siblingsCommunities.overlayData] : overlayData}
          onPlaceClick={(pl) => pl.is_virtual && navigate(`/community/${pl.community_id}`)}
          onPersonClick={setSelectedPerson}
          onOverlayPersonClick={(op) => (
            op.is_virtual ? navigate(`/user/${op.user_id}`) : setSelectedOverlayPerson(op)
          )}
          onOverlayPlaceClick={setSelectedOverlayPlace}
          readOnly
          ownerDisconnectedIds={new Set(people.filter(p => p.owner_disconnected).map(p => p.id))}
          onPreviewPersonMap={userId => setPreviewTarget({ userId, initialMapId: null })}
          expandedOverlayBoxKeys={expandedOverlayBoxKeys}
          onToggleOverlayBoxExpanded={key => setExpandedOverlayBoxKeys(prev => (
            prev.includes(key) ? prev.filter(k => k !== key) : [...prev, key]
          ))}
          onOverlayBoxClick={setSelectedOverlayBoxOd}
        />
        {isSiblingsMap && (
          <SiblingsToggles
            depth={siblingsDepth} onDepth={setSiblingsDepth}
            showEdges={showSiblingEdges} onShowEdges={setShowSiblingEdges}
            showCommunities={showSiblingCommunities} onShowCommunities={setShowSiblingCommunities}
            friendCount={people.length}
            furtherCount={siblingsGraph.overlayData.reduce((n, g) => n + (g.persons?.length || 0), 0)}
            communityCount={siblingsCommunities.communityTotal}
            loadingMore={siblingsGraph.loadingMore}
            liftAboveNav={false}
          />
        )}
      </div>

      {selectedPerson && (
        <Suspense fallback={null}><PersonDetailSheet
          person={selectedPerson}
          onClose={() => setSelectedPerson(null)}
          connections={connections}
          people={people}
          places={places}
          placeConnections={placeConnections}
          overlayData={overlayData}
          mapOwnerName={ownerName}
          ownerDisconnected={selectedPerson.owner_disconnected ?? false}
          linkedProfile={selectedPerson.linked_user_id ? linkedProfiles[selectedPerson.linked_user_id] || null : null}
          onOverlayPreview={togglePersonMapOverlay}
        /></Suspense>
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
      {previewTarget && (
        <MapPreviewSheet userId={previewTarget.userId} initialMapId={previewTarget.initialMapId} onClose={() => setPreviewTarget(null)} />
      )}
    </div>
  )
}

const headerStyle = {
  backgroundColor: 'var(--color-white)',
  borderBottom: '1px solid var(--color-warm-3)',
  padding: '14px 16px',
  display: 'flex', alignItems: 'center', justifyContent: 'space-between',
  position: 'sticky', top: 0, zIndex: 5, flexShrink: 0,
}
const backBtn = { border: 'none', background: 'none', cursor: 'pointer', padding: 4, color: 'var(--color-text)', display: 'flex', alignItems: 'center' }
const headerTitle = { fontFamily: 'var(--font-ui)', fontSize: 16, fontWeight: 600, color: 'var(--color-text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1, textAlign: 'center', margin: '0 8px' }
