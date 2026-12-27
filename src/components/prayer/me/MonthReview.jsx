import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Palette, Share2, X } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import BodyPortal from '../../common/BodyPortal'
import ShareSheet from '../../common/ShareSheet'
import Avatar, { firstName, personName } from '../../common/Avatar'
import Confetti from '../../ui/Confetti'
import { supabase } from '../../../lib/supabase'
import { readCache, writeCache } from '../../../lib/swrCache'
import { useAuth } from '../../../hooks/useAuth'
import { useToast } from '../../../context/ToastContext'
import { SCENES, paintScene, toBlob } from '../../../lib/verseCard'
import { REVIEW_SCENES, drawReviewCard, monthName } from '../../../lib/reviewCard'
import { heatLevel, monthCells, toDate, toDay, userTimeZone } from '../../../lib/prayerDays'
import { haptic } from '../../../lib/haptics'
import { getLocale, useT } from '../../../i18n'
import { minutesLabel } from './MonthCard'
import './review.css'

const SECONDS = { answered: 7.5, people: 6.5 }
const still = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
const sceneOf = id => SCENES.find(s => s.id === id) || SCENES[0]

// Gemalte Hintergründe in halber Auflösung, einmal pro Sitzung
const painted = new Map()
const paint = id => {
  if (!painted.has(id)) painted.set(id, paintScene(document.createElement('canvas'), sceneOf(id), 540, 960).catch(() => { painted.delete(id); return null }))
  return painted.get(id)
}
function Backdrop({ id }) {
  const ref = useRef(null)
  useEffect(() => {
    let off = false
    paint(id).then(src => {
      const el = ref.current
      if (off || !el || !src) return
      el.width = src.width; el.height = src.height
      el.getContext('2d').drawImage(src, 0, 0)
      el.classList.add('in')
    })
    return () => { off = true }
  }, [id])
  return <canvas ref={ref} className="mr-bg" aria-hidden="true" />
}

function Count({ to }) {
  const [n, setN] = useState(still ? to : 0)
  useEffect(() => {
    if (still) return undefined
    let raf; const t0 = performance.now() + 250; const ms = Math.min(1500, 500 + to * 14)
    const f = now => { const p = Math.max(0, Math.min(1, (now - t0) / ms)); setN(Math.round(to * (1 - (1 - p) ** 3))); if (p < 1) raf = requestAnimationFrame(f) }
    raf = requestAnimationFrame(f)
    return () => cancelAnimationFrame(raf)
  }, [to])
  return n.toLocaleString(getLocale())
}

const Big = ({ n, children }) => <><p className="mr-num"><Count to={n} /></p><p className="mr-unit">{children}</p></>

function Slide({ id, r, me, name, now }) {
  const { t } = useT()
  const month = monthName(r.month)
  if (id === 'intro') {
    return (
      <>
        <p className="mr-kicker">{now ? t('Zwischenstand') : t('Monatsrückblick')}</p>
        <h2 className="mr-title">{name ? `${name}, ` : ''}{now ? t('das ist dein {month} im Gebet', { month }) : t('das war dein {month} im Gebet', { month })}</h2>
        <p className="mr-text">{r.prayers ? t('Lass uns kurz zurückschauen.') : t('In diesem Monat ist noch kein Gebet dabei. Ein kurzes Gebet genügt für den Anfang.')}</p>
      </>
    )
  }
  if (id === 'prayers') {
    const cells = monthCells({ month: r.month.slice(0, 7), today: `${r.month.slice(0, 7)}-31`, days: r.daily })
    return (
      <>
        <Big n={r.prayers}>{r.prayers === 1 ? t('Gebet') : t('Gebete')}</Big>
        <div className="mr-cal" aria-hidden="true">{cells.map((c, i) => <i key={c.key} className={c.empty ? 'x' : `d${heatLevel(c.prayers)}`} style={{ animationDelay: `${0.3 + i * 0.035}s` }} />)}</div>
        <p className="mr-text">{r.days === 1 ? t('an einem Tag') : t('an {n} von {m} Tagen', { n: r.days, m: r.days_in_month })}</p>
        <div className="mr-chips">
          {r.longest > 1 && <span>🔥 {t('{n} Tage am Stück', { n: r.longest })}</span>}
          {r.seconds >= 300 && <span>⏱️ {minutesLabel(r.seconds)}</span>}
          {r.live_amens > 0 && <span>🌍 {t('{n}× Amen im Live-Gebet', { n: r.live_amens })}</span>}
          {r.chain_days > 0 && <span>🔗 {r.chain_days === 1 ? t('1 Tag in einer Gebetskette') : t('{n} Tage in Gebetsketten', { n: r.chain_days })}</span>}
        </div>
      </>
    )
  }
  if (id === 'people') {
    const top = r.people.top || []; const first = top[0]
    return (
      <>
        <p className="mr-kicker">{t('Du hast gebetet für')}</p>
        <Big n={r.people.count}>{r.people.count === 1 ? t('Mensch') : t('Menschen')}</Big>
        <div className="mr-podium">
          {[top[1], top[0], top[2]].map((p, i) => p && (
            <div key={i} className={i === 1 ? 'one' : ''} style={{ animationDelay: `${0.5 + i * 0.12}s` }}>
              <Avatar person={{ full_name: p.name, avatar_url: p.avatar_url }} size={i === 1 ? 92 : 66} border="3px solid rgba(255,255,255,.9)" />
              <b>{firstName({ full_name: p.name })}</b><span>{p.times}×</span>
            </div>
          ))}
        </div>
        {first && <p className="mr-text">{t('Am häufigsten hast du an {name} gedacht.', { name: first.name })}</p>}
      </>
    )
  }
  if (id === 'forme') {
    const n = r.prayed_for_me.people_count
    return (
      <>
        <div className="mr-orbit" aria-hidden="true">
          <Avatar person={me} size={96} border="3px solid #fff" />
          {Array.from({ length: Math.min(n, 12) }, (_, i) => <i key={i} style={{ '--a': `${(360 / Math.min(n, 12)) * i}deg`, animationDelay: `${0.3 + i * 0.1}s` }} />)}
        </div>
        <Big n={r.prayed_for_me.count}>{r.prayed_for_me.count === 1 ? t('Gebet für dich') : t('Gebete für dich')}</Big>
        <p className="mr-text">{n === 1 ? t('Jemand hat dich vor Gott gebracht. Du warst nicht allein.') : t('{n} Geschwister haben dich vor Gott gebracht. Du warst nicht allein.', { n })}</p>
      </>
    )
  }
  if (id === 'answered') {
    return (
      <>
        <p className="mr-kicker">{t('Gott hat gehört')}</p>
        <Big n={r.answered.count}>{r.answered.count === 1 ? t('Erhörung') : t('Erhörungen')}</Big>
        <ul className="mr-list">
          {r.answered.items.slice(0, 3).map((a, i) => <li key={i} style={{ animationDelay: `${0.6 + i * 0.25}s` }}><span aria-hidden="true">✨</span><span>{a.person_name ? `${a.person_name}: ${a.title}` : a.title}</span></li>)}
        </ul>
        <p className="mr-text">{t('Danke, Jesus!')}</p>
      </>
    )
  }
  if (id === 'siblings') {
    const people = r.new_siblings.people || []
    return (
      <>
        <div className="mr-faces">{people.map((p, i) => <span key={p.id} style={{ animationDelay: `${0.25 + i * 0.12}s` }}><Avatar person={p} size={i === 0 ? 88 : 68} border="3px solid rgba(255,255,255,.9)" /></span>)}</div>
        <Big n={r.new_siblings.count}>{r.new_siblings.count === 1 ? t('neue Verbindung') : t('neue Geschwister')}</Big>
        <p className="mr-text">{people.length === 1 ? t('Schön, dass ihr verbunden seid: {name}.', { name: personName(people[0]) }) : t('Die Familie wächst.')}</p>
      </>
    )
  }
  return null
}

// Letzte Seite: das Bild zum Teilen
function CardSlide({ r, onShare }) {
  const { t } = useT()
  const { showToast } = useToast()
  const [bg, setBg] = useState(0)
  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState(false)
  const ref = useRef(null)
  useEffect(() => {
    let off = false
    const next = document.createElement('canvas')
    drawReviewCard(next, { scene: sceneOf(REVIEW_SCENES[bg]), review: r }).then(() => {
      const el = ref.current
      if (off || !el) return
      el.width = next.width; el.height = next.height
      el.getContext('2d').drawImage(next, 0, 0)
      setReady(true)
    }).catch(() => { if (!off) showToast(t('Bild konnte nicht erstellt werden'), 'error') })
    return () => { off = true }
  }, [bg, r]) // eslint-disable-line react-hooks/exhaustive-deps

  async function share() {
    if (busy || !ready) return
    setBusy(true); haptic('light')
    try { onShare(await toBlob(ref.current)) } catch { showToast(t('Bild konnte nicht erstellt werden'), 'error') }
    setBusy(false)
  }
  return (
    <div className="mr-final">
      <canvas ref={ref} width={1080} height={1920} className={`mr-card${ready ? ' in' : ''}`} role="img" aria-label={t('Dein {month} in Zahlen: {n} Gebete', { month: monthName(r.month), n: r.prayers })} />
      <div className="mr-actions">
        <button type="button" className="mr-round" onClick={() => { haptic('light'); setBg(v => (v + 1) % REVIEW_SCENES.length) }} aria-label={t('Anderer Hintergrund')}><Palette size={21} /></button>
        <button type="button" className="mr-share" onClick={share} disabled={!ready || busy}><Share2 size={18} /> {t('Teilen')}</button>
      </div>
      <p className="mr-note">{t('Im Bild stehen nur Zahlen, keine Namen und keine Anliegen.')}</p>
    </div>
  )
}

function Story({ r, me, onClose, shared, onShare }) {
  const { t } = useT()
  const navigate = useNavigate()
  const now = r.month.slice(0, 7) === toDay(new Date()).slice(0, 7)
  const slides = useMemo(() => [
    ['intro', 'dawn'], r.prayers > 0 && ['prayers', 'night'], r.people?.count > 0 && ['people', 'dunes'], r.prayed_for_me?.count > 0 && ['forme', 'aurora'],
    r.answered?.count > 0 && ['answered', 'cross'], r.new_siblings?.count > 0 && ['siblings', 'final'], r.prayers > 0 && ['card', 'ink'],
  ].filter(Boolean), [r])
  const [i, setI] = useState(0)
  const [prev, setPrev] = useState(null)
  const bar = useRef(null)
  const hold = useRef(false)
  const start = useRef(null)
  const last = i === slides.length - 1
  const [id, scene] = slides[i]

  const go = useCallback(d => {
    const next = i + d
    if (next < 0 || next >= slides.length) return
    setPrev(slides[i][1]); setI(next)
  }, [i, slides])

  // Fortschritt der laufenden Seite; Halten, Teilen und ein verdeckter Tab halten an
  useEffect(() => {
    if (slides[i + 1]) paint(slides[i + 1][1])
    if (last || still) { bar.current.style.transform = 'scaleX(1)'; return undefined }
    const ms = (SECONDS[id] || 5.5) * 1000
    let raf; let before; let time = 0
    const tick = at => {
      if (before && !hold.current && !document.hidden) time += Math.min(100, at - before)
      before = at
      if (bar.current) bar.current.style.transform = `scaleX(${Math.min(1, time / ms)})`
      if (time >= ms) go(1); else raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [i, id, last, slides, go])

  useEffect(() => {
    if (shared) return undefined
    const onKey = e => { if (e.key === 'ArrowRight' || e.key === ' ') go(1); else if (e.key === 'ArrowLeft') go(-1); else if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [go, onClose, shared])
  useEffect(() => { if (id === 'answered') haptic('success') }, [id])

  const down = e => { if (e.target.closest('button')) return; hold.current = true; start.current = { x: e.clientX, y: e.clientY, at: Date.now() } }
  const up = e => {
    hold.current = false
    const s = start.current; start.current = null
    if (!s) return
    const dx = e.clientX - s.x; const dy = e.clientY - s.y
    if (dy > 90 && dy > Math.abs(dx) * 1.4) { onClose(); return }
    if (Math.abs(dx) > 45) { go(dx < 0 ? 1 : -1); return }
    if (Date.now() - s.at > 350 || Math.abs(dy) > 20) return
    const box = e.currentTarget.getBoundingClientRect()
    haptic('light'); go(e.clientX - box.left < box.width * 0.32 ? -1 : 1)
  }

  return (
    <>
      {i > 0 && <button type="button" className="mr-side left" onClick={() => go(-1)} aria-label={t('Zurück')}><ChevronLeft size={26} /></button>}
      <div className="mr-stage" onPointerDown={down} onPointerUp={up} onPointerCancel={() => { hold.current = false; start.current = null }}>
        {prev && prev !== scene && <Backdrop key={`p-${prev}`} id={prev} />}
        <Backdrop key={`c-${scene}`} id={scene} />
        <div className="mr-veil" />
        <div className="mr-bars" aria-hidden="true">{slides.map(([s], k) => <span key={s}><i ref={k === i ? bar : null} key={k === i ? 'on' : 'off'} style={{ transform: `scaleX(${k < i ? 1 : 0})` }} /></span>)}</div>
        <button type="button" className="mr-close" onClick={onClose} aria-label={t('Schließen')}><X size={22} /></button>
        <div key={id} className={`mr-slide ${id}`} aria-live="polite">
          {id === 'card' ? <CardSlide r={r} onShare={onShare} /> : <Slide id={id} r={r} me={me} now={now} name={me ? firstName(me) : ''} />}
          {!r.prayers && <button type="button" className="mr-share" style={{ marginTop: 26 }} onClick={() => { onClose(); navigate('/prayers?open=mode') }}>{t('Jetzt beten')}</button>}
        </div>
        {i === 0 && !last && <p className="mr-hint">{t('Tippe, um weiterzugehen')}</p>}
        <Confetti show={id === 'answered' && !still} />
      </div>
      {!last && <button type="button" className="mr-side right" onClick={() => go(1)} aria-label={t('Weiter')}><ChevronRight size={26} /></button>}
    </>
  )
}

// Monatsrückblick als Story (month = 'YYYY-MM-01'), letzte Seite als Bild teilbar
export default function MonthReview({ month, onClose }) {
  const { t } = useT()
  const { user } = useAuth()
  const [data, setData] = useState(() => readCache(user?.id, `review:${month}`) || null)
  const [failed, setFailed] = useState(false)
  const [share, setShare] = useState(null)
  const [me, setMe] = useState(() => readCache(user?.id, 'profile')?.profile || null)

  const load = useCallback(async () => {
    setFailed(false)
    const [{ data: next, error }, { data: profile }] = await Promise.all([
      supabase.rpc('get_prayer_month_review', { p_month: month, p_tz: userTimeZone() }),
      supabase.from('profiles').select('id, username, full_name, avatar_url').eq('id', user?.id).maybeSingle(),
    ])
    if (profile) setMe(profile)
    if (error || !next) { setFailed(true); return }
    setData(prev => prev || next) // läuft die Story schon aus dem Speicher, nicht mittendrin tauschen
    writeCache(user?.id, `review:${month}`, next)
  }, [month, user?.id])
  useEffect(() => { load() }, [load])
  useEffect(() => () => { if (share) URL.revokeObjectURL(share.url) }, [share])

  return (
    <BodyPortal>
      <div className="mr" role="dialog" aria-modal="true" aria-label={t('Monatsrückblick')} data-no-swipe-back data-no-pager-swipe onClick={e => e.stopPropagation()}>
        {data ? <Story r={data} me={me} onClose={onClose} shared={!!share} onShare={blob => setShare({ blob, url: URL.createObjectURL(blob) })} /> : (
          <div className="mr-stage wait">
            <button type="button" className="mr-close" onClick={onClose} aria-label={t('Schließen')}><X size={22} /></button>
            {failed ? <><p className="mr-text">{t('Der Rückblick konnte nicht geladen werden.')}</p><button type="button" className="mr-share" style={{ marginTop: 18 }} onClick={load}>{t('Erneut versuchen')}</button></> : <span className="mr-load" />}
          </div>
        )}
      </div>
      {share && (
        <ShareSheet
          heading={t('Rückblick teilen')} layer={10200} image={{ blob: share.blob, name: `oikos-rueckblick-${month.slice(0, 7)}.jpg` }}
          preview={{ title: t('Mein {month} im Gebet', { month: toDate(month).toLocaleDateString(getLocale(), { month: 'long' }) }), subtitle: 'Oikos Connect', image: share.url }}
          text={t('Mein {month} im Gebet 🙏', { month: monthName(month) })}
          feed={{ category: 'zeugnis', body: t('Mein {month} im Gebet 🙏', { month: monthName(month) }), photo: share.blob }}
          onClose={() => setShare(null)}
        />
      )}
    </BodyPortal>
  )
}
