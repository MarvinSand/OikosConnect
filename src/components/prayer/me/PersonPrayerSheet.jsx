import { useEffect, useState } from 'react'
import { Check, ChevronRight } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import Sheet from '../../engage/Sheet'
import { RecencyRing, sinceLabel } from './PeopleCard'
import { firstName, personName } from '../../common/Avatar'
import { supabase } from '../../../lib/supabase'
import { KIND_OIKOS, KIND_PERSONAL, categoryEmoji, logColumn, logTable } from '../../../lib/prayerModel'
import { useAuth } from '../../../hooks/useAuth'
import { prayedNow } from '../../../hooks/useStreak'
import { useToast } from '../../../context/ToastContext'
import { useT } from '../../../i18n'
import { haptic } from '../../../lib/haptics'
import { burst } from '../../../lib/burst'
import './me.css'

// „Für Anna beten“: die offenen Anliegen einer Person, jedes mit eigenem Gebets-Knopf.
// person kommt aus der Gebetsübersicht (type 'user' = Geschwister, 'oikos' = Oikos-Map).
export default function PersonPrayerSheet({ person, today, onPrayed, onClose }) {
  const { t } = useT()
  const { user } = useAuth()
  const { showToast } = useToast()
  const navigate = useNavigate()
  const oikos = person.type === 'oikos'
  const kind = oikos ? KIND_OIKOS : KIND_PERSONAL
  const [rows, setRows] = useState(null)
  const [done, setDone] = useState(() => new Set())
  const [last, setLast] = useState(person.last_prayed_at)

  useEffect(() => {
    let stop = false
    const q = oikos
      ? supabase.from('prayer_requests').select('id, title, description, created_at').eq('person_id', person.id)
      : supabase.from('personal_prayer_requests').select('id, title, description, category, created_at').eq('owner_id', person.id)
    q.eq('is_answered', false).order('created_at', { ascending: false }).limit(20).then(({ data }) => { if (!stop) setRows(data || []) })
    return () => { stop = true }
  }, [oikos, person.id])

  async function pray(r, e) {
    if (done.has(r.id)) return
    haptic('success'); burst(e.currentTarget, 'prayer')
    setDone(prev => new Set(prev).add(r.id))
    const { error } = await supabase.from(logTable(kind)).insert({ [logColumn(kind)]: r.id, user_id: user.id })
    if (error) {
      setDone(prev => { const next = new Set(prev); next.delete(r.id); return next })
      showToast(t('Das hat nicht geklappt. Versuche es noch einmal.'), 'error')
      return
    }
    setLast(new Date().toISOString())
    prayedNow(); onPrayed?.()
  }
  function go(path) { onClose(); navigate(path) }
  const name = firstName(person)

  return (
    <Sheet onClose={onClose} label={t('Für {name} beten', { name })}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 14, margin: '6px 0 14px' }}>
        <RecencyRing person={{ ...person, last_prayed_at: last, open: 0 }} today={today} size={70} />
        <div style={{ minWidth: 0 }}>
          <h2 style={{ margin: 0, fontSize: 21, fontWeight: 800, letterSpacing: '-.02em', lineHeight: 1.2, overflowWrap: 'anywhere' }}>{t('Für {name} beten', { name })}</h2>
          <p className="me-sub" style={{ marginTop: 3 }}>{last ? t('zuletzt {when}', { when: sinceLabel(last, today) }) : t('noch nicht gebetet')}{person.times > 0 && ` · ${person.times + done.size}×`}</p>
        </div>
      </div>

      {rows === null && <div style={{ height: 72, borderRadius: 18, backgroundColor: 'var(--color-fill)' }} />}
      {rows?.length === 0 && (
        <p className="me-sub" style={{ marginBottom: 12, fontSize: 14.5 }}>
          {oikos ? t('Für {name} ist gerade kein Anliegen offen. Trage eins ein, dann denkst du beim Beten daran.', { name }) : t('{name} hat gerade kein offenes Anliegen geteilt. Bring {name} trotzdem vor Gott.', { name })}
        </p>
      )}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {rows?.map(r => {
          const ok = done.has(r.id)
          return (
            <div key={r.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '13px 12px 13px 15px', borderRadius: 18, backgroundColor: 'var(--color-surface)', border: '1px solid var(--color-border)' }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <p style={{ margin: 0, fontSize: 15.5, fontWeight: 650, lineHeight: 1.3, overflowWrap: 'anywhere' }}>{categoryEmoji(r.category)} {r.title}</p>
                {r.description && <p className="me-sub" style={{ marginTop: 3, display: '-webkit-box', WebkitLineClamp: 4, WebkitBoxOrient: 'vertical', overflow: 'hidden', whiteSpace: 'pre-line' }}>{r.description}</p>}
              </div>
              <button type="button" className={`me-pray${ok ? ' done' : ''}`} onClick={e => pray(r, e)} aria-pressed={ok} aria-label={ok ? t('Gebetet') : t('Beten')}>
                {ok ? <Check size={22} strokeWidth={2.8} /> : <span aria-hidden="true">🙏</span>}
              </button>
            </div>
          )
        })}
      </div>
      <button type="button" className="me-link" style={{ margin: '14px 0 0' }} onClick={() => go(oikos ? `/map/${person.map_id}?openPerson=${person.id}` : `/user/${person.id}`)}>
        {oikos ? t('In der Oikos-Map öffnen') : t('Profil von {name}', { name: personName(person) })} <ChevronRight size={16} />
      </button>
    </Sheet>
  )
}
