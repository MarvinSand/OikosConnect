import { ChevronRight } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useT } from '../../i18n'
import { useStreak } from '../../hooks/useStreak'
import '../engage/engage.css'

// Schmaler Einstieg ins Live-Gebet (Gebete-Seite)
export default function LiveRow({ style }) {
  const { t } = useT()
  const navigate = useNavigate()
  const { live } = useStreak()
  return (
    <button type="button" className="live-row press-scale" style={style} onClick={() => navigate('/live')}>
      <span className="live-badge"><i />LIVE</span>
      <span className="live-row-text"><b>{t('Gemeinsam live beten')}</b>{live > 0 && <small>{live === 1 ? t('1 Person betet gerade') : t('{n} beten gerade', { n: live })}</small>}</span>
      <ChevronRight size={19} />
    </button>
  )
}
