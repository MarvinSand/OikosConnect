import { useState, useRef, lazy, Suspense } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import AppHeader from '../components/layout/AppHeader'
import { usePrayerGoals } from '../hooks/usePrayerGoals'
import SwipePager from '../components/layout/SwipePager'
import TopPrayerToday from '../components/home/TopPrayerToday'
import WelcomeBanner from '../components/home/WelcomeBanner'
import FeedbackButton from '../components/feedback/FeedbackButton'
import PrayerMiniCard from '../components/prayer/me/PrayerMiniCard'
import HomeHighlights from '../components/home/HomeHighlights'
import ProfileCompletionCard from '../components/home/ProfileCompletionCard'
import GoalCard from '../components/prayer/GoalCard'
import GuidedPrayerMode from '../components/prayer/GuidedPrayerMode'
import { useNavCounts, useMarkSeen } from '../hooks/useNavCounts'
import { useHomeEngagement } from '../hooks/useHomeEngagement'
import { DailyQuestionCard, LivePrayerCard, StartStepsCard, NewcomersCard, EventPhotoCard, ReviewCard, useAutoStart, useDismissed } from '../components/home/HomeEngagement'
import { isNewAccount, useAutoTour } from '../lib/tour'
import { useAuth } from '../hooks/useAuth'
import SegmentedTabs from '../components/layout/SegmentedTabs'
import HomeSection from '../components/home/HomeSection'
import { useT, tr } from '../i18n'

// Lazy: zieht sonst PeopleYouMayKnow, CommunityCard, CreateCommunitySheet
// (inkl. AddressAutocomplete/Google-Maps-Loader) in Homes kritischen
// Ladepfad – obwohl der Community-Tab erst nach einem Tap sichtbar wird.
const HomeCommunityTab = lazy(() => import('../components/home/HomeCommunityTab'))

// ─── Gruppengebet mit meistem Engagement (Top-Goal) ───────────
function TopGroupGoal() {
  const { t } = useT()
  const navigate = useNavigate()
  const { featuredGoals, loading, reload } = usePrayerGoals()
  const [prayGoal, setPrayGoal] = useState(null)

  if (!loading && featuredGoals.length === 0) return null

  const topGoal = featuredGoals[0] // sortiert nach participant_count (meiste Teilnehmer)

  const prayItems = prayGoal ? [{
    type: 'topic',
    request: { id: prayGoal.id, title: prayGoal.title, description: prayGoal.description, icon: prayGoal.icon },
    ampel: null,
  }] : []

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
        <p style={{ fontFamily: 'var(--font-ui)', fontSize: 11, fontWeight: 600, color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px', margin: 0 }}>{t('Gruppengebet')}</p>
      </div>

      {loading ? (
        <div style={{ height: 140, borderRadius: 16, backgroundColor: 'var(--color-warm-4)', animation: 'pulse 1.5s ease-in-out infinite' }} />
      ) : (
        <GoalCard
          goal={topGoal}
          onOpenDetail={() => navigate(`/goals/${topGoal.id}`)}
          onPrayHours={setPrayGoal}
        />
      )}

      {prayGoal && (
        <GuidedPrayerMode
          items={prayItems}
          goalId={prayGoal.id}
          onClose={() => { setPrayGoal(null); reload() }}
        />
      )}
    </div>
  )
}

const HOME_TABS = [
  { key: 'aktuelles', get label() { return tr('Aktuelles') } },
  { key: 'community', get label() { return tr('Community') } },
]

export default function Home() {
  const { t } = useT()
  const [searchParams, setSearchParams] = useSearchParams()
  const tab = searchParams.get('tab') === 'community' ? 'community' : 'aktuelles'

  function setTab(key) {
    const next = new URLSearchParams(searchParams)
    if (key === 'aktuelles') next.delete('tab')
    else next.set('tab', key)
    setSearchParams(next, { replace: true })
  }

  const { highlights } = useNavCounts()
  useMarkSeen(tab === 'aktuelles' ? 'highlights' : null)
  const tabs = HOME_TABS.map(x => (x.key === 'aktuelles' ? { ...x, badge: highlights } : x))

  const engage = useHomeEngagement() // null = lädt noch
  const touring = useAutoTour() // neue Konten: erst die Tour, danach „Start in 3 Schritten“
  useAutoStart(touring ? null : engage?.start)

  // Neue Konten sehen „Willkommen“ ganz oben, bis sie es wegtippen. Danach steht es am Ende.
  const { user } = useAuth()
  const [moved, moveDown] = useDismissed(`oikos_welcome_top:${user?.id}`)
  const welcomeFirst = isNewAccount(user) && !moved

  const rootRef = useRef(null)
  const tabIndex = tab === 'community' ? 1 : 0

  return (
    <div ref={rootRef} className="h-full w-full flex flex-col bg-bg">
      <AppHeader />

      {/* Premium-Tabs */}
      <div style={{ padding: '12px 16px 0' }}>
        <SegmentedTabs tabs={tabs} active={tab} onSelect={setTab} synced hint />
      </div>

      {/* Wisch-Pager: Seiten folgen dem Finger, der Tab-Indikator wandert mit */}
      <div className="flex-1 min-h-0">
        <SwipePager
          count={2}
          index={tabIndex}
          onIndexChange={i => setTab(HOME_TABS[i].key)}
          syncRef={rootRef}
          paneClassName="mobile-nav-padding"
          renderPane={i => i === 0 ? (
            <div className="home-page">
              {/* 1. Einstieg für Neue: „Willkommen“ bis zum X, die 3 Schritte bis sie erledigt sind */}
              {welcomeFirst && <WelcomeBanner onHide={moveDown} />}
              <StartStepsCard start={engage?.start} />

              {/* 2. Von Moderatoren gesetzt: Updates, hervorgehobene Events & Gebete */}
              <HomeHighlights />

              {/* 3. Persönliches: Serie, Frage des Tages, Rückblick, eigenes Event */}
              <HomeSection title={t('Für dich')}>
                <PrayerMiniCard />
                <DailyQuestionCard q={engage?.question} />
                <ReviewCard review={engage?.review} />
                <EventPhotoCard event={engage?.event} />
              </HomeSection>

              {/* 4. Alles zum Mitbeten beieinander */}
              <HomeSection title={t('Gemeinsam beten')}>
                <LivePrayerCard live={engage?.live} />
                <TopPrayerToday />
                <TopGroupGoal />
              </HomeSection>

              {/* 5. Neue Geschwister */}
              <NewcomersCard people={engage?.newcomers} />

              {/* 6. Rund um die App: Profil-Fortschritt, Funktionsübersicht, Feedback */}
              <ProfileCompletionCard />
              {!welcomeFirst && <WelcomeBanner />}
              <FeedbackButton />
            </div>
          ) : (
            <div style={{ minWidth: 0, overflowX: 'hidden' }}>
              <Suspense fallback={<div style={{ height: 200, borderRadius: 18, backgroundColor: 'var(--color-warm-4)', animation: 'pulse 1.5s ease-in-out infinite' }} />}>
                <HomeCommunityTab />
              </Suspense>
            </div>
          )}
        />
      </div>
    </div>
  )
}
