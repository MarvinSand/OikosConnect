import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import PageHeader from '../components/layout/PageHeader'
import PrayerOverview from '../components/prayer/me/PrayerOverview'
import { usePrayerOverview } from '../hooks/usePrayerOverview'
import { useToast } from '../context/ToastContext'
import { openEngage } from '../lib/engage'
import { requestTable } from '../lib/prayerModel'
import { supabase } from '../lib/supabase'
import { offerTestimony } from '../lib/testimony'
import { haptic } from '../lib/haptics'
import { useT } from '../i18n'

// „Mein Gebet“ (/prayer/me): eigene Serie, Menschen, Anliegen, gemeinsame Serien, Monat
export default function MyPrayerView() {
  const { t } = useT()
  const { showToast } = useToast()
  const navigate = useNavigate()
  const { data, error, reload, patch } = usePrayerOverview()

  const actions = useMemo(() => {
    const chains = fn => patch(d => ({ chains: fn(d.chains || []) }))
    return {
      pray: () => navigate('/prayers?open=mode'),
      live: () => navigate('/live'),
      openPerson: p => openEngage('personPrayer', { person: p, today: data?.today, onPrayed: reload }),
      openMap: () => navigate('/profile'),
      openRequest: r => navigate(r.kind === 'oikos' ? `/map/${r.map_id}?openPerson=${r.person_id}` : `/prayer/${r.id}`),
      async answered(r, yes) {
        if (yes) haptic('success')
        const { error: err } = await supabase.from(requestTable(r.kind)).update({ is_answered: yes, answered_at: yes ? new Date().toISOString() : null }).eq('id', r.id)
        if (err) { showToast(t('Speichern fehlgeschlagen'), 'error'); reload(); return }
        if (yes) offerTestimony({ title: r.title, isPublic: r.kind === 'personal' && r.visibility === 'public' })
      },
      addRequest: () => navigate('/prayers?create=1'),
      openCommunity: (c, chain) => navigate(`/community/${c.id}${chain ? `?chain=${chain}` : ''}`),
      chainChanged: next => { chains(list => list.map(c => (c.id === next.id ? { ...c, ...next } : c))); reload() },
      startChain: () => openEngage('chainCreate', { communities: data?.communities || [], onCreated: c => chains(list => [c, ...list]) }),
      openProfile: p => navigate(`/user/${p.id}`),
      askPrayer: () => navigate('/prayers?create=1'),
      review: () => openEngage('review', { month: `${data?.today?.slice(0, 7)}-01` }),
      stats: () => navigate('/prayer/stats'),
    }
  }, [navigate, reload, patch, data?.today, data?.communities, showToast, t])

  return (
    <div className="page-col" style={{ minHeight: '100%' }}>
      <PageHeader title={t('Mein Gebet')} />
      <div style={{ padding: '16px 16px 28px' }}>
        {error && !data ? (
          <div style={{ padding: '56px 20px', textAlign: 'center', fontFamily: 'var(--font-ui)' }}>
            <p style={{ margin: '0 0 16px', fontSize: 15, color: 'var(--color-text-secondary)' }}>{t('Deine Übersicht konnte nicht geladen werden.')}</p>
            <button className="me-btn" style={{ margin: '0 auto' }} onClick={reload}>{t('Erneut versuchen')}</button>
          </div>
        ) : <PrayerOverview data={data} live={data?.live || 0} actions={actions} />}
      </div>
    </div>
  )
}
