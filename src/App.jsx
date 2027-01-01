import { BrowserRouter, Routes, Route, Navigate, useLocation, useParams, useNavigate } from 'react-router-dom'
import { useEffect, useRef, useCallback, lazy, Suspense } from 'react'
import { Analytics } from '@vercel/analytics/react'
import { useSwipeBack } from './hooks/useSwipeBack'
import { useAuth, getCurrentUser } from './hooks/useAuth'
import { isPrayerFeedRoute } from './lib/prayerFeedRoute'
import { pathFromScan } from './lib/qrLinks'
import { ToastProvider, useToast } from './context/ToastContext'
import { supabase } from './lib/supabase'
import { registerForPush } from './lib/nativePush'
import { isNativeApp, isAppHost, isLandingOnlyHost, LANDING_HOST_PATHS, MAIN_APP_URL } from './lib/platform'
// Public pages stay eager so the login screen renders without a second fetch
import Auth from './pages/Auth'
import AuthCallback from './pages/AuthCallback'
import YouVersionCallback from './pages/YouVersionCallback'
import YouVersionHandoff from './pages/YouVersionHandoff'
import LegalPage from './pages/LegalPage'
import { rememberReturnTo, takeReturnTo } from './lib/returnTo'
import { safePath } from './lib/safePath'
import { useT } from './i18n'
import { connectWidgets, onWidgetOpen, refreshWidgetsOnLeave, widgetsAvailable } from './lib/widgets'
import PullToRefresh from './components/layout/PullToRefresh'
import BottomNav from './components/layout/BottomNav'
import { useNavCountsSync } from './hooks/useNavCounts'
import { useStreakSync } from './hooks/useStreak'
import GlobalHosts from './components/common/GlobalHosts'
import { useKeyboardInset } from './hooks/useKeyboardInset'
import SideNav from './components/layout/SideNav'
import { ErrorBoundary } from './components/ErrorBoundary'
// All authenticated pages load lazily: each route becomes its own chunk and
// shared heavy deps (Google Maps SDK bindings) end up in async chunks instead
// of the entry bundle
const SharePreview = lazy(() => import('./pages/SharePreview'))
const Home = lazy(() => import('./pages/Home'))
const WorldMap = lazy(() => import('./pages/WorldMap'))
const ProfileView = lazy(() => import('./pages/ProfileView'))
const SettingsView = lazy(() => import('./pages/SettingsView'))
const ConnectionsView = lazy(() => import('./pages/ConnectionsView'))
const FriendsView = lazy(() => import('./pages/FriendsView'))
const ForYou = lazy(() => import('./pages/ForYou'))
const JoinByCode = lazy(() => import('./pages/JoinByCode'))
const CommunityDetail = lazy(() => import('./pages/CommunityDetail'))
const UserProfile = lazy(() => import('./pages/UserProfile'))
const PrayerListDetailView = lazy(() => import('./pages/PrayerListDetailView'))
const PrayerGoalDetail = lazy(() => import('./pages/PrayerGoalDetail'))
const AnsweredPrayersView = lazy(() => import('./pages/AnsweredPrayersView'))
const PrayerStatsView = lazy(() => import('./pages/PrayerStatsView'))
const MyPrayerView = lazy(() => import('./pages/MyPrayerView'))
const FeedPostView = lazy(() => import('./pages/FeedPostView'))
const SavedPostsView = lazy(() => import('./pages/SavedPostsView'))
const QuestionView = lazy(() => import('./pages/QuestionView'))
const LivePrayer = lazy(() => import('./pages/LivePrayer'))
const CommentDetailView = lazy(() => import('./pages/CommentDetailView'))
const PrayerDetailView = lazy(() => import('./pages/PrayerDetailView'))
const PublicMapView = lazy(() => import('./pages/PublicMapView'))
const MapView = lazy(() => import('./pages/MapView'))
const ConversationView = lazy(() => import('./pages/ConversationView'))
const NotificationsPage = lazy(() => import('./pages/NotificationsPage'))
const NotificationSettingsView = lazy(() => import('./pages/NotificationSettingsView'))
const WidgetsView = lazy(() => import('./pages/WidgetsView'))
const ModerationView = lazy(() => import('./pages/ModerationView'))
const BibleView = lazy(() => import('./pages/BibleView'))
const CallRoom = lazy(() => import('./pages/CallRoom'))
const StudyDetail = lazy(() => import('./pages/StudyDetail'))
// Öffentliche Startseite (nur Web, ausgeloggt) – eigener Chunk, damit die App
// selbst nichts davon mitlädt
const loadLanding = () => import('./pages/Landing')
const Landing = lazy(loadLanding)

// Der Start lief bisher streng seriell: Entry-Bundle → Session prüfen →
// *dann erst* den Chunk der Landing-Route holen → dann die Daten laden.
// Schritt 3 ist ein kompletter Round-Trip, der nichts von Schritt 2 braucht.
// Deshalb den Home-Chunk sofort beim Import anstoßen (er lädt parallel zur
// Session-Prüfung; `lazy` greift danach auf den Modul-Cache zu) und die
// übrigen Haupt-Tabs nachziehen, sobald der Browser Leerlauf hat.
// Landingpage-Besuch (ausgeloggt/Marketing-Domain): weder Home noch die übrigen
// App-Tabs vorladen – sie würden auf Handys mit schlechtem Netz die Bandbreite
// für Hero-Bild und Landing-Chunk wegnehmen und werden dort nicht gebraucht.
// Die Auth-Seite lädt beim Tippen auf „Anmelden“ nach.
const landingVisit = typeof window !== 'undefined' && !isNativeApp && window.location.pathname === '/' && !isAppHost && (isLandingOnlyHost || !getCurrentUser())
if (landingVisit) loadLanding()
else import('./pages/Home')

const idle = typeof requestIdleCallback === 'function'
  ? requestIdleCallback
  : (cb) => setTimeout(cb, 1500)

if (typeof window !== 'undefined' && !landingVisit) {
  window.addEventListener('load', () => {
    idle(() => {
      // Alle Bottom-Nav-Ziele vorladen – sonst beginnt der Chunk erst beim Tap
      // zu laden und der Tab-Wechsel hängt sichtbar (betraf v. a. Weltkarte,
      // deren Chunk inkl. Google-Maps-Bindings mit Abstand der größte ist).
      // Nacheinander statt gleichzeitig: parallel konkurrieren die Parses auf
      // dem Handy mit dem, was gerade auf dem Schirm passiert.
      const queue = [
        () => import('./pages/ForYou'),
        () => import('./pages/ProfileView'),
        () => import('./pages/BibleView'),
        () => import('./pages/WorldMap'),
        () => import('./pages/FriendsView'),
      ]
      queue.reduce((p, next) => p.then(next).catch(() => {}), Promise.resolve())
    })
  }, { once: true })
}

function LoadingSpinner() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-bg">
      <div
        className="w-10 h-10 rounded-full animate-spin"
        style={{
          border: '3px solid var(--color-border)',
          borderTopColor: 'var(--color-accent)',
        }}
      />
    </div>
  )
}

// Universal Links / App Links: Tippt jemand in der App-installierten Umgebung
// auf einen oikosapp.net-Link (z. B. QR-Code mit der Kamera-App), öffnet sich
// die App direkt auf der Zielseite.
function useNativeLinkHandler() {
  const navigate = useNavigate()
  useEffect(() => {
    if (!isNativeApp) return
    let handle
    let cancelled = false
    import('@capacitor/app').then(({ App: CapApp }) => {
      CapApp.addListener('appUrlOpen', ({ url }) => {
        const path = pathFromScan(url)
        if (path) navigate(path)
      }).then(h => { if (cancelled) h.remove(); else handle = h })
    }).catch(() => {})
    return () => { cancelled = true; handle?.remove() }
  }, [navigate])
}

// App-Login mit YouVersion: Der Login läuft im System-Browser; der Rückweg
// kommt als Universal/App Link (…/join/yv-login?th=<token_hash>) in die App.
// Hier die Anmeldung einlösen – auch wenn noch niemand eingeloggt ist.
function NativeYouVersionReturn() {
  const navigate = useNavigate()
  useEffect(() => {
    if (!isNativeApp) return
    let handle
    let cancelled = false
    import('@capacitor/app').then(({ App: CapApp }) => {
      CapApp.addListener('appUrlOpen', async ({ url }) => {
        try {
          const u = new URL(url)
          if (u.pathname !== '/join/yv-login') return
          const th = u.searchParams.get('th')
          if (!th) return
          const { error } = await supabase.auth.verifyOtp({ token_hash: th, type: 'magiclink' })
          if (!error) navigate('/', { replace: true })
        } catch { /* ignore */ }
      }).then(h => { if (cancelled) h.remove(); else handle = h })
    }).catch(() => {})
    return () => { cancelled = true; handle?.remove() }
  }, [navigate])
  return null
}

// Widgets auf Home- und Sperrbildschirm mit dem Konto verbinden und Tipps darauf öffnen
function NativeWidgets() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const { lang } = useT()
  useEffect(() => {
    if (!widgetsAvailable) return
    const handle = onWidgetOpen(({ path }) => { const to = safePath(path); if (to) navigate(to) })
    return () => { handle.then(h => h.remove()) }
  }, [navigate])
  useEffect(() => {
    if (!widgetsAvailable || !user?.id) return
    connectWidgets(user.id)
    const handle = import('@capacitor/app').then(({ App: CapApp }) =>
      CapApp.addListener('appStateChange', ({ isActive }) => { if (isActive) connectWidgets(user.id); else refreshWidgetsOnLeave() }))
    return () => { handle.then(h => h.remove()) }
  }, [user?.id, lang])
  return null
}

// Seiten mit Zurück-Pfeil: dort darf man auch zurückwischen. Tab-Seiten und die
// Karten-Zeichenflächen (eigene Pan-Gesten) sind ausgenommen.
const NO_SWIPE_BACK_PATHS = new Set(['/', '/worldmap', '/prayers', '/bible', '/chat', '/friends', '/profile', '/live'])
// /prayers und /friends: Feed oder (mit ?tab=friends|communities) Geschwister und Communities
function ForYouRoute() {
  const { pathname, search } = useLocation()
  return isPrayerFeedRoute(pathname, search) ? <ForYou /> : <FriendsView />
}

function allowsSwipeBack(pathname) {
  if (NO_SWIPE_BACK_PATHS.has(pathname)) return false
  if (pathname.startsWith('/map/') || pathname.startsWith('/join/')) return false
  if (/^\/user\/[^/]+\/map\//.test(pathname)) return false
  return true
}

// Ziehen zum Aktualisieren: nicht auf Karten, im Anruf, im Live-Gebet und im Chat
// (dort kommt alles von selbst an, und oben lädt der Chat ältere Nachrichten)
const allowsPullRefresh = pathname => !/^\/(worldmap|live|map\/|chat\/|call\/|user\/[^/]+\/map\/)/.test(pathname)

function AppShellInner() {
  const location = useLocation()
  const navigate = useNavigate()
  const contentRef = useRef(null)
  useSwipeBack(
    contentRef,
    useCallback(() => {
      // Wie der Zurück-Pfeil; ohne App-interne Historie (Direktlink) zur Startseite.
      if ((window.history.state?.idx ?? 0) > 0) navigate(-1)
      else navigate('/', { replace: true })
    }, [navigate]),
    { enabled: allowsSwipeBack(location.pathname), resetKey: location.key },
  )
  useNativeLinkHandler()
  useNativePushRegistration()
  useKeyboardInset()
  useNavCountsSync()
  useStreakSync()
  // Routes where the inner container should not be vertically scrollable
  // (full-bleed map views)
  const isFullScreenRoute =
    location.pathname === '/' ||
    location.pathname === '/worldmap' ||
    location.pathname === '/live' ||
    location.pathname.startsWith('/map/') ||
    location.pathname.startsWith('/chat/') ||
    location.pathname.startsWith('/community/') ||
    location.pathname.startsWith('/call/') ||
    location.pathname.startsWith('/study/') ||
    isPrayerFeedRoute(location.pathname, location.search)

  return (
    // h-full statt h-[100dvh]: der Eltern-Container (App) hat oben
    // padding: env(safe-area-inset-top). Eine weitere volle Viewport-Höhe
    // darin ragte in der iOS-App um genau diese Notch-Höhe (~59pt) unten aus
    // dem Bildschirm – im Browser ist der Wert 0, deshalb trat der Versatz
    // (Weltkarte-Leiste über den Nav-Icons) nur in TestFlight auf.
    <div className="h-full flex flex-col md:flex-row bg-bg w-full relative overflow-clip">
      <SideNav />

      <div
        ref={contentRef}
        data-tour="page"
        className={`flex-1 min-h-0 min-w-0 hide-scrollbar ${
          isFullScreenRoute ? 'overflow-clip' : 'overflow-y-auto mobile-nav-padding'
        }`}
      >
        {/* Eigene Fehlergrenze: Stürzt eine Seite ab, bleiben Navigation und der Rest nutzbar */}
        <ErrorBoundary resetKey={location.key}>
        <Suspense fallback={<LoadingSpinner />}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/worldmap" element={<WorldMap />} />
          <Route path="/prayers" element={<ForYouRoute />} />
          <Route path="/prayer/list/:listId" element={<PrayerListDetailView />} />
          <Route path="/goals/:id" element={<PrayerGoalDetail />} />
          <Route path="/prayer/answered" element={<AnsweredPrayersView />} />
          <Route path="/prayer/stats" element={<PrayerStatsView />} />
          <Route path="/prayer/me" element={<MyPrayerView />} />
          <Route path="/prayer/:id" element={<PrayerDetailView />} />
          <Route path="/prayer/comment/:commentId" element={<PrayerDetailView />} />
          <Route path="/bible" element={<BibleView />} />
          <Route path="/feed/post/:id" element={<FeedPostView />} />
          <Route path="/feed/saved" element={<SavedPostsView />} />
          <Route path="/question" element={<QuestionView />} />
          <Route path="/live" element={<LivePrayer />} />
          <Route path="/feed/comment/:id" element={<CommentDetailView />} />
          <Route path="/chat" element={<Navigate to="/chats" replace />} />
          <Route path="/chats" element={<FriendsView />} />
          <Route path="/chat/:conversationId" element={<ConversationView />} />
          <Route path="/friends" element={<ForYouRoute />} />
          <Route path="/notifications" element={<NotificationsPage />} />
          <Route path="/notifications/settings" element={<NotificationSettingsView />} />
          <Route path="/community/:id" element={<CommunityDetail />} />
          <Route path="/call/:roomId" element={<CallRoom />} />
          <Route path="/study/:roomId" element={<StudyDetail />} />
          <Route path="/join/:code" element={<JoinByCode />} />
          <Route path="/user/:id" element={<UserProfile />} />
          <Route path="/user/:id/map/:mapId" element={<PublicMapView />} />
          <Route path="/map/:mapId" element={<OwnMapPage />} />
          <Route path="/user/:id/connections" element={<ConnectionsView />} />
          <Route path="/profile" element={<ProfileView />} />
          <Route path="/profile/connections" element={<ConnectionsView />} />
          <Route path="/settings" element={<SettingsView />} />
          <Route path="/settings/widgets" element={<WidgetsView />} />
          <Route path="/settings/moderation" element={<ModerationView />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        </Suspense>
        </ErrorBoundary>
      </div>

      <PullToRefresh areaRef={contentRef} enabled={allowsPullRefresh(location.pathname)} />
      <BottomNav />
      <GlobalHosts />
    </div>
  )
}

function AppShell() {
  const { user } = useAuth()
  useEffect(() => {
    if (!user) return
    checkBirthdays(user.id)
  }, [user?.id])

  // Feed im Hintergrund vorladen (erst nach dem Start-Ansturm von Home), damit
  // der Feed-Tab nicht bei jedem ersten Öffnen Skelette zeigt.
  useEffect(() => {
    if (!user) return
    const t = setTimeout(() => {
      import('./hooks/useFeed').then(m => m.prefetchFeed(user.id)).catch(() => {})
    }, 6000)
    return () => clearTimeout(t)
  }, [user?.id])

  return <AppShellInner />
}

// Push-Registrierung braucht den Router (Tap auf eine Benachrichtigung soll
// zum passenden Screen springen), deshalb sitzt sie in AppShellInner statt
// in AppShell.
function useNativePushRegistration() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const { showToast } = useToast()

  useEffect(() => {
    if (!user) return
    let cleanup = () => {}
    let cancelled = false

    registerForPush(user.id, { onOpen: (url) => { const path = safePath(url); if (path) navigate(path) }, showToast })
      .then(fn => { if (cancelled) fn(); else cleanup = fn })

    return () => { cancelled = true; cleanup() }
  }, [user?.id, navigate, showToast])
}

function OwnMapPage() {
  const { mapId } = useParams()
  return <MapView initialMapId={mapId} hideWorldMapToggle />
}

async function checkBirthdays(userId) {
  const today = new Date()
  const month = today.getMonth() + 1
  const day = today.getDate()
  const todayKey = `birthday_check_${today.toDateString()}`
  if (localStorage.getItem(todayKey)) return
  localStorage.setItem(todayKey, '1')

  try {
    const { data: friendships } = await supabase
      .from('friendships')
      .select('requester_id, addressee_id')
      .or(`requester_id.eq.${userId},addressee_id.eq.${userId}`)
      .eq('status', 'accepted')
    if (!friendships?.length) return

    const friendIds = friendships.map(f => f.requester_id === userId ? f.addressee_id : f.requester_id)

    const { data: profiles } = await supabase.rpc('get_visible_birthdays', { p_ids: friendIds })
    if (!profiles?.length) return

    const todayBirthdays = profiles.filter(p => {
      const [, m, d] = (p.birthday || '').split('-')
      return parseInt(m) === month && parseInt(d) === day
    })

    for (const p of todayBirthdays) {
      const name = p.full_name || p.username || 'Jemand'
      // Note: `notifications` has no `related_url` column (never migrated) -
      // an insert/filter referencing it fails the whole query. Use the
      // `data` jsonb column instead, same as the DB notification triggers.
      const { data: existing } = await supabase
        .from('notifications')
        .select('id')
        .eq('user_id', userId)
        .eq('type', 'birthday')
        .gte('created_at', new Date(today.getFullYear(), today.getMonth(), today.getDate()).toISOString())
        .eq('data->>person_id', p.id)
        .maybeSingle()
      if (!existing) {
        await supabase.from('notifications').insert({
          user_id: userId,
          type: 'birthday',
          title: `🎂 ${name} hat heute Geburtstag!`,
          body: 'Schreib ihm/ihr eine Nachricht',
          data: { person_id: p.id },
        })
      }
    }
  } catch {
    /* silent fail */
  }
}

// Die Landingpage braucht die volle Breite und scrollt selbst; der übrige
// App-Rahmen ist eine max-w-md-Spalte ohne Dokument-Scroll.
function AppFrame({ children }) {
  const { pathname } = useLocation()
  const { user } = useAuth()
  const wide = showsLanding(pathname, user)
  return (
    <div className="min-h-screen bg-bg w-full flex justify-center md:block">
      <div
        className={`w-full ${wide ? '' : 'max-w-md md:max-w-none'} h-[100dvh] relative overflow-clip bg-bg`}
        style={{ paddingTop: 'env(safe-area-inset-top)' }}
      >
        {children}
      </div>
    </div>
  )
}

// Öffnet jemand per QR-Code /join/… oder /user/… ohne Login, wird der Pfad
// vorgemerkt und nach der Anmeldung geöffnet.
function RedirectToAuth() {
  const loc = useLocation()
  if (loc.pathname !== '/') rememberReturnTo(loc.pathname + loc.search)
  return <Navigate to="/auth" replace />
}

// Domain öffnen → Landingpage. `/welcome` zeigt sie auch eingeloggten Nutzern.
// In der nativen App (Capacitor) entfällt sie: dort geht es direkt zum Login.
function showsLanding(pathname, user) {
  if (isAppHost) return false
  if (pathname === '/welcome') return !isLandingOnlyHost
  if (isLandingOnlyHost) return pathname === '/'
  return pathname === '/' && !user && !isNativeApp
}

function RootGate() {
  const { pathname } = useLocation()
  const { user } = useAuth()
  if (showsLanding(pathname, user)) {
    return <Suspense fallback={<LoadingSpinner />}><Landing /></Suspense>
  }
  return user ? <AppShell /> : <RedirectToAuth />
}

export default function App() {
  const { user, loading } = useAuth()

  // oikosconnect.net/.site: nur Landingpage + Rechtstexte; alles andere (Login,
  // Profile, QR-Links …) läuft auf der App-Subdomain app.oikosconnect.net.
  if (isLandingOnlyHost && !LANDING_HOST_PATHS.includes(window.location.pathname)) {
    window.location.replace(MAIN_APP_URL + window.location.pathname + window.location.search + window.location.hash)
    return <LoadingSpinner />
  }

  if (loading) return <LoadingSpinner />

  return (
    <ErrorBoundary>
      <ToastProvider>
        <BrowserRouter>
          <AppFrame>
            <NativeYouVersionReturn />
            <NativeWidgets />
            <Routes>
              <Route
                path="/auth"
                element={user ? <Navigate to={takeReturnTo()} replace /> : <Auth />}
              />
              {/* Öffentlich (auch ohne Login), damit dieselben URLs in App
                  Store Connect als Datenschutz-/Nutzungsbedingungen-Link
                  hinterlegt werden können */}
              <Route path="/terms" element={<LegalPage kind="terms" />} />
              <Route path="/privacy" element={<LegalPage kind="privacy" />} />
              <Route path="/support" element={<LegalPage kind="support" />} />
              <Route path="/child-safety" element={<LegalPage kind="child-safety" />} />
              <Route path="/impressum" element={<LegalPage kind="imprint" />} />
              <Route path="/imprint" element={<LegalPage kind="imprint" />} />
              {/* Geteilte Events/Gemeinden: öffentliche Vorschau, eingeloggt direkt auf die Karte */}
              <Route path="/event/:id" element={<Suspense fallback={<LoadingSpinner />}><SharePreview kind="event" /></Suspense>} />
              <Route path="/gemeinde/:id" element={<Suspense fallback={<LoadingSpinner />}><SharePreview kind="gemeinde" /></Suspense>} />
              <Route path="/auth/callback" element={<AuthCallback />} />
              {/* Beide möglichen YouVersion-Callback-Pfade (je nach Domain,
                  siehe resolveYouVersionRedirectUri) müssen öffentlich sein:
                  beim Sign-in/up-Flow ist beim Zurückkommen noch niemand bei
                  Oikos eingeloggt. */}
              <Route path="/auth/youversion/callback" element={<YouVersionCallback />} />
              <Route path="/auth/youversion/handoff" element={<YouVersionHandoff />} />
              <Route path="/bible/youversion/callback" element={<YouVersionCallback />} />
              <Route path="/welcome" element={<RootGate />} />
              <Route path="/*" element={<RootGate />} />
            </Routes>
          </AppFrame>
        </BrowserRouter>
        {/* Vercel Analytics lädt /_vercel/insights/script.js von der eigenen
            Origin – in der iOS-App (capacitor://localhost) gibt es die nicht. */}
        {!isNativeApp && <Analytics />}
      </ToastProvider>
    </ErrorBoundary>
  )
}
