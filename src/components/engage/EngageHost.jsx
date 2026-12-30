import { lazy, Suspense } from 'react'
import { closeEngage, useEngage, usePrompt } from '../../lib/engage'
import { useStreakCelebration } from '../../hooks/useStreak'

// Alles hier wird erst geladen, wenn es gebraucht wird (steht im Startpaket nur als Verweis).
const SHEETS = {
  question: lazy(() => import('./AnswerSheet')),
  greet: lazy(() => import('./GreetSheet')),
  post: lazy(() => import('./QuickPost')),
  start: lazy(() => import('../start/StartGuide')),
  eventPhoto: lazy(() => import('./EventPhoto')),
  verseCard: lazy(() => import('../bible/VerseCardSheet')),
  chainCreate: lazy(() => import('../prayer/me/CreateChainSheet')),
  personPrayer: lazy(() => import('../prayer/me/PersonPrayerSheet')),
  review: lazy(() => import('../prayer/me/MonthReview')),
  feature: lazy(() => import('../home/welcome/FeatureSheet')),
  tour: lazy(() => import('../tour/AppTour')),
}
const PromptCard = lazy(() => import('./PromptCard'))
const StreakCelebration = lazy(() => import('./StreakCelebration'))

export default function EngageHost() {
  const open = useEngage()
  const prompt = usePrompt()
  const streak = useStreakCelebration()
  const Sheet = open && SHEETS[open.kind]
  return (
    <Suspense fallback={null}>
      {Sheet && <Sheet key={open.key} {...open.props} onClose={closeEngage} />}
      {prompt && !Sheet && !streak && <PromptCard />}
      {streak && !Sheet && <StreakCelebration />}
    </Suspense>
  )
}
