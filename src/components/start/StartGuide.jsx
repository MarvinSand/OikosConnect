import { useEffect, useRef, useState } from 'react'
import { Check, Hash, Loader2, Plus, Users } from 'lucide-react'
import BodyPortal from '../common/BodyPortal'
import SearchField from '../common/SearchField'
import Avatar, { personName } from '../common/Avatar'
import StreakFlame from '../prayer/me/StreakFlame'
import Confetti from '../ui/Confetti'
import { supabase } from '../../lib/supabase'
import { communityCover, getInitials } from '../../lib/communityTheme'
import { useAuth } from '../../hooks/useAuth'
import { refreshHomeEngagement, useHomeEngagementState } from '../../hooks/useHomeEngagement'
import { prayedNow, useHoldCelebration, useStreak } from '../../hooks/useStreak'
import { useToast } from '../../context/ToastContext'
import { burst } from '../../lib/burst'
import { haptic } from '../../lib/haptics'
import { useT } from '../../i18n'
import '../engage/engage.css'
import './start.css'

// Einstieg nach der Anmeldung: 3 Geschwister, eine Community, ein Gebet.
export default function StartGuide({ step = 0, onClose }) {
  const { t } = useT()
  const [i, setI] = useState(step)
  const [added, setAdded] = useState(0)
  const [joined, setJoined] = useState(false)
  const start = useHomeEngagementState()?.start
  const siblings = Math.min(3, (start?.siblings || 0) + added)
  useHoldCelebration()
  const close = () => { refreshHomeEngagement(); onClose() }
  const next = () => { haptic('light'); setI(n => n + 1) }

  return (
    <BodyPortal>
      <div className="sg" role="dialog" aria-modal="true" aria-label={t('Start in 3 Schritten')} data-no-swipe-back="">
        <header className="sg-top">
          <div className="sg-dots" aria-label={t('Schritt {n} von 3', { n: Math.min(3, i + 1) })}>
            {[0, 1, 2].map(n => <i key={n} className={n < i ? 'full' : n === i ? 'now' : ''} />)}
          </div>
          {i < 3 && <button type="button" className="sg-skip" onClick={close}>{t('Später')}</button>}
        </header>
        <div className="sg-body hide-scrollbar" key={i}>
          {i === 0 && <Siblings count={siblings} onAdded={() => setAdded(n => n + 1)} />}
          {i === 1 && <Communities joined={joined || (start?.communities || 0) > 0} onJoined={() => setJoined(true)} />}
          {i === 2 && <FirstPrayer onDone={next} />}
          {i === 3 && <Done />}
        </div>
        {i !== 2 && (
          <footer className="sg-foot">
            <button type="button" className={`eg-btn wide press-scale ${(i === 0 && siblings < 3) || (i === 1 && !joined && !start?.communities) ? 'soft' : ''}`} onClick={i === 3 ? close : next}>
              {i === 3 ? t('Los geht’s') : i === 0 && siblings < 3 ? t('Weiter mit {n} von 3', { n: siblings }) : t('Weiter')}
            </button>
          </footer>
        )}
      </div>
    </BodyPortal>
  )
}

const Head = ({ emoji, title, text }) => (
  <div className="sg-head">
    <span aria-hidden="true" className="sg-emoji">{emoji}</span>
    <h1>{title}</h1>
    <p>{text}</p>
  </div>
)
const Rows = () => [0, 1, 2, 3].map(n => <div key={n} style={{ height: 64, borderRadius: 18, marginBottom: 8, backgroundColor: 'var(--color-bg-secondary)', animation: 'pulse 1.5s ease-in-out infinite' }} />)

// ─── 1) Geschwister ──────────────────────────────────────────
function Siblings({ count, onAdded }) {
  const { t } = useT()
  const { user } = useAuth()
  const { showToast } = useToast()
  const [query, setQuery] = useState('')
  const [rows, setRows] = useState(null)
  const [sent, setSent] = useState(() => new Set())
  const q = query.trim()

  useEffect(() => {
    let off = false
    const id = setTimeout(async () => {
      const { data } = await supabase.rpc('get_sibling_directory', { p_sort: 'mutual', p_query: q || null, p_limit: 20, p_offset: 0 })
      if (!off) setRows(Array.isArray(data) ? data : [])
    }, q ? 300 : 0)
    return () => { off = true; clearTimeout(id) }
  }, [q])

  async function add(p) {
    haptic('light')
    setSent(s => new Set(s).add(p.id))
    const { error } = await supabase.from('friendships').insert({ requester_id: user.id, addressee_id: p.id })
    if (error && error.code !== '23505') { // 23505: gibt es schon
      setSent(s => { const n = new Set(s); n.delete(p.id); return n })
      showToast(t('Anfrage konnte nicht gesendet werden'), 'error')
      return
    }
    onAdded()
  }

  return (
    <>
      <Head emoji="🤝" title={t('Füge 3 Geschwister hinzu')} text={t('Freunde, Leute aus deiner Gemeinde oder wen du kennenlernen magst. Dann siehst du, wofür sie beten.')} />
      <div className="sg-count" aria-hidden="true">{[0, 1, 2].map(n => <i key={n} className={n < count ? 'on' : ''}>{n < count && <Check size={16} strokeWidth={3} />}</i>)}</div>
      <SearchField value={query} onChange={setQuery} placeholder={t('Name suchen…')} />
      <div style={{ marginTop: 12 }}>
        {rows === null && <Rows />}
        {rows?.length === 0 && <p className="eg-text" style={{ textAlign: 'center', padding: 24 }}>{t('Niemanden gefunden')}</p>}
        {rows?.map(p => (
          <div key={p.id} className="sg-row">
            <Avatar person={p} size={46} />
            <span style={{ flex: 1, minWidth: 0 }}>
              <span className="sg-name">{personName(p)}</span>
              <span className="sg-meta">{p.mutual_count ? (p.mutual_count === 1 ? t('1 gemeinsames Geschwister') : t('{n} gemeinsame Geschwister', { n: p.mutual_count })) : p.username ? `@${p.username}` : ''}</span>
            </span>
            <button type="button" className={`eg-btn press-scale ${sent.has(p.id) ? 'soft' : ''}`} disabled={sent.has(p.id)} onClick={() => add(p)}>
              {sent.has(p.id) ? <><Check size={16} /> {t('Angefragt')}</> : <><Plus size={16} /> {t('Hinzufügen')}</>}
            </button>
          </div>
        ))}
      </div>
    </>
  )
}

// ─── 2) Community ────────────────────────────────────────────
function Communities({ joined, onJoined }) {
  const { t } = useT()
  const { user } = useAuth()
  const { showToast } = useToast()
  const [query, setQuery] = useState('')
  const [rows, setRows] = useState(null)
  const [state, setState] = useState({}) // id → 'busy' | 'in' | 'asked'
  const [code, setCode] = useState(null)
  const q = query.trim()

  useEffect(() => {
    let off = false
    const id = setTimeout(async () => {
      const { data } = await supabase.rpc('get_discover_communities', { p_query: q || null })
      if (!off) setRows((Array.isArray(data) ? data : []).filter(c => !c.region_key).sort((a, b) => Number(b.member_count) - Number(a.member_count)).slice(0, 30))
    }, q ? 300 : 0)
    return () => { off = true; clearTimeout(id) }
  }, [q])

  async function join(c) {
    haptic('light')
    setState(s => ({ ...s, [c.id]: 'busy' }))
    const ask = c.join_mode === 'request'
    const { error } = ask
      ? await supabase.rpc('request_to_join_community', { p_community_id: c.id, p_message: null })
      : await supabase.from('community_members').insert({ community_id: c.id, user_id: user.id, role: 'member' })
    if (error && error.code !== '23505') {
      setState(s => ({ ...s, [c.id]: null }))
      showToast(t('Fehler beim Beitreten'), 'error')
      return
    }
    haptic('success')
    setState(s => ({ ...s, [c.id]: ask ? 'asked' : 'in' }))
    onJoined()
  }

  async function joinByCode() {
    if (!code?.trim()) return
    const { data, error } = await supabase.rpc('join_community_by_code', { p_code: code.trim() })
    if (error) { haptic('warning'); showToast(t('Kein gültiger Code'), 'error'); return }
    const c = typeof data === 'string' ? JSON.parse(data) : data
    haptic('success')
    showToast(c?.name ? t('Willkommen in {name}!', { name: c.name }) : t('Willkommen!'))
    setCode(null)
    onJoined()
  }

  return (
    <>
      <Head emoji="🏡" title={t('Finde deine Community')} text={t('Hier tauscht ihr euch aus, betet füreinander und trefft euch.')} />
      {joined && <p className="sg-ok"><Check size={17} strokeWidth={3} /> {t('Geschafft. Du kannst weitere wählen oder weitergehen.')}</p>}
      <SearchField value={query} onChange={setQuery} placeholder={t('Communities suchen…')} />
      {code === null
        ? <button type="button" className="me-link" style={{ padding: '10px 2px' }} onClick={() => setCode('')}><Hash size={15} /> {t('Ich habe einen Einladungscode')}</button>
        : (
          <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
            <input className="eg-input" value={code} autoFocus autoCapitalize="characters" autoComplete="off" onChange={e => setCode(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') joinByCode() }} placeholder={t('Code eingeben')} style={{ flex: 1, minWidth: 0, padding: '10px 14px', fontSize: 16 }} />
            <button type="button" className="eg-btn press-scale" disabled={!code.trim()} onClick={joinByCode}>{t('Beitreten')}</button>
          </div>
        )}
      <div style={{ marginTop: 8 }}>
        {rows === null && <Rows />}
        {rows?.length === 0 && <p className="eg-text" style={{ textAlign: 'center', padding: 24 }}>{t('Keine passenden Communities gefunden.')}</p>}
        {rows?.map(c => {
          const st = state[c.id]
          const n = Number(c.member_count) || 0
          return (
            <div key={c.id} className="sg-row">
              <span className="sg-cover" style={{ background: c.avatar_url ? `center/cover url("${c.avatar_url}")` : communityCover(c.id).gradient }}>{!c.avatar_url && getInitials(c.name)}</span>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span className="sg-name">{c.name}</span>
                <span className="sg-meta"><Users size={13} style={{ display: 'inline', verticalAlign: '-2px' }} /> {n === 1 ? t('1 Mitglied') : t('{n} Mitglieder', { n })}</span>
              </span>
              <button type="button" className={`eg-btn press-scale ${st ? 'soft' : ''}`} disabled={!!st} onClick={() => join(c)}>
                {st === 'busy' ? <Loader2 size={16} style={{ animation: 'spin 1s linear infinite' }} /> : st === 'in' ? <><Check size={16} /> {t('Dabei')}</> : st === 'asked' ? t('Angefragt') : c.join_mode === 'request' ? t('Anfragen') : t('Beitreten')}
              </button>
            </div>
          )
        })}
      </div>
    </>
  )
}

// ─── 3) Erstes Gebet ─────────────────────────────────────────
function FirstPrayer({ onDone }) {
  const { t } = useT()
  const { user } = useAuth()
  const { showToast } = useToast()
  const [list, setList] = useState(null)
  const [i, setI] = useState(0)
  const [busy, setBusy] = useState(false)
  const btn = useRef(null)

  useEffect(() => {
    supabase.from('personal_prayer_requests')
      .select('id, title, description, owner_id, profiles!owner_id(id, username, full_name, avatar_url)')
      .eq('visibility', 'public').eq('is_answered', false).neq('owner_id', user.id)
      .order('created_at', { ascending: false }).limit(8)
      .then(({ data }) => setList(Array.isArray(data) ? data : []))
  }, [user.id])

  const p = list?.[i % Math.max(1, list.length)]
  const card = p || { title: t('Für die Menschen, die dir am Herzen liegen'), description: t('Denk an eine Person, der es gerade nicht gut geht, und bring sie vor Gott.') }

  async function pray() {
    if (busy) return
    setBusy(true)
    const now = Date.now()
    const { error } = p
      ? await supabase.from('personal_prayer_logs').insert({ request_id: p.id, user_id: user.id })
      : await supabase.from('prayer_sessions').insert({ user_id: user.id, started_at: new Date(now - 60000).toISOString(), ended_at: new Date(now).toISOString(), prayers_count: 1, duration_seconds: 60 })
    if (error) { setBusy(false); showToast(t('Das hat nicht geklappt'), 'error'); return }
    haptic('medium')
    burst(btn.current, 'prayer')
    prayedNow()
    setTimeout(onDone, 1100)
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100%' }}>
      <Head emoji="🙏" title={t('Bete für ein Anliegen')} text={t('Nimm dir einen Moment. Ein paar Sätze reichen.')} />
      {list === null ? <Rows /> : (
        <div className="sg-prayer" key={p?.id || 'x'}>
          {p && (
            <span style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
              <Avatar person={p.profiles} size={38} />
              <span className="sg-name">{personName(p.profiles)}</span>
            </span>
          )}
          <p className="sg-prayer-title">{card.title}</p>
          {card.description && <p className="sg-prayer-text">{card.description}</p>}
        </div>
      )}
      <div style={{ marginTop: 'auto', paddingTop: 20 }}>
        <button ref={btn} type="button" className="eg-btn wide press-scale" disabled={busy || list === null} onClick={pray} style={{ opacity: 1 }}>{busy ? t('Amen') : t('Ich habe gebetet 🙏')}</button>
        {list?.length > 1 && <button type="button" className="eg-btn wide" style={{ background: 'none', color: 'var(--color-accent-dark)', marginTop: 4 }} disabled={busy} onClick={() => setI(n => n + 1)}>{t('Anderes Anliegen')}</button>}
      </div>
    </div>
  )
}

function Done() {
  const { t } = useT()
  const { current } = useStreak()
  useEffect(() => { haptic('success') }, [])
  return (
    <div style={{ flex: 1, minHeight: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center' }}>
      <span className="flame-pop"><StreakFlame size={150} /></span>
      <h1 style={{ margin: '22px 0 8px', fontSize: 30, fontWeight: 800, letterSpacing: '-.03em' }}>{current > 1 ? t('{n} Tage in Folge', { n: current }) : t('Tag 1 deiner Serie')}</h1>
      <p className="eg-text" style={{ maxWidth: 300, fontSize: 15.5 }}>{t('Bete morgen wieder und deine Flamme wächst. Du findest sie immer oben in der Leiste.')}</p>
      <Confetti show />
    </div>
  )
}
