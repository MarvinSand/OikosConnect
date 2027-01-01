import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Bell, BellOff, Headphones, UserPlus, X } from 'lucide-react'
import { useT } from '../i18n'
import { useAuth } from '../hooks/useAuth'
import { useGoBack } from '../hooks/useGoBack'
import { useIsAppAdmin } from '../hooks/useIsAppAdmin'
import { useLivePrayer } from '../hooks/useLivePrayer'
import { useHoldCelebration } from '../hooks/useStreak'
import { useToast } from '../context/ToastContext'
import { publicOrigin } from '../lib/platform'
import { haptic } from '../lib/haptics'
import { burst } from '../lib/burst'
import { chime } from '../lib/chime'
import { duckWorship } from '../lib/worship'
import { rememberPrayer } from '../lib/laterList'
import { KIND_PERSONAL } from '../lib/prayerModel'
import { AvatarStack, personName } from '../components/common/Avatar'
import WorshipButton from '../components/common/WorshipButton'
import ShareSheet from '../components/common/ShareSheet'
import ModerationSheet from '../components/common/ModerationSheet'
import PrayerGlobe from '../components/live/PrayerGlobe'
import LiveCard from '../components/live/LiveCard'
import LiveChat from '../components/live/LiveChat'
import LiveFloats from '../components/live/LiveFloats'
import LiveVoice from '../components/live/LiveVoice'
import { useLiveVoice } from '../components/live/useLiveVoice'
import { InviteSheet, LineSheet, PeopleSheet } from '../components/live/LiveSheets'
import '../components/live/live.css'

const SOUND = 'oikos_live_bell'

// Bildschirm anlassen, solange man betet
function useWakeLock() {
  useEffect(() => {
    let lock = null; let gone = false
    const get = async () => {
      if (document.hidden) return
      try { const l = await navigator.wakeLock?.request('screen'); if (gone) l?.release(); else lock = l } catch { /* nicht überall erlaubt */ }
    }
    get()
    document.addEventListener('visibilitychange', get)
    return () => { gone = true; document.removeEventListener('visibilitychange', get); lock?.release?.().catch(() => {}) }
  }, [])
}

// Live-Gebet: Alle beten zur selben Zeit für dasselbe Anliegen, jede Minute kommt das nächste.
export default function LivePrayer() {
  const { t } = useT()
  const { user } = useAuth()
  const { isAppAdmin } = useIsAppAdmin()
  const { showToast } = useToast()
  const navigate = useNavigate()
  const goBack = useGoBack('/')
  const stage = useRef(null); const globe = useRef(null); const floats = useRef(null)
  const [bell, setBell] = useState(() => localStorage.getItem(SOUND) === '1')
  const [sheet, setSheet] = useState(null) // { kind: people|invite|share|line|report, line? }
  const bellRef = useRef(bell); bellRef.current = bell
  useHoldCelebration()
  useWakeLock()

  const live = useLivePrayer({
    onAmen: useCallback(u => { globe.current?.amen(u.id); floats.current?.(u) }, []),
    onSlot: useCallback(() => { globe.current?.wave(); haptic('light'); if (bellRef.current) chime() }, []),
  })
  const voice = useLiveVoice(live.room)
  const on = live.state === 'on'
  // Im Sprachraum tritt die Musik hinter die Stimmen zurück
  useEffect(() => { duckWorship(!!voice.joined); return () => duckWorship(false) }, [voice.joined])
  const [saved, setSaved] = useState(() => new Set()) // hier gemerkte Anliegen
  async function remember(id) {
    haptic('success'); setSaved(s => new Set(s).add(id))
    try { await rememberPrayer(user.id, KIND_PERSONAL, id); showToast(t('In „Später beten“ gespeichert')) }
    catch { setSaved(s => { const n = new Set(s); n.delete(id); return n }); showToast(t('Speichern fehlgeschlagen'), 'error') }
  }

  // Beim Rausgehen kurz sagen, wofür man gebetet hat
  const prayed = useRef(0); prayed.current = live.prayed
  const bye = useRef(null); bye.current = () => {
    const n = prayed.current
    if (n > 0) showToast(n === 1 ? t('Du hast für 1 Anliegen mitgebetet 🙏') : t('Du hast für {n} Anliegen mitgebetet 🙏', { n }))
  }
  useEffect(() => () => bye.current(), [])

  function fail(e) {
    const m = e?.message || ''
    showToast(/rate_limited/.test(m) ? t('Kurz durchatmen, gleich geht es weiter.') : /banned/.test(m) ? t('Du kannst hier gerade nicht schreiben.') : t('Das hat nicht geklappt. Versuche es noch einmal.'), 'error')
  }
  async function amen(e) {
    haptic(live.amens.mine ? 'light' : 'success')
    burst(e.currentTarget, 'prayer'); globe.current?.amen(user.id)
    try { await live.amen() } catch (err) { fail(err) }
  }
  async function say(text) {
    haptic('light')
    try { await live.say(text); return true } catch (err) { fail(err); return false }
  }
  function thanks(e) { burst(e.currentTarget, 'heart'); say(t('Danke euch!') + ' ❤️') }
  function toggleBell() {
    const next = !bell
    setBell(next); localStorage.setItem(SOUND, next ? '1' : '0')
    if (next) { chime(); showToast(t('Die Glocke klingt, wenn das nächste Anliegen kommt.')) }
  }
  const warned = useRef(false)
  async function joinVoice() {
    if (voice.other !== null && !warned.current) { warned.current = true; showToast(t('Du bist noch in einem anderen Anruf. Tippe noch einmal, um zu wechseln.')); return }
    haptic('medium')
    await voice.join()
  }
  useEffect(() => { if (voice.error) showToast(t('Der Sprachraum ist gerade nicht erreichbar.'), 'error') }, [voice.error]) // eslint-disable-line react-hooks/exhaustive-deps

  const others = live.people.filter(p => p.id !== user?.id)
  const close = () => setSheet(null)
  const profile = id => navigate(`/user/${id}`)

  return (
    <div className="lv" data-no-swipe-back>
      <PrayerGlobe people={live.people} stageRef={stage} apiRef={globe} />
      <main className="lv-main">
        <header className="lv-top">
          <button className="lv-round" onClick={goBack} aria-label={t('Live-Gebet verlassen')}><X size={21} /></button>
          <span style={{ flex: 1 }} />
          <WorshipButton className="lv-round" liveNow={on ? live.now : null} />
          <button className={`lv-round${bell ? ' on' : ''}`} onClick={toggleBell} aria-pressed={bell} aria-label={t('Glocke beim nächsten Anliegen')}>{bell ? <Bell size={19} /> : <BellOff size={19} />}</button>
          <button className="lv-round" onClick={() => setSheet({ kind: 'invite' })} aria-label={t('Geschwister einladen')}><UserPlus size={19} /></button>
        </header>
        <button className="lv-pill" onClick={() => setSheet({ kind: 'people' })} disabled={!on}>
          <i className="lv-dot" />
          {on ? <><strong key={live.count} className="lv-pop">{live.count}</strong><span>{live.count === 1 ? t('Person betet gerade live') : t('beten gerade live')}</span></> : <span>{t('Live-Gebet')}</span>}
          {others.length > 0 && <span className="lv-faces"><AvatarStack people={others.slice(0, 3)} max={3} size={26} ringColor="#0D1333" /></span>}
        </button>
        <div ref={stage} className="lv-stage"><LiveFloats apiRef={floats} /></div>
        <LiveCard live={live} onAmen={amen} onThanks={thanks} onAsk={() => navigate('/prayers?create=1')} onProfile={profile} saved={saved} onSave={remember} />
      </main>
      <LiveChat
        lines={live.lines} disabled={!on} onSay={say} onLine={line => setSheet({ kind: 'line', line })}
        voice={<LiveVoice voice={voice} />}
        voiceButton={!voice.joined && live.room && (
          <button type="button" className="lv-voicebtn" onClick={joinVoice} aria-label={voice.count ? t('Sprachraum betreten, {n} sind dabei', { n: voice.count }) : t('Sprachraum betreten')}>
            <Headphones size={18} /><span>{t('Audio')}</span>{voice.count > 0 && <i>{voice.count}</i>}
          </button>
        )}
      />

      {sheet?.kind === 'people' && <PeopleSheet live={live} me={user?.id} onProfile={profile} onInvite={() => setSheet({ kind: 'invite' })} onClose={close} />}
      {sheet?.kind === 'invite' && <InviteSheet live={live} onShare={() => setSheet({ kind: 'share' })} onClose={close} />}
      {sheet?.kind === 'share' && (
        <ShareSheet
          heading={t('Zum Live-Gebet einladen')} url={`${publicOrigin()}/live`} feed={false} onClose={close}
          preview={{ title: t('Live-Gebet'), subtitle: t('Jede Minute ein Anliegen. Bete mit!'), emoji: '🙏' }}
          text={t('Wir beten gerade live zusammen, jede Minute für ein anderes Anliegen. Komm dazu!')}
        />
      )}
      {sheet?.kind === 'line' && (
        <LineSheet
          line={sheet.line} isAdmin={isAppAdmin} onProfile={profile} onClose={close}
          onReport={() => setSheet({ kind: 'report', line: sheet.line })}
          onRemove={() => { live.remove(sheet.line.id); close() }}
        />
      )}
      {sheet?.kind === 'report' && (
        <ModerationSheet contentType="live_prayer_message" contentId={sheet.line.id} authorId={sheet.line.user.id} authorName={personName(sheet.line.user)} onClose={close} onBlocked={live.retry} />
      )}
    </div>
  )
}
