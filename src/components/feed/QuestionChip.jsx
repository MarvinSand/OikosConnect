import { useNavigate } from 'react-router-dom'
import { questionDay, questionText } from '../../lib/dailyQuestion'
import { openEngage } from '../../lib/engage'
import { useHomeEngagementState } from '../../hooks/useHomeEngagement'
import { useT } from '../../i18n'
import '../engage/engage.css'

// Zeigt über einer Antwort, auf welche „Frage des Tages“ sie sich bezieht.
// Heutige Frage: Tippen öffnet alle Antworten, wer noch nicht geantwortet hat, kann das gleich hier.
export default function QuestionChip({ post }) {
  const { t } = useT()
  const navigate = useNavigate()
  const home = useHomeEngagementState()
  const q = post?.question
  if (!q) return null
  const today = post.question_day === questionDay()
  const open = today && home?.question?.id === q.id && !home.question.mine
  return (
    <div className="q-chip" onClick={e => { if (today) { e.stopPropagation(); navigate('/question') } }}>
      <span aria-hidden="true" style={{ fontSize: 17, lineHeight: 1.25, flexShrink: 0 }}>{q.emoji}</span>
      <span style={{ flex: 1, minWidth: 0 }}>{questionText(q)}</span>
      {open && (
        <button type="button" className="q-chip-btn" onClick={e => { e.stopPropagation(); openEngage('question', { question: home.question }) }}>
          {t('Auch antworten')}
        </button>
      )}
    </div>
  )
}
