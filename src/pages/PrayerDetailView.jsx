import { useState, useEffect } from 'react'
import { useParams } from 'react-router-dom'
import { useGoBack } from '../hooks/useGoBack'
import PageHeader from '../components/layout/PageHeader'
import NotFoundState from '../components/common/NotFoundState'
import { supabase } from '../lib/supabase'
import PrayerCardList from '../components/prayer/PrayerCardList'
import PrayerNoteRow from '../components/prayer/PrayerNoteRow'
import { normalizePrayer, KIND_OIKOS, KIND_PERSONAL } from '../lib/prayerModel'
import { useT } from '../i18n'

const PROFILE_SELECT = 'profiles!owner_id(id, username, full_name, gender, is_christian, avatar_url)'

// Einzelnes Gebet – analog zur Feed-Detailseite (FeedPostView). Lädt das Gebet
// direkt per ID und zeigt es mit der gemeinsamen Gebets-Karte, also denselben
// Aktionen wie überall sonst (beten, kommentieren, Liste, weiterleiten).
export default function PrayerDetailView() {
  const { t } = useT()
  const { id } = useParams()
  const goBack = useGoBack('/prayers')

  const [prayer, setPrayer] = useState(null)
  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)

  useEffect(() => { load() /* eslint-disable-next-line */ }, [id])

  async function load() {
    setLoading(true)
    setNotFound(false)

    // 1) Persönliches Anliegen (Feed, Community, geteilt)
    const { data: personal } = await supabase
      .from('personal_prayer_requests')
      .select(`*, ${PROFILE_SELECT}`)
      .eq('id', id)
      .maybeSingle()

    if (personal) {
      setPrayer(normalizePrayer(personal, { kind: KIND_PERSONAL }))
      setLoading(false)
      return
    }

    // 2) Oikos-Anliegen (an eine Person gebunden)
    const { data: perPerson } = await supabase
      .from('prayer_requests')
      // owner_id verweist auf auth.users, ein profiles-Embed ließe die Abfrage scheitern
      .select('*, oikos_people!person_id(name, is_christian, map_id)')
      .eq('id', id)
      .maybeSingle()

    if (perPerson) {
      setPrayer(normalizePrayer(perPerson, { kind: KIND_OIKOS }))
      setLoading(false)
      return
    }

    setNotFound(true)
    setLoading(false)
  }

  if (!loading && notFound) return <NotFoundState title={t('Gebet')} text={t('Gebet nicht gefunden')} />

  return (
    <div className="page-col" style={{ minHeight: '100%', backgroundColor: 'var(--color-bg)' }}>
      <PageHeader title={t('Gebet')} onBack={goBack} />

      <div style={{ padding: '14px 16px 90px', maxWidth: 640, margin: '0 auto' }}>
        {loading && <p style={{ color: 'var(--color-text-tertiary)', textAlign: 'center', padding: 40 }}>{t('Lädt…')}</p>}
        {!loading && prayer && (
          <>
            <PrayerCardList prayers={[prayer]} onChanged={goBack} />
            <PrayerNoteRow prayer={prayer} />
          </>
        )}
      </div>
    </div>
  )
}
