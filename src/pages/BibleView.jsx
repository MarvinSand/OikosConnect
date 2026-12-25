import { useState, useEffect, lazy, Suspense } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useT } from '../i18n'
import { useNavCounts, useMarkSeen } from '../hooks/useNavCounts'
import SegmentedTabs from '../components/layout/SegmentedTabs'
import BibleReader from '../components/bible/BibleReader'

const BibleStudiesPanel = lazy(() => import('../components/bible/BibleStudiesPanel'))

// Bibel-Tab: Reader + „Bibelstudien“ (Räume mit Terminen, Leitung, Raumchat).
// Der Reader bleibt beim Umschalten gemountet (Position/Marker bleiben erhalten).
export default function BibleView() {
  const { t } = useT()
  const [searchParams] = useSearchParams()
  const [tab, setTab] = useState('bible')
  const { studies: newStudies } = useNavCounts()
  useMarkSeen(tab === 'studies' ? 'studies' : null)
  const bookParam = searchParams.get('book')
  // Öffnet die Leitung eine Stelle (Link /bible?book=…), zurück zum Reader springen.
  useEffect(() => { if (bookParam) setTab('bible') }, [bookParam, searchParams])
  return (
    <div className="min-h-screen" style={{ backgroundColor: 'var(--color-bg)' }}>
      <div className="sticky top-0 z-30 px-4 py-2" style={{ backgroundColor: 'var(--color-bg)', height: 56 }}>
        <SegmentedTabs
          tabs={[{ key: 'bible', label: t('Bibel') }, { key: 'studies', label: t('Bibelstudium'), badge: newStudies }]}
          active={tab} onSelect={setTab} hint
        />
      </div>
      <div style={{ display: tab === 'bible' ? 'block' : 'none' }}><BibleReader /></div>
      {tab === 'studies' && <Suspense fallback={null}><BibleStudiesPanel /></Suspense>}
    </div>
  )
}
