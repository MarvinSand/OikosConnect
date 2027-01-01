import { useEffect, useState } from 'react'
import { ChevronRight, RadioTower } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../../../lib/supabase'
import { useT } from '../../../i18n'
import { useStreak } from '../../../hooks/useStreak'
import { AvatarStack } from '../../common/Avatar'

// Wer betet gerade im Live-Gebet? Alle 30 s neu.
export function useLiveStatus() {
  const { live } = useStreak()
  const [status, setStatus] = useState(null)
  useEffect(() => {
    let stop = false
    const ask = async () => {
      if (document.hidden) return
      const { data } = await supabase.rpc('get_live_prayer_status')
      if (!stop && data && !Array.isArray(data)) setStatus(data)
    }
    ask()
    const id = setInterval(ask, 30000)
    return () => { stop = true; clearInterval(id) }
  }, [])
  return { count: status?.count ?? live ?? 0, people: status?.people || [] }
}

// Brücke vom Gebetsmodus ins Live-Gebet
export default function LiveInvite({ after = false, onClose }) {
  const { t } = useT()
  const navigate = useNavigate()
  const { count, people } = useLiveStatus()
  return (
    <button type="button" className="pm-live" onClick={() => { onClose(); navigate('/live') }}>
      <span className={`pm-live-dot${count ? ' hot' : ''}`}><RadioTower size={21} /></span>
      <span className="pm-main">
        <b>{after ? t('Live zusammen weiterbeten') : t('Jetzt live zusammen beten')}</b>
        <small>{count === 0 ? t('Mach den Anfang, andere kommen dazu') : count === 1 ? t('1 Person betet gerade') : t('{n} beten gerade', { n: count })}</small>
      </span>
      {people.length > 0 && <span className="pm-live-faces"><AvatarStack people={people.slice(0, 3)} max={3} size={28} ringColor="#3A3350" /></span>}
      <ChevronRight size={19} style={{ flexShrink: 0, opacity: .7 }} />
    </button>
  )
}
