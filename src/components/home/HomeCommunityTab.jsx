import { useState, useEffect, lazy, Suspense } from 'react'
import { useNavigate } from 'react-router-dom'
import { Plus, Hash, MapPin, ChevronDown, ChevronUp } from 'lucide-react'
import { useCommunities } from '../../hooks/useCommunities'
import { useCommunityMembersPreview } from '../../hooks/useCommunityMembersPreview'
import { useAuth } from '../../hooks/useAuth'
import SearchField from '../common/SearchField'
import { useToast } from '../../context/ToastContext'
import { supabase } from '../../lib/supabase'
import { readCache, writeCache } from '../../lib/swrCache'
import CommunityCard from '../community/CommunityCard'
import CommunityWithSubgroups from '../community/CommunityWithSubgroups'
import { useCommunityHierarchy } from '../../hooks/useCommunityHierarchy'
import { useConversations } from '../../hooks/useConversations'
import { groupStates, orderDiscover, orderMine, orderMyRegions } from '../../lib/communityOrder'
import MyCommunityList from '../community/MyCommunityList'
import HomeSection from './HomeSection'
import SiblingsSection from './SiblingsSection'
import { useT } from '../../i18n'
import { useRefreshTick } from '../../lib/pullRefresh'

// Lazy: CreateCommunitySheet zieht AddressAutocomplete (Google-Maps-Loader)
// mit – soll erst laden, wenn der Nutzer tatsächlich "Erstellen" tippt.
const CreateCommunitySheet = lazy(() => import('../community/CommunitySheets').then(m => ({ default: m.CreateCommunitySheet })))
const JoinCommunityModal = lazy(() => import('../community/CommunitySheets').then(m => ({ default: m.JoinCommunityModal })))
const RequestJoinSheet = lazy(() => import('../community/CommunitySheets').then(m => ({ default: m.RequestJoinSheet })))

const MINE_MAX = 6 // darüber klappt „Alle anzeigen“ auf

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
          <span style={{ display: 'block', fontFamily: 'var(--font-ui)', fontSize: 14, fontWeight: 700, color: 'var(--color-text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{community.name}</span>
          <span style={{ display: 'block', fontFamily: 'var(--font-ui)', fontSize: 11.5, color: 'var(--color-text-muted)' }}>{t('{n} Mitglieder', { n: community.memberCount ?? 0 })}</span>
        </span>
      </button>
      <button
        onClick={onJoin}
        disabled={joining}
        style={{ padding: '8px 14px', borderRadius: 999, border: 'none', backgroundColor: 'var(--color-accent)', color: 'var(--color-on-accent)', fontFamily: 'var(--font-ui)', fontSize: 12.5, fontWeight: 700, cursor: joining ? 'default' : 'pointer', opacity: joining ? 0.6 : 1, flexShrink: 0 }}
      >{joining ? '…' : t('Beitreten')}</button>
    </div>
  )
}

function ToggleMore({ open, count, onClick }) {
  const { t } = useT()
  return (
    <button
      onClick={onClick}
      style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, padding: '12px', borderRadius: 12, border: '1.5px solid var(--color-border)', background: 'var(--color-bg)', color: 'var(--color-text-secondary)', fontFamily: 'var(--font-ui)', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}
    >
      {open ? <><ChevronUp size={15} />{' '}{t('Weniger anzeigen')}</> : <><ChevronDown size={15} />{' '}{t('Alle anzeigen ({n})', { n: count })}</>}
    </button>
  )
}

// Community-Tab auf Home: Geschwister finden, Suche, eigene Communities (zuletzt aktive
// zuerst), eigene Region, Entdecken, übrige Regionen (zugeklappt).
// Reihenfolge der Einträge: lib/communityOrder.js.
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
  const [showAllMine, setShowAllMine] = useState(false)
  const [regionsOpen, setRegionsOpen] = useState(false)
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
  const { communityChats } = useConversations()
  const chats = new Map(communityChats.map(c => [c.community?.id, c]))
  // Untergruppen stehen unter ihrer Obergruppe, bei einer Suche jede für sich
  // (sonst wären sie über den Namen nicht auffindbar).
  const found = myCommunities.filter(matches)
  const mine = orderMine(q ? found : found.filter(c => !c.region_key), { chats, childrenByParent, parentOf, flat: !!q })
  const shownMine = q || showAllMine ? mine : mine.slice(0, MINE_MAX)
  const myRegions = q ? [] : orderMyRegions(found.filter(c => c.region_key)).map(community => ({ community, mine: [], others: [] }))
  // Entdecken: erst manuell erstellte Communities, darunter die automatischen
  // Regions-Gruppen (Länder/Bundesländer).
  const discoverAll = allPublic.filter(c => !myIds.has(c.id)).filter(c => q || !childIds.has(c.id))
  const manualAll = orderDiscover(discoverAll.filter(c => !c.region_key))
  const regionAll = discoverAll.filter(c => c.region_key)
  const publicCommunities = (q || showAllManual) ? manualAll : manualAll.slice(0, 6)
  const countryList = orderDiscover(regionAll.filter(c => c.region_key.startsWith('country:')))
  const stateList = regionAll.filter(c => c.region_key.startsWith('state:'))
  const stateGroups = groupStates(stateList, allPublic.concat(myCommunities), new Set(myCommunities.filter(c => c.region_key).map(c => c.region_key.split(':')[1])))
  // Gibt es in einem Reiter nichts (mehr) zum Beitreten, gleich den anderen zeigen
  const shownRegionTab = regionTab === 'countries' && countryList.length === 0 ? 'states' : regionTab === 'states' && stateList.length === 0 ? 'countries' : regionTab

  const previews = useCommunityMembersPreview(publicCommunities.map(c => c.id))

  // Ohne Suchbegriff sofort/aus dem Cache, mit Suchbegriff serverseitig (entprellt).
  const tick = useRefreshTick()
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
  }, [user?.id, q, tick])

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
  }, [user?.id, requestIdsKey, tick])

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
    <div className="home-page">
      {/* Steht bewusst ganz oben. Bei der Suche nach Communities ausgeblendet, damit die Treffer oben stehen */}
      <div style={{ display: q ? 'none' : undefined }}><SiblingsSection /></div>

      <SearchField value={query} onChange={setQuery} placeholder={t('Communities suchen…')} />

      <HomeSection title={t('Meine Communities')}>
        {loading && (
          <div style={{ height: 150, borderRadius: 18, backgroundColor: 'var(--color-bg-secondary)', animation: 'pulse 1.5s ease-in-out infinite' }} />
        )}

        {!loading && mine.length === 0 && (
          <p style={{ fontFamily: 'var(--font-ui)', fontSize: 14, lineHeight: 1.5, color: 'var(--color-text-secondary)', margin: 0 }}>
            {q ? t('Keine passende eigene Community.') : t('Du bist noch in keiner Community – erstelle eine oder tritt per Code bei.')}
          </p>
        )}

        {shownMine.length > 0 && <MyCommunityList items={shownMine} chats={chats} />}
        {!q && mine.length > MINE_MAX && (
          <ToggleMore open={showAllMine} count={mine.length} onClick={() => setShowAllMine(v => !v)} />
        )}

        {!q && (
          <div style={{ display: 'flex', gap: 10 }}>
            <button
              onClick={() => setShowCreate(true)}
              style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, whiteSpace: 'nowrap', padding: '13px 6px', borderRadius: 999, border: 'none', backgroundColor: 'var(--color-accent)', color: 'var(--color-on-accent)', fontFamily: 'var(--font-ui)', fontSize: 14, fontWeight: 700, cursor: 'pointer' }}
            >
              <Plus size={16} />{' '}{t('Erstellen')}</button>
            <button
              onClick={() => setShowJoin(true)}
              style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, whiteSpace: 'nowrap', padding: '13px 6px', borderRadius: 999, border: 'none', background: 'var(--color-bg-secondary)', color: 'var(--color-text)', fontFamily: 'var(--font-ui)', fontSize: 14, fontWeight: 700, cursor: 'pointer' }}
            >
              <Hash size={15} />{' '}{t('Code eingeben')}</button>
          </div>
        )}

        {myRegions.length > 0 && <p className="mc-label">{t('Deine Region')}</p>}
        {myRegions.length > 0 && <MyCommunityList items={myRegions} chats={chats} />}
      </HomeSection>

      <HomeSection title={t('Entdecken')}>
        {loadingPublic && (
          <div style={{ height: 150, borderRadius: 18, backgroundColor: 'var(--color-bg-secondary)', animation: 'pulse 1.5s ease-in-out infinite' }} />
        )}

        {!loadingPublic && manualAll.length === 0 && (
          <p style={{ fontFamily: 'var(--font-ui)', fontSize: 13, color: 'var(--color-text-muted)', textAlign: 'center', padding: '12px 0', margin: 0 }}>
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
      </HomeSection>

      {/* Übrige Regions-Gruppen (Länder + Bundesländer): selten gebraucht, daher zugeklappt */}
      {!loadingPublic && regionAll.length > 0 && !q && !regionsOpen && (
        <div className="set-group">
          <button type="button" className="set-row mc-row" onClick={() => setRegionsOpen(true)}>
            <span className="mc-pic" style={{ background: 'var(--color-accent-light)', color: 'var(--color-accent-dark)' }}><MapPin size={20} /></span>
            <span className="mc-main"><b>{t('Weitere Regionen')}</b><small>{t('{n} Länder und Bundesländer', { n: regionAll.length })}</small></span>
            <ChevronDown size={18} color="var(--color-text-tertiary)" style={{ flexShrink: 0 }} />
          </button>
        </div>
      )}
      {!loadingPublic && regionAll.length > 0 && (q || regionsOpen) && (
        <HomeSection
          title={t('Weitere Regionen')}
          action={!q && <button type="button" className="home-sec-link" onClick={() => setRegionsOpen(false)}>{t('Weniger anzeigen')}</button>}
        >
          <div style={{ display: 'flex', gap: 6 }}>
            {[['countries', t('Länder'), countryList.length], ['states', t('Bundesländer'), stateList.length]].filter(x => x[2] > 0).map(([k, label, n]) => (
              <button key={k} onClick={() => { setRegionTab(k); setShowAllRegions(false) }}
                style={{ padding: '9px 14px', borderRadius: 999, border: 'none', backgroundColor: shownRegionTab === k ? 'var(--color-accent)' : 'var(--color-fill)', color: shownRegionTab === k ? 'var(--color-on-accent)' : 'var(--color-text)', fontFamily: 'var(--font-ui)', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>
                {label} ({n})
              </button>
            ))}
          </div>
          {shownRegionTab === 'countries' ? (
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
                  <p style={{ fontFamily: 'var(--font-ui)', fontSize: 12.5, fontWeight: 700, color: 'var(--color-text-secondary)', margin: '0 2px 6px' }}>{g.label}</p>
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
        </HomeSection>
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
