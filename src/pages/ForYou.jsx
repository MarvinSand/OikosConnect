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
import FeedTabs, { ChipRow } from '../components/foryou/FeedTabs'
import PrayNow from '../components/foryou/PrayNow'
import FeedSheet from '../components/foryou/FeedSheet'
import PrayerFilters, { ActiveFilters, circleItems, detailsActive, filterPrayers, filtersActive, NO_FILTERS } from '../components/foryou/PrayerFilters'
import FeedOptions, { AuthorSwitch } from '../components/foryou/FeedOptions'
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
import { daysAgo, EMPTY_DATE_FILTER, isDateFilterActive, matchesDateFilter } from '../lib/dateFilter'
import { feedPath, POSTS_VIEW } from '../lib/prayerFeedRoute'
import { KIND_OIKOS, KIND_PERSONAL } from '../lib/prayerModel'
import { getLocale, tr, useT } from '../i18n'
import '../components/feed/kind.css'
import '../components/foryou/foryou.css'

const PrayerListsSheet = lazy(() => import('../components/prayer/PrayerListsSheet'))
const PrayerModeSetupSheet = lazy(() => import('../components/prayer/PrayerModeSetupSheet'))
const GuidedPrayerMode = lazy(() => import('../components/prayer/GuidedPrayerMode'))

const STEP = 20 // so viele Karten kommen beim Scrollen dazu

// ════════════════════════════════════════════════════════════════════════
// Beiträge und Gebete in EINEM Feed
// ════════════════════════════════════════════════════════════════════════
// view (aus der Adresse, siehe lib/prayerFeedRoute):
//   'all'        alles nach Datum gemischt – was dazugehört, bestimmt „Dein Feed“ (useFeedView)
//   'gebet'      nur Gebete, mit Filtern (PrayerFilters)
//   'beitraege'  nur Beiträge
//   sonst        nur diese Art von Beitrag
// Aufbau: Alles | Gebete | Beiträge (FeedTabs), darunter höchstens eine Zeile zum Verfeinern,
// alles Weitere hinter dem Regler. Ab 1100 px steht dessen Inhalt rechts neben dem Feed.
export default function ForYou() {
  const { t } = useT()
  const { user } = useAuth()
  const { showToast } = useToast()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [searchParams, setSearchParams] = useSearchParams()
  const show = searchParams.get('show')
  const view = pathname === '/prayers' ? PRAYER_KIND : show === POSTS_VIEW || (FEED_KINDS.some(k => k.key === show) && show !== PRAYER_KIND) ? show : 'all'
  const postsView = view !== 'all' && view !== PRAYER_KIND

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
  const feed = useFeed(['all', PRAYER_KIND, POSTS_VIEW, 'frage'].includes(view) ? 'all' : view)
  const { prayers, loading: prayersLoading, reload } = usePrayerFeed()
  const [postAuthors, setPostAuthors] = useState('all')
  const onlySiblings = (view === 'all' ? mix.authors : postsView ? postAuthors : 'all') === 'siblings'
  const siblingIds = useSiblingIds(onlySiblings)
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
    if (view === 'all' ? mix.off.includes(kind) : view !== POSTS_VIEW && kind !== view) return false
    if (onlySiblings && p.author_id !== user?.id && !siblingIds?.has(p.author_id)) return false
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
    || (wantsPosts && onlySiblings && !siblingIds)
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
  const [sheet, setSheet] = useState(null) // 'filter' | 'lists' | 'mode' | 'prayer' | 'post' | 'menu'
  const [sharePost, setSharePost] = useState(null)
  const [modeItems, setModeItems] = useState(null)
  const close = () => setSheet(null)

  function openQuick(key) {
    if (key === 'live') navigate('/live')
    else if (key === 'saved') navigate('/feed/saved')
    else setSheet(key) // 'mode' | 'lists'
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
  const modeLabel = view === PRAYER_KIND ? PRAYER_CIRCLES.find(c => c.key === filters.circle)?.label : t('Dein Feed')

  const showPray = mix.pray && !postsView && !searchActive
  const prayNow = <PrayNow count={modeSource.length} live={live} onOpen={openQuick} />

  // Regler: je Ansicht ein eigener Inhalt, auf dem Handy im Fenster, am PC rechts neben dem Feed
  const ctx = { uid: user?.id, goalByKey }
  const changeFilters = f => { setFilters(f); setLimit(STEP) }
  const panel = view === 'all'
    ? { title: t('Dein Feed'), open: t('Feed anpassen'), on: feedView.customized, reset: feedView.changed && feedView.reset, body: <FeedOptions feedView={feedView} /> }
    : view === PRAYER_KIND
      ? {
          title: t('Gebete filtern'), open: t('Gebete filtern'), on: detailsActive(filters),
          done: shownPrayers.length === 1 ? t('1 Gebet anzeigen') : t('{n} Gebete anzeigen', { n: shownPrayers.length }),
          reset: detailsActive(filters) && (() => changeFilters({ ...NO_FILTERS, circle: filters.circle })),
          body: <PrayerFilters prayers={searchedPrayers} filters={filters} onChange={changeFilters} {...ctx} />,
        }
      : {
          title: t('Beiträge filtern'), open: t('Beiträge filtern'), on: postAuthors !== 'all', reset: postAuthors !== 'all' && (() => setPostAuthors('all')),
          body: <div className="fy-filters"><AuthorSwitch value={postAuthors} onChange={setPostAuthors} /></div>,
        }

  return (
    <div className="fy h-full flex flex-col page-col">
      <AppHeader />

      <div className="fy-top" data-tour="feed-bar">
        <div className="fy-bar">
          <FeedTabs view={view} onSelect={select} />
          <button className="fy-tool" aria-label={t('Suchen')} aria-expanded={searching} onClick={() => (searching ? closeSearch() : setSearching(true))}>
            {searching ? <X size={18} strokeWidth={2.3} /> : <Search size={18} strokeWidth={2.3} />}
          </button>
          <button className="fy-tool fy-only-small" aria-label={panel.open} data-on={panel.on} onClick={() => setSheet('filter')}>
            <SlidersHorizontal size={18} strokeWidth={2.3} />
          </button>
        </div>

        {searching && (
          <div className="fy-search">
            <div className="fy-search-row"><SearchField autoFocus value={query} onChange={setQuery} placeholder={view === PRAYER_KIND ? t('Gebet suchen…') : t('Gebete und Beiträge suchen…')} /></div>
            <DateFilterControl value={dateFilter} onChange={setDateFilter} />
          </div>
        )}

        {view === PRAYER_KIND && (
          <ChipRow label={t('Von wem')} items={circleItems(searchedPrayers, filters, ctx)} active={filters.circle}
            onSelect={key => changeFilters({ ...filters, circle: filters.circle === key ? 'all' : key, picks: {} })} />
        )}
        {postsView && (
          <ChipRow label={t('Was möchtest du sehen?')} active={view} onSelect={select}
            items={[{ key: POSTS_VIEW, label: t('Alle') }, ...FEED_KINDS.filter(k => k.key !== PRAYER_KIND)]} />
        )}
      </div>

      <div ref={scrollRef} className="flex-1 min-h-0 overflow-y-auto hide-scrollbar mobile-nav-padding">
        <div ref={topRef} className="fy-body">
          <main style={{ minWidth: 0 }}>
            {showPray && <div className="fy-only-small">{prayNow}</div>}
            {view === PRAYER_KIND && !loading && <ActiveFilters prayers={prayers} filters={filters} onChange={changeFilters} uid={user?.id} count={shownPrayers.length} />}

            {loading ? [0, 1, 2].map(i => <div key={i} className="fy-ghost animate-pulse" aria-hidden><i /><span><b /><b /></span></div>) : (
              <>
                {visible.map(({ key, at, post, prayer }, i) => (
                  <Fragment key={key}>
                    {(i === 0 || dayLabel(at) !== dayLabel(visible[i - 1].at)) && <h2 className="fy-day">{dayLabel(at)}</h2>}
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
                  <Empty view={view} filtered={searchActive || (view === PRAYER_KIND && filtersActive(filters)) || (postsView && onlySiblings)} custom={view === 'all' && feedView.customized}
                    onReset={() => { closeSearch(); setFilters(NO_FILTERS); setPostAuthors('all') }} onCustomize={feedView.reset} onCreate={() => setSheet(view === PRAYER_KIND || view === 'all' ? 'prayer' : 'post')} />
                )}
                {!more && items.length > 0 && (
                  <p className="fy-end">
                    {t('Du bist auf dem neuesten Stand.')}
                    {view === 'all' && feedView.customized && <><br /><button className="fy-only-small" onClick={() => setSheet('filter')}>{t('Du hast einiges ausgeblendet. Ändern')}</button></>}
                  </p>
                )}
              </>
            )}
          </main>

          <aside className="fy-side hide-scrollbar">
            {mix.pray && !postsView && prayNow}
            <div className="fy-card">
              <div className="fy-card-head"><h3>{panel.title}</h3>{panel.reset && <button className="fy-text-btn" onClick={panel.reset}>{t('Zurücksetzen')}</button>}</div>
              {panel.body}
            </div>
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
      {sheet === 'post' && <FeedPostSheet initialCategory={postsView && view !== POSTS_VIEW ? view : null} onClose={close} onSubmit={createPost} />}
      {sheet === 'filter' && <FeedSheet title={panel.title} done={panel.done} onReset={panel.reset || undefined} onClose={close}>{panel.body}</FeedSheet>}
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

// Überschriften im Feed: Heute · Gestern · Letzte 7 Tage · Monat
function dayLabel(date) {
  const days = daysAgo(date)
  if (!days) return tr('Heute')
  if (days === 1) return tr('Gestern')
  if (days <= 7) return tr('Letzte 7 Tage')
  return date.toLocaleDateString(getLocale(), { month: 'long', year: 'numeric' })
}

// Geschwister-IDs, nur geladen, wenn nur Beiträge von Geschwistern erscheinen sollen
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
  const info = view === 'all' || view === POSTS_VIEW ? { icon: Layers, color: '#0A9BE8' } : kindInfo(view)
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
