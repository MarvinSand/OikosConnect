import { Fragment, lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { HandHeart, Layers, PenLine, Plus, Search, SlidersHorizontal, X } from 'lucide-react'
import AppHeader from '../components/layout/AppHeader'
import SearchField from '../components/common/SearchField'
import BodyPortal from '../components/common/BodyPortal'
import AnchoredMenu from '../components/common/AnchoredMenu'
import DateFilterControl from '../components/ui/DateFilterControl'
import PostCard from '../components/feed/PostCard'
import ShareSheet from '../components/feed/ShareSheet'
import FeedPostSheet from '../components/feed/FeedPostSheet'
import CreatePrayerSheet from '../components/prayer/CreatePrayerSheet'
import { usePrayerCards } from '../components/prayer/PrayerCardList'
import KindPills from '../components/foryou/KindPills'
import QuickTiles from '../components/foryou/QuickTiles'
import PrayerFilters, { filterPrayers, filtersActive, NO_FILTERS } from '../components/foryou/PrayerFilters'
import FeedOptions, { FeedOptionsSheet } from '../components/foryou/FeedOptions'
import { useAuth } from '../hooks/useAuth'
import { useFeed } from '../hooks/useFeed'
import { useFeedView } from '../hooks/useFeedView'
import { useHideOnScroll } from '../hooks/useHideOnScroll'
import { useMarkSeen } from '../hooks/useNavCounts'
import { usePersonalPrayer } from '../hooks/usePersonalPrayer'
import { fetchSiblingIds, usePrayerFeed } from '../hooks/usePrayerFeed'
import { usePrayerGoals } from '../hooks/usePrayerGoals'
import { useStreak } from '../hooks/useStreak'
import { useToast } from '../context/ToastContext'
import { FEED_KINDS, kindInfo, postKind, prayerGroup, PRAYER_CIRCLES, PRAYER_KIND } from '../lib/feedKinds'
import { EMPTY_DATE_FILTER, isDateFilterActive, matchesDateFilter } from '../lib/dateFilter'
import { feedPath } from '../lib/prayerFeedRoute'
import { KIND_OIKOS, KIND_PERSONAL } from '../lib/prayerModel'
import { useT } from '../i18n'
import '../components/feed/kind.css'
import '../components/foryou/foryou.css'

const PrayerListsSheet = lazy(() => import('../components/prayer/PrayerListsSheet'))
const PrayerModeSetupSheet = lazy(() => import('../components/prayer/PrayerModeSetupSheet'))
const GuidedPrayerMode = lazy(() => import('../components/prayer/GuidedPrayerMode'))

const STEP = 20 // so viele Karten kommen beim Scrollen dazu

// ════════════════════════════════════════════════════════════════════════
// „Für dich“: Beiträge und Gebete in EINEM Feed
// ════════════════════════════════════════════════════════════════════════
// view (aus der Adresse, siehe lib/prayerFeedRoute):
//   'all'    alles nach Datum gemischt – was dazugehört, bestimmt „Dein Feed“ (useFeedView)
//   'gebet'  nur Gebete, mit Filtern (PrayerFilters)
//   sonst    nur diese Art von Beitrag
export default function ForYou() {
  const { t } = useT()
  const { user } = useAuth()
  const { showToast } = useToast()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [searchParams, setSearchParams] = useSearchParams()
  const show = searchParams.get('show')
  const view = pathname === '/prayers' ? PRAYER_KIND : FEED_KINDS.some(k => k.key === show) && show !== PRAYER_KIND ? show : 'all'

  const scrollRef = useRef(null)
  const topRef = useRef(null)
  const fabRef = useRef(null)
  const fabHidden = useHideOnScroll(topRef)
  const { live } = useStreak()
  useMarkSeen(view === PRAYER_KIND ? null : 'feed')
  useMarkSeen(view === 'all' || view === PRAYER_KIND ? 'prayers' : null)

  // ── Daten ──────────────────────────────────────────────────
  const feedView = useFeedView()
  const mix = feedView.view
  // Antworten auf die Frage des Tages stehen in der DB unter „sonstiges“, deshalb filtert „Fragen“ hier
  const feed = useFeed(['all', PRAYER_KIND, 'frage'].includes(view) ? 'all' : view)
  const { prayers, loading: prayersLoading, reload } = usePrayerFeed()
  const siblingIds = useSiblingIds(view === 'all' && mix.authors === 'siblings')
  const { createRequest } = usePersonalPrayer()
  const { createGoal, publicGoals, myGoals, communityGoals, sharedGoals } = usePrayerGoals()
  const goalByKey = useMemo(() => new Map(
    [...publicGoals, ...sharedGoals, ...communityGoals, ...myGoals]
      .filter(g => g?.personal_prayer_request_id)
      .map(g => [`${KIND_PERSONAL}:${g.personal_prayer_request_id}`, g]),
  ), [publicGoals, sharedGoals, communityGoals, myGoals])
  const cards = usePrayerCards(prayers, { goalByKey, onChanged: reload, onOpenGoal: g => navigate(`/goals/${g.id}`) })

  // ── Suche und Filter ───────────────────────────────────────
  const [searching, setSearching] = useState(false)
  const [query, setQuery] = useState('')
  const [dateFilter, setDateFilter] = useState(EMPTY_DATE_FILTER)
  const [filters, setFilters] = useState(NO_FILTERS)
  const q = query.trim().toLowerCase()
  const searchActive = q.length > 0 || isDateFilterActive(dateFilter)
  const found = (date, ...texts) => matchesDateFilter(date, dateFilter) && (!q || texts.filter(Boolean).join(' ').toLowerCase().includes(q))

  const searchedPrayers = prayers.filter(p => found(p.createdAt, p.title, p.description, p.author?.full_name, p.author?.username, p.personName))
  const shownPrayers = view === PRAYER_KIND
    ? filterPrayers(searchedPrayers, filters, { uid: user?.id, goalByKey })
    : view === 'all' && !mix.off.includes(PRAYER_KIND)
      ? searchedPrayers.filter(p => !mix.prayersOff.includes(prayerGroup(p, user?.id)) && (mix.answered || !p.isAnswered))
      : []

  const wantsPosts = view !== PRAYER_KIND && !(view === 'all' && FEED_KINDS.every(k => k.key === PRAYER_KIND || mix.off.includes(k.key)))
  const shownPosts = !wantsPosts ? [] : feed.posts.filter(p => {
    const kind = postKind(p)
    if (view === 'all' ? mix.off.includes(kind) : kind !== view) return false
    if (view === 'all' && mix.authors === 'siblings' && p.author_id !== user?.id && !siblingIds?.has(p.author_id)) return false
    return found(p.created_at, p.title, p.body, p.bible_reference, p.bible_verse, p.profiles?.full_name, p.profiles?.username)
  })

  // ── Mischen ────────────────────────────────────────────────
  // Beiträge kommen seitenweise, Gebete auf einmal. Gebete, die älter sind als der letzte
  // geladene Beitrag, warten auf die nächste Seite – sonst rutschten Beiträge später dazwischen.
  const morePosts = wantsPosts && feed.hasMore
  const horizon = morePosts && feed.posts.length ? new Date(feed.posts[feed.posts.length - 1].created_at) : null
  const items = [
    ...shownPosts.map(post => ({ key: `post:${post.id}`, at: new Date(post.created_at), post })),
    ...shownPrayers.map(prayer => ({ key: prayer.key, at: new Date(prayer.createdAt), prayer })).filter(x => !horizon || x.at >= horizon),
  ].sort((a, b) => b.at - a.at)
  const [limit, setLimit] = useState(STEP)
  const visible = items.slice(0, limit)
  const loading = (wantsPosts && feed.loading) || ((view === 'all' ? !mix.off.includes(PRAYER_KIND) : view === PRAYER_KIND) && prayersLoading)
    || (wantsPosts && view === 'all' && mix.authors === 'siblings' && !siblingIds)
  const more = items.length > limit || morePosts

  // Weiter unten nachladen. Der Beobachter wird nach jeder Änderung neu gesetzt: Bleibt das
  // Ende sichtbar (Filter lässt wenig übrig), geht es von selbst weiter.
  const endRef = useRef(null)
  const nextRef = useRef(null)
  nextRef.current = () => (items.length > limit ? setLimit(n => n + STEP) : feed.loadMore())
  useEffect(() => {
    if (loading || !more || !endRef.current) return undefined
    const obs = new IntersectionObserver(e => { if (e[0].isIntersecting) nextRef.current() }, { root: scrollRef.current, rootMargin: '500px' })
    obs.observe(endRef.current)
    return () => obs.disconnect()
  }, [loading, more, limit, items.length, feed.posts.length, view])

  function toTop() { scrollRef.current?.scrollTo({ top: 0 }); setLimit(STEP) }
  function select(next) {
    if (next === view) return scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' })
    toTop()
    navigate(feedPath(next), { replace: true })
  }
  function closeSearch() { setSearching(false); setQuery(''); setDateFilter(EMPTY_DATE_FILTER) }

  // ── Fenster ────────────────────────────────────────────────
  const [sheet, setSheet] = useState(null) // 'options' | 'lists' | 'mode' | 'prayer' | 'post' | 'menu'
  const [sharePost, setSharePost] = useState(null)
  const [modeItems, setModeItems] = useState(null)
  const close = () => setSheet(null)

  function openQuick(key) {
    if (key === 'live') navigate('/live')
    else if (key === 'saved') navigate('/feed/saved')
    else setSheet(key)
  }
  function onCreate() {
    if (view === PRAYER_KIND) setSheet('prayer')
    else setSheet(view === 'all' ? 'menu' : 'post')
  }

  // Links von außen: ?open=mode|lists · ?view=goals · ?create=1 · ?compose=1
  useEffect(() => {
    const open = searchParams.get('open')
    const params = ['open', 'view', 'create', 'compose']
    if (!params.some(p => searchParams.has(p))) return
    if (open === 'mode' || open === 'lists') setSheet(open)
    if (searchParams.get('view') === 'goals') setFilters({ ...NO_FILTERS, goals: true })
    if (searchParams.get('create') === '1') setSheet('prayer')
    if (searchParams.get('compose') === '1') setSheet('post')
    params.forEach(p => searchParams.delete(p))
    setSearchParams(searchParams, { replace: true })
  }, [searchParams, setSearchParams])

  // ?focus=<id>: zum Gebet springen und es kurz aufleuchten lassen. Ist es hier nicht dabei
  // (z. B. nur noch über seine eigene Seite erreichbar), dorthin.
  const focusId = searchParams.get('focus')
  const [glowId, setGlowId] = useState(null)
  useEffect(() => {
    if (!focusId || prayersLoading) return
    const target = prayers.find(p => p.id === focusId)
    if (!target) { navigate(`/prayer/${focusId}`, { replace: true }); return }
    const at = items.findIndex(x => x.prayer?.id === focusId)
    if (at < 0) { setFilters({ ...NO_FILTERS, status: 'all' }); closeSearch(); return }
    if (at >= limit) { setLimit(at + STEP); return }
    const el = document.getElementById('prayer-' + focusId)
    if (!el) return
    el.scrollIntoView({ behavior: 'smooth', block: 'center' })
    setGlowId(focusId)
    searchParams.delete('focus')
    setSearchParams(searchParams, { replace: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusId, prayersLoading, items.length, limit])
  useEffect(() => {
    if (!glowId) return undefined
    const timer = setTimeout(() => setGlowId(null), 2300)
    return () => clearTimeout(timer)
  }, [glowId])

  // ── Schreiben ──────────────────────────────────────────────
  async function createPost(data) {
    close()
    const ok = await feed.createPost(data)
    showToast(ok ? t('Post geteilt 🙌') : t('Fehler beim Posten'), ok ? undefined : 'error')
  }
  async function deletePost(id) {
    if (!window.confirm(t('Post wirklich löschen?'))) return
    await feed.deletePost(id)
    showToast(t('Post gelöscht'), 'info')
  }
  async function createPrayer(data) {
    // Fehler nicht schlucken – das Fenster zeigt die echte Ursache an
    const created = await createRequest(data)
    reload()
    return created
  }
  const createPrayerGoal = (payload, linked) => createGoal({
    ...payload,
    personalPrayerRequestId: linked && !linked.person_id ? linked.id : null,
    prayerRequestId: linked?.person_id ? linked.id : null,
  })

  // Gebetsmodus aus der Auswahl heraus: genau die offenen Gebete, die gerade im Feed stehen
  const modeSource = shownPrayers.filter(p => !p.isAnswered).map(p => ({
    type: p.kind === KIND_OIKOS ? 'oikos' : 'personal',
    request: { ...p.raw, profiles: p.author || p.raw?.profiles || (p.personName ? { full_name: p.personName } : null) },
    ampel: null,
  }))
  const modeLabel = view === PRAYER_KIND ? PRAYER_CIRCLES.find(c => c.key === filters.circle)?.label : t('Für dich')

  const quick = <QuickTiles off={mix.quickOff} live={live} onOpen={openQuick} />
  const showTiles = (view === 'all' || view === PRAYER_KIND) && !searchActive

  return (
    <div className="fy h-full flex flex-col bg-bg page-col">
      <AppHeader />

      <div className="fy-bar" data-tour="feed-bar">
        <KindPills active={view} off={mix.off} onSelect={select} />
        <button className="fy-tool" aria-label={t('Suchen')} aria-expanded={searching} onClick={() => (searching ? closeSearch() : setSearching(true))}>
          {searching ? <X size={18} strokeWidth={2.3} /> : <Search size={18} strokeWidth={2.3} />}
        </button>
        <button className="fy-tool fy-only-small" aria-label={t('Feed anpassen')} data-on={feedView.customized} onClick={() => setSheet('options')}>
          <SlidersHorizontal size={18} strokeWidth={2.3} />
        </button>
      </div>

      {searching && (
        <div className="fy-search">
          <div className="fy-search-row"><SearchField autoFocus value={query} onChange={setQuery} placeholder={view === PRAYER_KIND ? t('Gebet suchen…') : t('Gebete und Beiträge suchen…')} /></div>
          <DateFilterControl value={dateFilter} onChange={setDateFilter} />
        </div>
      )}

      <div ref={scrollRef} className="flex-1 min-h-0 overflow-y-auto hide-scrollbar mobile-nav-padding">
        <div ref={topRef} className="fy-body">
          <main style={{ minWidth: 0 }}>
            {showTiles && <div className="fy-only-small">{quick}</div>}
            {view === PRAYER_KIND && (loading || prayers.length > 0) && (
              <PrayerFilters
                prayers={searchedPrayers} filters={filters} onChange={f => { setFilters(f); setLimit(STEP) }}
                uid={user?.id} goalByKey={goalByKey} count={shownPrayers.length} loading={loading}
              />
            )}

            {loading ? [0, 1, 2].map(i => <div key={i} className="fy-ghost animate-pulse" aria-hidden><i /><span><b /><b /></span></div>) : (
              <>
                {visible.map(({ key, post, prayer }) => (
                  <Fragment key={key}>
                    {prayer ? <div className={prayer.id === glowId ? 'fy-glow' : undefined}>{cards.render(prayer, { variant: 'feed' })}</div> : (
                      <PostCard
                        post={post} currentUserId={user?.id}
                        onReact={feed.reactToPost} onDelete={deletePost} onRepost={feed.toggleRepost}
                        onBookmark={feed.removeBookmark} onBookmarkSaved={feed.markBookmarked}
                        onClick={p => navigate(`/feed/post/${p.id}`)} onShare={setSharePost}
                      />
                    )}
                  </Fragment>
                ))}
                {more && <div ref={endRef} style={{ height: 40 }} />}
                {!more && !items.length && (
                  <Empty view={view} filtered={searchActive || (view === PRAYER_KIND && filtersActive(filters))} custom={view === 'all' && feedView.customized}
                    onReset={() => { closeSearch(); setFilters(NO_FILTERS) }} onCustomize={feedView.reset} onCreate={() => setSheet(view === PRAYER_KIND || view === 'all' ? 'prayer' : 'post')} />
                )}
                {!more && items.length > 0 && (
                  <p className="fy-end">
                    {t('Du bist auf dem neuesten Stand.')}
                    {view === 'all' && feedView.customized && <><br /><button onClick={() => setSheet('options')}>{t('Du hast einiges ausgeblendet. Ändern')}</button></>}
                  </p>
                )}
              </>
            )}
          </main>

          <aside className="fy-side hide-scrollbar">
            {mix.quickOff.length < 4 && <div className="fy-card">{quick}</div>}
            <div className="fy-card"><h3>{t('Dein Feed')}</h3><FeedOptions feedView={feedView} /></div>
          </aside>
        </div>
      </div>

      <button ref={fabRef} className={'fy-fab' + (fabHidden ? ' is-hidden' : '')} onClick={onCreate}
        aria-label={view === PRAYER_KIND ? t('Gebet teilen') : t('Neuen Beitrag erstellen')}>
        <Plus size={24} strokeWidth={2.4} aria-hidden />
      </button>

      {sheet === 'menu' && (
        <AnchoredMenu anchorRef={fabRef} onClose={close} minWidth={230} preferred="above">
          <button className="kind fy-create" style={{ '--k': kindInfo(PRAYER_KIND).color }} onClick={() => setSheet('prayer')}><span><HandHeart size={18} aria-hidden /></span>{t('Gebetsanliegen teilen')}</button>
          <button className="kind fy-create" style={{ '--k': kindInfo('zeugnis').color }} onClick={() => setSheet('post')}><span><PenLine size={18} aria-hidden /></span>{t('Beitrag schreiben')}</button>
        </AnchoredMenu>
      )}
      {sheet === 'prayer' && (
        <BodyPortal>
          <CreatePrayerSheet onClose={close} onCreate={createPrayer} onCreateGoal={createPrayerGoal} onDone={() => { close(); showToast(t('Gebet erstellt 🙏')) }} />
        </BodyPortal>
      )}
      {sheet === 'post' && <FeedPostSheet initialCategory={view === 'all' || view === PRAYER_KIND ? null : view} onClose={close} onSubmit={createPost} />}
      {sheet === 'options' && <FeedOptionsSheet feedView={feedView} onClose={close} />}
      {sharePost && <ShareSheet post={sharePost} onClose={() => setSharePost(null)} />}
      <Suspense fallback={null}>
        {sheet === 'lists' && <PrayerListsSheet onClose={close} />}
        {sheet === 'mode' && <PrayerModeSetupSheet visibleItems={modeSource} visibleLabel={modeLabel} onClose={close} onStart={list => { close(); setModeItems(list) }} />}
        {modeItems && <GuidedPrayerMode items={modeItems} onClose={() => { setModeItems(null); reload() }} />}
      </Suspense>
      {cards.sheets}
    </div>
  )
}

// Geschwister-IDs, nur geladen, wenn „Beiträge von: meinen Geschwistern“ an ist
function useSiblingIds(enabled) {
  const { user } = useAuth()
  const [ids, setIds] = useState(null)
  useEffect(() => {
    if (!enabled || !user?.id) return undefined
    let stale = false
    fetchSiblingIds(user.id).then(list => { if (!stale) setIds(new Set(list)) }, () => { if (!stale) setIds(new Set()) })
    return () => { stale = true }
  }, [enabled, user?.id])
  return ids
}

function Empty({ view, filtered, custom, onReset, onCustomize, onCreate }) {
  const { t } = useT()
  const info = view === 'all' ? { icon: Layers, color: '#0A9BE8' } : kindInfo(view)
  const Icon = filtered ? Search : info.icon
  return (
    <div className="kind fy-empty" style={{ '--k': info.color }}>
      <span><Icon size={30} strokeWidth={2} aria-hidden /></span>
      {filtered ? (
        <>
          <h3>{t('Nichts gefunden')}</h3>
          <p>{t('Mit dieser Auswahl ist gerade nichts dabei.')}</p>
          <button className="fy-primary" onClick={onReset}>{t('Filter zurücksetzen')}</button>
        </>
      ) : custom ? (
        <>
          <h3>{t('Hier ist gerade nichts')}</h3>
          <p>{t('Du hast einiges ausgeblendet. Blende alles wieder ein, um mehr zu sehen.')}</p>
          <button className="fy-primary" onClick={onCustomize}>{t('Alles wieder einblenden')}</button>
        </>
      ) : (
        <>
          <h3>{t('Mach den Anfang')}</h3>
          <p>{view === PRAYER_KIND || view === 'all' ? t('Wofür dürfen wir für dich beten?') : t('Hier hat noch niemand etwas geteilt.')}</p>
          <button className="fy-primary" onClick={onCreate}>{view === PRAYER_KIND || view === 'all' ? t('Gebetsanliegen teilen') : t('Beitrag schreiben')}</button>
        </>
      )}
    </div>
  )
}
