import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useT } from '../../i18n'
import { useAuth } from '../../hooks/useAuth'
import { useHoldCelebration } from '../../hooks/useStreak'
import { usePrayerSession } from '../../hooks/usePrayerSession'
import { sortItems } from '../../hooks/usePrayerModeSource'
import { chime } from '../../lib/chime'
import { setPrayerResume } from '../../lib/prayerResume'
import BodyPortal from '../common/BodyPortal'
import Avatar from '../common/Avatar'
import ModeSetup from './mode/ModeSetup'
import ModeSession from './mode/ModeSession'
import ModeFinish from './mode/ModeFinish'
import { useModeExtras } from './mode/useModeExtras'
import { useModePrayers } from './mode/useModePrayers'
import { FIXED_SORTS, limitItems, readOptions, saveOptions, startOptions, whoOf } from './mode/modeOptions'
import './mode/mode.css'

// Gebetsmodus: vorbereiten, beten, Abschluss. Immer im Nacht-Look wie das Live-Gebet.
// items: [{ type: 'personal' | 'oikos' | 'topic', request, prayer? }]. Kommen sie aus der Auswahl
// (PrayerModeSetupSheet), ist alles eingestellt und es geht direkt los.
export default function GuidedPrayerMode({ items, listId, listName, goalId, dailyPrayerId, onClose }) {
  const { t } = useT()
  const { user } = useAuth()
  const navigate = useNavigate()
  const [ready] = useState(() => startOptions.get(items) || null)
  const [options, setOptions] = useState(() => ready || { ...readOptions(), minutes: 0, sort: 'given' })
  const [total, setTotal] = useState({ count: 0, duration: 0, goalMinutes: 0 })
  const [seen] = useState(() => new Set())
  const sheetOpen = useRef(false)
  const auto = useRef(false); auto.current = options.auto
  useHoldCelebration()

  const session = usePrayerSession({
    onExpire: () => { if (auto.current && !sheetOpen.current) { chime(); act.current.amen() } },
  })
  const act = useRef(session); act.current = session
  const ids = useMemo(() => session.cards.filter(c => c.type !== 'topic' && c.request?.id).map(c => c.request.id), [session.cards])
  const extras = useModeExtras(user?.id, ids)
  const prayerOf = useModePrayers(session.cards.length ? session.cards : items, user?.id)
  const round = useRef(null) // { options, refs } der laufenden Runde

  function begin(list, opts, refs) {
    list.forEach(i => { if (i.request?.id) seen.add(i.request.id) })
    round.current = { options: opts, refs }
    setPrayerResume(null)
    session.start(list, { seconds: opts.seconds, ...refs })
  }
  const first = { listId, goalId, dailyPrayerId }
  useEffect(() => { if (ready) begin(items, ready, first) }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // In die Oikos Map oder ein Profil: Gebetetes speichern, den Rest zum Weiterbeten merken
  function go(path) {
    const rest = session.cards.filter((_, i) => i >= session.cardIndex && !session.prayed.has(i))
    session.finish()
    onClose()
    if (rest.length) setPrayerResume({ userId: user?.id, items: rest, ...round.current })
    navigate(path)
  }

  // Über mehrere Runden zusammenzählen
  useEffect(() => {
    const s = session.summary
    if (s) setTotal(x => ({ count: x.count + s.count, duration: x.duration + s.duration, goalMinutes: x.goalMinutes + s.goalMinutes }))
  }, [session.summary])

  // Ohne ein einziges Amen gibt es nichts zusammenzufassen
  const nothing = session.phase === 'finished' && total.count === 0 && session.summary?.count === 0
  useEffect(() => { if (nothing) onClose() }, [nothing]) // eslint-disable-line react-hooks/exhaustive-deps

  if (session.phase === 'idle' && !ready) {
    const single = items.length === 1 ? items[0] : null
    const count = limitItems(items, options).length
    return (
      <ModeSetup
        title={listName || (single ? single.request?.title : null) || t('Deine Gebetszeit')}
        lead={single ? whoOf(single, user?.id, prayerOf(single)).kicker : null}
        options={options} onChange={o => { setOptions(o); saveOptions({ seconds: o.seconds, auto: o.auto }) }}
        sorts={FIXED_SORTS} count={count} onClose={onClose}
        onStart={() => begin(limitItems(options.sort === 'random' ? sortItems(items) : items, options), options, first)}
      >
        {!single && (
          <div className="pm-list">
            {items.slice(0, 6).map((item, i) => {
              const who = whoOf(item, user?.id, prayerOf(item))
              return (
                <div key={item.request?.id || i} className="pm-row" style={{ cursor: 'default' }}>
                  {who.person ? <Avatar person={who.person} size={44} /> : <span className="pm-icon">{who.emoji}</span>}
                  <span className="pm-main"><b>{item.request?.title}</b><small>{who.kicker}</small></span>
                </div>
              )
            })}
            {items.length > 6 && <p className="pm-lead" style={{ paddingLeft: 58 }}>{t('und {n} weitere', { n: items.length - 6 })}</p>}
          </div>
        )}
      </ModeSetup>
    )
  }
  // Per Portal an body: geöffnet wird auch aus SwipePager-Seiten
  return (
    <BodyPortal>
      <div className="pm now" data-theme="dark" role="dialog" aria-modal="true" aria-label={t('Gebetsmodus')}>
        {session.phase === 'running' && session.card && <ModeSession session={session} prayerOf={prayerOf} onGo={go} extras={extras} userId={user?.id} sheetOpen={sheetOpen} onClose={session.finish} />}
        {session.phase === 'finished' && !nothing && <ModeFinish total={total} seen={seen} userId={user?.id} onMore={list => begin(list, options, {})} onClose={onClose} />}
      </div>
    </BodyPortal>
  )
}
