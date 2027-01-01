import { useState, useEffect, lazy, Suspense } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useT } from '../i18n'
import { useNavCounts, useMarkSeen } from '../hooks/useNavCounts'
import SegmentedTabs from '../components/layout/SegmentedTabs'
import BibleReader from '../components/bible/BibleReader'
import StreakChip from '../components/prayer/me/StreakChip'
import '../components/prayer/me/me.css'

const BibleStudiesPanel = lazy(() => import('../components/bible/BibleStudiesPanel'))

// Bibel-Tab: Reader + „Bibelstudien“ (Räume mit Terminen, Leitung, Raumchat).
// Der Reader bleibt beim Umschalten gemountet (Position/Marker bleiben erhalten).
export default function BibleView() {
  const { t } = useT()
  const [searchParams] = useSearchParams()
  const tabParam = searchParams.get('tab')
  const [tab, setTab] = useState(tabParam === 'studies' ? 'studies' : 'bible')
  const { studies: newStudies } = useNavCounts()
  useMarkSeen(tab === 'studies' ? 'studies' : null)
  const bookParam = searchParams.get('book')
  // Öffnet die Leitung eine Stelle (Link /bible?book=…), zurück zum Reader springen.
  useEffect(() => { if (bookParam) setTab('bible') }, [bookParam, searchParams])
  // Link /bible?tab=studies öffnet direkt die Bibelstudien (auch wenn die Seite schon offen ist).
  useEffect(() => { if (tabParam === 'studies') setTab('studies') }, [tabParam, searchParams])
  return (
    <div className="min-h-screen" style={{ backgroundColor: 'var(--color-bg)' }}>
      <div className="sticky top-0 z-30 px-4 py-2 flex items-center" style={{ backgroundColor: 'var(--color-bg)', height: 56, gap: 10 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <SegmentedTabs
            tabs={[{ key: 'bible', label: t('Bibel') }, { key: 'studies', label: t('Bibelstudium'), badge: newStudies }]}
            active={tab} onSelect={setTab} hint
          />
        </div>
        <span className="streak-roomy"><StreakChip /></span>
      </div>
      <div style={{ display: tab === 'bible' ? 'block' : 'none' }}><BibleReader active={tab === 'bible'} /></div>
      {tab === 'studies' && <Suspense fallback={null}><BibleStudiesPanel /></Suspense>}
    </div>
  )
}
