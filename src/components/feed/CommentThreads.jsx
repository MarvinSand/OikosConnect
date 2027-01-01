import { useState } from 'react'
import FeedCardFrame, { CONTENT_INSET } from './FeedCardFrame'
import { repliesBelow, topLevel } from '../../lib/commentTree'
import { useT } from '../../i18n'

const SHOWN = 2

// Kommentare als Gespräch: unter jedem Kommentar stehen seine Antworten, durch die Linie
// in der Avatar-Spalte verbunden, mit „Antwort an …“. Lange Gespräche klappen auf Tipp auf.
// render(comment, { replyTo, threadLineBefore, threadLineAfter }) liefert die Karte.
export default function CommentThreads({ comments, render }) {
  const { t } = useT()
  const [open, setOpen] = useState(() => new Set())
  const byId = new Map(comments.map(c => [c.id, c]))

  return topLevel(comments).map(top => {
    const replies = repliesBelow(comments, top.id)
    // Genau eine weitere Antwort gleich zeigen statt sie hinter einem Knopf zu verstecken
    const shown = open.has(top.id) || replies.length <= SHOWN + 1 ? replies : replies.slice(0, SHOWN)
    const more = replies.length - shown.length
    return (
      <div key={top.id}>
        {[top, ...shown].map((c, i, all) => (
          <div key={c.id}>
            {render(c, {
              replyTo: i > 0 ? byId.get(c.parent_id)?.profiles : null,
              threadLineBefore: i > 0,
              threadLineAfter: i < all.length - 1 || more > 0,
            })}
          </div>
        ))}
        {more > 0 && (
          <FeedCardFrame threadLineBefore>
            <button
              onClick={() => setOpen(prev => new Set(prev).add(top.id))}
              style={{ display: 'block', width: '100%', border: 'none', background: 'none', cursor: 'pointer', textAlign: 'left', padding: `10px 16px 14px ${CONTENT_INSET}px`, fontFamily: 'var(--font-ui)', fontSize: 14, fontWeight: 600, color: 'var(--color-accent-dark)' }}
            >
              {t('{n} weitere Antworten anzeigen', { n: more })}
            </button>
          </FeedCardFrame>
        )}
      </div>
    )
  })
}
