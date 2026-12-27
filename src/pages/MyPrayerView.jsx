import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import PageHeader from '../components/layout/PageHeader'
import PrayerOverview from '../components/prayer/me/PrayerOverview'
import { usePrayerOverview } from '../hooks/usePrayerOverview'
import { useT } from '../i18n'

// „Mein Gebet“ (/prayer/me): eigene Serie, Menschen, Anliegen, gemeinsame Serien, Monat
export default function MyPrayerView() {
  const { t } = useT()
  const navigate = useNavigate()
  const { data } = usePrayerOverview()
  const actions = useMemo(() => ({
    pray: () => navigate('/prayers?open=mode'),
    live: () => navigate('/live'),
    openPerson: () => {}, openMap: () => {}, openRequest: () => {}, answered: () => {}, addRequest: () => {},
    openCommunity: () => {}, prayChain: () => {}, startChain: () => {}, openProfile: () => {}, askPrayer: () => {}, review: () => {}, stats: () => navigate('/prayer/stats'),
  }), [navigate])

  return (
    <div className="page-col" style={{ minHeight: '100%' }}>
      <PageHeader title={t('Mein Gebet')} />
      <div style={{ padding: '16px 16px 28px' }}>
        <PrayerOverview data={data} live={data?.live || 0} actions={actions} />
      </div>
    </div>
  )
}
