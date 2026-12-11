import { useState, useEffect, lazy, Suspense } from 'react'
import { useNavigate } from 'react-router-dom'
import { Plus, Compass, Hash, Search, X, MapPin, ChevronDown, ChevronUp } from 'lucide-react'
import { useCommunities } from '../../hooks/useCommunities'
import { useCommunityMembersPreview } from '../../hooks/useCommunityMembersPreview'
import { useAuth } from '../../hooks/useAuth'
import { useToast } from '../../context/ToastContext'
import { supabase } from '../../lib/supabase'
import { readCache, writeCache } from '../../lib/swrCache'
import CommunityCard from '../community/CommunityCard'
import CommunityWithSubgroups from '../community/CommunityWithSubgroups'
import { useCommunityHierarchy } from '../../hooks/useCommunityHierarchy'
import SiblingsSection from './SiblingsSection'
import { useT } from '../../i18n'

// Lazy: CreateCommunitySheet zieht AddressAutocomplete (Google-Maps-Loader)
// mit – soll erst laden, wenn der Nutzer tatsächlich "Erstellen" tippt.
const CreateCommunitySheet = lazy(() => import('../community/CommunitySheets').then(m => ({ default: m.CreateCommunitySheet })))
const JoinCommunityModal = lazy(() => import('../community/CommunitySheets').then(m => ({ default: m.JoinCommunityModal })))
const RequestJoinSheet = lazy(() => import('../community/CommunitySheets').then(m => ({ default: m.RequestJoinSheet })))

const sectionLabel = {
  fontFamily: 'Lora, serif', fontSize: 11, fontWeight: 700, color: 'var(--color-text-muted)',
  textTransform: 'uppercase', letterSpacing: '0.6px', margin: 0,
}

// Kompakte Zeile für Regions-Gruppen (Land / Bundesland)
function RegionRow({ community, joining, onOpen, onJoin }) {
  const { t } = useT()
  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: 12, padding: '10px 12px', borderRadius: 14,
      border: '1px solid var(--color-border)', backgroundColor: 'var(--color-bg)',
    }}>
      <button
        onClick={onOpen}
        style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 12, border: 'none', background: 'none', padding: 0, cursor: 'pointer', textAlign: 'left' }}
      >
        <span style={{ width: 38, height: 38, borderRadius: 12, flexShrink: 0, backgroundColor: 'var(--color-accent-light)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <MapPin size={18} color="var(--color-accent-dark)" />
        </span>
        <span style={{ minWidth: 0 }}>
          <span style={{ display: 'block', fontFamily: 'Lora, serif', fontSize: 14, fontWeight: 700, color: 'var(--color-text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{community.name}</span>
          <span style={{ display: 'block', fontFamily: 'Lora, serif', fontSize: 11.5, color: 'var(--color-text-muted)' }}>{t('{n} Mitglieder', { n: community.memberCount ?? 0 })}</span>
        </span>
      </button>
      <button
        onClick={onJoin}
        disabled={joining}
        style={{ padding: '8px 14px', borderRadius: 999, border: 'none', backgroundColor: 'var(--color-accent)', color: '#fff', fontFamily: 'Lora, serif', fontSize: 12.5, fontWeight: 700, cursor: joining ? 'default' : 'pointer', opacity: joining ? 0.6 : 1, flexShrink: 0 }}
      >{joining ? '…' : t('Beitreten')}</button>
    </div>
  )
}

function ToggleMore({ open, count, onClick }) {
  const { t } = useT()
  return (
    <button
      onClick={onClick}
      style={{ marginTop: 10, width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, padding: '10px', borderRadius: 12, border: '1.5px solid var(--color-border)', background: 'var(--color-bg)', color: 'var(--color-text-secondary)', fontFamily: 'Lora, serif', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}
    >
      {open ? <><ChevronUp size={15} />{' '}{t('Weniger anzeigen')}</> : <><ChevronDown size={15} />{' '}{t('Alle anzeigen ({n})', { n: count })}</>}
    </button>
  )
}

// Community-Tab auf Home: eigene Communities, öffentliche zum Beitreten,
// und ein Sprung zum Geschwister-Tab.
export default function HomeCommunityTab() {
  const { t } = useT()
  const navigate = useNavigate()
  const { user } = useAuth()
  const { showToast } = useToast()
  const { myCommunities, loading } = useCommunities()
  // Öffentliche Communities: sofort aus dem Cache, parallel zu den eigenen
  // laden (früher erst NACH useCommunities, dann noch ein zweiter Request).
  const [cachedPublic] = useState(() => readCache(user?.id, 'homeDiscoverCommunities'))
  const [allPublic, setAllPublic] = useState(cachedPublic ?? [])
  const [loadingPublic, setLoadingPublic] = useState(!cachedPublic)
  const [query, setQuery] = useState('')
  const [showAllManual, setShowAllManual] = useState(false)
  const [showAllRegions, setShowAllRegions] = useState(false)
  const [regionTab, setRegionTab] = useState('countries')
  const q = query.trim()
  const [joining, setJoining] = useState(null)
  const [showCreate, setShowCreate] = useState(false)
  const [showJoin, setShowJoin] = useState(false)
  const [requestTarget, setRequestTarget] = useState(null)
  const [requestedIds, setRequestedIds] = useState(new Set())

  const { childrenByParent, parentOf, childIds } = useCommunityHierarchy()
  const myIds = new Set(myCommunities.map(c => c.id))
  const matches = (c) => !q || `${c.name} ${c.description || ''}`.toLowerCase().includes(q.toLowerCase())
  // Untergruppen stehen nicht einzeln da, sondern unter ihrer Obergruppe
  // (nur ohne Suche – sonst wären sie über den Namen nicht auffindbar).
  const nestedHere = (c, listIds) => !q && parentOf.has(c.id) && listIds.has(parentOf.get(c.id).id)
  const shownMine = myCommunities.filter(matches).filter(c => !nestedHere(c, myIds))
  // Entdecken: erst manuell erstellte Communities, darunter die automatischen
  // Regions-Gruppen (Länder/Bundesländer).
  const discoverAll = allPublic.filter(c => !myIds.has(c.id)).filter(c => q || !childIds.has(c.id))
  const manualAll = discoverAll.filter(c => !c.region_key)
  const regionAll = discoverAll.filter(c => c.region_key)
  const publicCommunities = (q || showAllManual) ? manualAll : manualAll.slice(0, 6)
  const countryList = regionAll.filter(c => c.region_key.startsWith('country:'))
  const stateList = regionAll.filter(c => c.region_key.startsWith('state:'))
  // Bundesländer nach Land gruppiert (Länder-Kopf: Name der Länder-Gruppe, sonst Code)
  const stateGroups = (() => {
    const byCode = new Map()
    for (const c of stateList) {
      const code = c.region_key.split(':')[1]
      if (!byCode.has(code)) byCode.set(code, [])
      byCode.get(code).push(c)
    }
    const countryName = code => allPublic.concat(myCommunities).find(x => x.region_key === `country:${code}`)?.name || code
    return [...byCode.entries()]
      .map(([code, items]) => ({ code, label: countryName(code), items }))
      .sort((x, y) => x.label.localeCompare(y.label))
  })()

  const previews = useCommunityMembersPreview([
    ...shownMine.map(c => c.id),
    ...publicCommunities.map(c => c.id),
  ])

  // Ohne Suchbegriff sofort/aus dem Cache, mit Suchbegriff serverseitig (entprellt).
  useEffect(() => {
    let cancelled = false
    const timer = setTimeout(async () => {
      const { data, error } = await supabase.rpc('get_discover_communities', { p_query: q || null })
      if (cancelled) return
      if (!error) {
        const list = (data || []).map(({ member_count, ...c }) => ({ ...c, memberCount: Number(member_count) }))
        setAllPublic(list)
        if (!q) writeCache(user?.id, 'homeDiscoverCommunities', list)
      }
      setLoadingPublic(false)
    }, q ? 300 : 0)
    return () => { cancelled = true; clearTimeout(timer) }
  }, [user?.id, q])

  // Eigene offene Anfragen → Button zeigt „Angefragt“ (auch nach Neustart).
  const requestIdsKey = publicCommunities.filter(c => c.join_mode === 'request').map(c => c.id).join(',')
  useEffect(() => {
    if (!user || !requestIdsKey) return
    supabase
      .from('community_join_requests')
      .select('community_id')
      .eq('user_id', user.id)
      .eq('status', 'pending')
      .in('community_id', requestIdsKey.split(','))
      .then(({ data }) => { if (data) setRequestedIds(new Set(data.map(r => r.community_id))) })
  }, [user?.id, requestIdsKey])

  async function handleJoin(community) {
    // „Mit Anfrage“-Communities: nie direkt eintragen (RLS lehnt das ab),
    // sondern Anfrage an die Admins schicken.
    if (community.join_mode === 'request') {
      setRequestTarget(community)
      return
    }
    setJoining(community.id)
    const { error } = await supabase
      .from('community_members')
      .insert({ community_id: community.id, user_id: user.id, role: 'member' })
    setJoining(null)
    if (!error) {
      showToast(t('Willkommen in {name}!', { name: community.name }))
      navigate(`/community/${community.id}`)
    } else {
      showToast(t('Fehler beim Beitreten'), 'error')
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 28, minWidth: 0, maxWidth: '100%' }}>
      {/* Geschwister direkt oben (wenige, „Alle anzeigen“ für die volle Liste) */}
      <SiblingsSection />

      {/* Erstellen / Beitreten */}
      <div style={{ display: 'flex', gap: 10 }}>
        <button
          onClick={() => setShowCreate(true)}
          style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, padding: '13px', borderRadius: 12, border: 'none', backgroundColor: 'var(--color-warm-1)', color: 'var(--color-bg)', fontFamily: 'Lora, serif', fontSize: 13.5, fontWeight: 600, cursor: 'pointer' }}
        >
          <Plus size={15} />{' '}{t('Erstellen')}</button>
        <button
          onClick={() => setShowJoin(true)}
          style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, padding: '13px', borderRadius: 12, border: '1.5px solid var(--color-border)', background: 'var(--color-bg)', color: 'var(--color-text)', fontFamily: 'Lora, serif', fontSize: 13.5, fontWeight: 600, cursor: 'pointer' }}
        >
          <Hash size={15} />{' '}{t('Beitreten')}</button>
      </div>

      {/* Suche */}
      <div style={{ position: 'relative' }}>
        <Search size={16} color="var(--color-text-muted)" style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }} />
        <input
          type="search"
          value={query}
          onChange={e => setQuery(e.target.value)}
          placeholder={t('Communities suchen…')}
          aria-label={t('Communities suchen…')}
          style={{
            width: '100%', boxSizing: 'border-box', padding: '12px 40px 12px 38px', borderRadius: 14,
            border: '1.5px solid var(--color-border)', backgroundColor: 'var(--color-bg-secondary)',
            fontFamily: 'Lora, serif', fontSize: 14, color: 'var(--color-text)', outline: 'none',
          }}
        />
        {query && (
          <button
            onClick={() => setQuery('')}
            aria-label={t('Löschen')}
            style={{ position: 'absolute', right: 6, top: '50%', transform: 'translateY(-50%)', width: 32, height: 32, borderRadius: '50%', border: 'none', background: 'transparent', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--color-text-muted)' }}
          ><X size={16} /></button>
        )}
      </div>

      {/* Meine Communities */}
      <div>
        <p style={{ ...sectionLabel, marginBottom: 12 }}>{t('Meine Communities')}</p>

        {loading && (
          <div style={{ height: 150, borderRadius: 18, backgroundColor: 'var(--color-bg-secondary)', animation: 'pulse 1.5s ease-in-out infinite' }} />
        )}

        {!loading && myCommunities.length === 0 && (
          <p style={{ fontFamily: 'Lora, serif', fontSize: 13, color: 'var(--color-text-muted)', textAlign: 'center', padding: '8px 0 4px', margin: 0 }}>{t('Du bist noch in keiner Community – erstelle eine oder tritt per Code bei.')}</p>
        )}

        {!loading && myCommunities.length > 0 && shownMine.length === 0 && (
          <p style={{ fontFamily: 'Lora, serif', fontSize: 13, color: 'var(--color-text-muted)', textAlign: 'center', padding: '8px 0 4px', margin: 0 }}>{t('Keine passende eigene Community.')}</p>
        )}

        {!loading && shownMine.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {shownMine.map(c => (
              <CommunityWithSubgroups key={c.id} subgroups={q ? [] : (childrenByParent.get(c.id) || [])}>
                <CommunityCard
                  community={c}
                  members={previews[c.id] || []}
                  variant="member"
                  parentName={parentOf.get(c.id)?.name}
                  onOpen={() => navigate(`/community/${c.id}`)}
                />
              </CommunityWithSubgroups>
            ))}
          </div>
        )}
      </div>

      {/* Entdecken: erst selbst erstellte Communities */}
      <div>
        <p style={{ ...sectionLabel, display: 'flex', alignItems: 'center', gap: 5, marginBottom: 12 }}>
          <Compass size={12} />{' '}{t('Entdecken')}</p>

        {loadingPublic && (
          <div style={{ height: 150, borderRadius: 18, backgroundColor: 'var(--color-bg-secondary)', animation: 'pulse 1.5s ease-in-out infinite' }} />
        )}

        {!loadingPublic && manualAll.length === 0 && (
          <p style={{ fontFamily: 'Lora, serif', fontSize: 13, color: 'var(--color-text-muted)', textAlign: 'center', padding: '12px 0', margin: 0 }}>
            {q ? t('Keine passenden Communities gefunden.') : t('Aktuell keine öffentlichen Communities verfügbar.')}
          </p>
        )}

        {!loadingPublic && publicCommunities.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {publicCommunities.map(c => (
              <CommunityWithSubgroups key={c.id} subgroups={q ? [] : (childrenByParent.get(c.id) || [])}>
                <CommunityCard
                  community={c}
                  members={previews[c.id] || []}
                  variant="discover"
                  parentName={parentOf.get(c.id)?.name}
                  onOpen={() => navigate(`/community/${c.id}`)}
                  onJoin={handleJoin}
                  joining={joining === c.id}
                  requested={requestedIds.has(c.id)}
                />
              </CommunityWithSubgroups>
            ))}
          </div>
        )}

        {!q && manualAll.length > 6 && (
          <ToggleMore open={showAllManual} count={manualAll.length} onClick={() => setShowAllManual(v => !v)} />
        )}
      </div>

      {/* Regionen (automatische Regions-Gruppen: Länder + Bundesländer/Gebiete) */}
      {!loadingPublic && regionAll.length > 0 && (
        <div>
          <p style={{ ...sectionLabel, display: 'flex', alignItems: 'center', gap: 5, marginBottom: 10 }}>
            <MapPin size={12} />{' '}{t('Regionen')}</p>
          <div style={{ display: 'flex', gap: 6, marginBottom: 12 }}>
            {[['countries', t('Länder'), countryList.length], ['states', t('Bundesländer'), stateList.length]].map(([k, label, n]) => (
              <button key={k} onClick={() => { setRegionTab(k); setShowAllRegions(false) }}
                style={{ padding: '7px 14px', borderRadius: 999, border: regionTab === k ? 'none' : '1.5px solid var(--color-border)', backgroundColor: regionTab === k ? 'var(--color-accent)' : 'var(--color-bg)', color: regionTab === k ? '#fff' : 'var(--color-text-secondary)', fontFamily: 'Lora, serif', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>
                {label} · {n}
              </button>
            ))}
          </div>
          {regionTab === 'countries' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {(showAllRegions ? countryList : countryList.slice(0, 6)).map(c => (
                <RegionRow key={c.id} community={c} joining={joining === c.id}
                  onOpen={() => navigate(`/community/${c.id}`)} onJoin={() => handleJoin(c)} />
              ))}
              {countryList.length > 6 && (
                <ToggleMore open={showAllRegions} count={countryList.length} onClick={() => setShowAllRegions(v => !v)} />
              )}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {stateGroups.map(g => (
                <div key={g.code}>
                  <p style={{ fontFamily: 'Lora, serif', fontSize: 12.5, fontWeight: 700, color: 'var(--color-text-secondary)', margin: '0 2px 6px' }}>{g.label}</p>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {g.items.map(c => (
                      <RegionRow key={c.id} community={c} joining={joining === c.id}
                        onOpen={() => navigate(`/community/${c.id}`)} onJoin={() => handleJoin(c)} />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <Suspense fallback={null}>
        {showCreate && <CreateCommunitySheet onClose={() => setShowCreate(false)} />}
        {showJoin && <JoinCommunityModal onClose={() => setShowJoin(false)} />}
        {requestTarget && (
          <RequestJoinSheet
            community={requestTarget}
            onClose={() => setRequestTarget(null)}
            onSent={(id) => setRequestedIds(prev => new Set(prev).add(id))}
          />
        )}
      </Suspense>
    </div>
  )
}
