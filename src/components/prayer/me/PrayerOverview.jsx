import HeroStreak from './HeroStreak'
import { PeopleCard, TogetherCard } from './PeopleCard'
import OpenRequestsCard from './OpenRequestsCard'
import SharedStreaksCard from './SharedStreaksCard'
import MonthCard from './MonthCard'
import NotesCard from './NotesCard'

function Skeleton() {
  return (
    <div className="me-grid" aria-busy="true">
      {[318, 190, 230].map(h => <div key={h} style={{ height: h, borderRadius: 22, backgroundColor: 'var(--color-fill)', animation: 'pulse 1.5s ease-in-out infinite' }} />)}
    </div>
  )
}

// Die ganze Gebetsübersicht: Serie, Menschen, offene Anliegen, gemeinsame Serien, Monat.
// Reine Anzeige – Daten und Aktionen kommen von usePrayerOverview bzw. der Seite.
export default function PrayerOverview({ data, live, actions }) {
  if (!data) return <Skeleton />
  return (
    <div className="me-grid">
      <div className="me-col">
        <HeroStreak data={data} live={live} onPray={actions.pray} onLive={actions.live} />
        <PeopleCard people={data.for_people} today={data.today} onOpen={actions.openPerson} onAdd={actions.openMap} />
        <OpenRequestsCard open={data.open} today={data.today} onOpen={actions.openRequest} onAnswered={actions.answered} onAdd={actions.addRequest} />
        <NotesCard />
      </div>
      <div className="me-col">
        <SharedStreaksCard communities={data.communities} chains={data.chains} onOpenCommunity={actions.openCommunity} onChainChange={actions.chainChanged} onStartChain={actions.startChain} />
        <TogetherCard withPeople={data.with_people} forMe={data.prayed_for_me} onOpenPerson={actions.openProfile} onAsk={actions.askPrayer} />
        <MonthCard data={data} onReview={actions.review} onStats={actions.stats} />
      </div>
    </div>
  )
}
