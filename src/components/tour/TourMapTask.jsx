import { useEffect, useRef, useState } from 'react'
import { Check, Loader2, Lock, Plus, X } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../hooks/useAuth'
import { useToast } from '../../context/ToastContext'
import { readCache, writeCache } from '../../lib/swrCache'
import { haptic } from '../../lib/haptics'
import { useT } from '../../i18n'

const MAX = 6
const BLUES = ['#5AC8FA', '#F2A65A', '#7BC99A', '#B79CF2', '#F28FA8', '#E5C75B']
const initials = n => n.split(/\s+/).map(w => [...w][0]).join('').slice(0, 2).toUpperCase()
// Platz auf dem Bild in Prozent: gleichmäßig im Kreis um die Mitte, oben beginnend
const place = (i, n) => {
  const a = (i / Math.max(n, 3)) * 2 * Math.PI - Math.PI / 2
  return { x: 50 + 36 * Math.cos(a), y: 47 + 32 * Math.sin(a) }
}

// Mitmach-Schritt der Tour: Menschen eintragen (legt die erste eigene Oikos Map an, nur für
// einen selbst sichtbar) und auf Wunsch gleich ein Anliegen dazu. Gespeichert wird erst beim Tippen.
export default function TourMapTask({ onDone, onLater }) {
  const { t } = useT()
  const { user } = useAuth()
  const { showToast } = useToast()
  const [own, setOwn] = useState(null) // schon vorhandene eigene Map
  const [names, setNames] = useState([])
  const [draft, setDraft] = useState('')
  const [saved, setSaved] = useState(null) // { mapId, people }
  const [who, setWho] = useState(0)
  const [wish, setWish] = useState('')
  const [busy, setBusy] = useState(false)
  const created = useRef(null) // nach einem Fehler keine zweite Map anlegen
  const me = (user?.user_metadata?.full_name || '').trim().split(/\s+/)[0] || t('Du')

  useEffect(() => {
    supabase.from('oikos_maps').select('*').eq('user_id', user.id).order('created_at')
      .then(({ data }) => setOwn(data?.find(m => m.kind !== 'siblings') || null))
  }, [user.id])

  function add() {
    const n = draft.trim()
    if (!n || names.length >= MAX) return names
    haptic('light')
    const next = [...names, n]
    setNames(next)
    setDraft('')
    return next
  }

  async function save() {
    const list = add()
    if (!list.length || busy) return
    setBusy(true)
    try {
      let map = own || created.current
      if (!map) {
        const { data, error } = await supabase.from('oikos_maps').insert({ user_id: user.id, name: t('Meine Oikos Map'), visibility: 'private' }).select().single()
        if (error) throw error
        map = created.current = data
        const cached = readCache(user.id, 'oikosMaps')
        if (cached) writeCache(user.id, 'oikosMaps', [...cached, map]) // sonst öffnet /map/:id erst die alte Karte
      }
      const { data, error } = await supabase.from('oikos_people').insert(list.map(name => ({ map_id: map.id, user_id: user.id, name, impact_stage: 1 }))).select('id, name')
      if (error) throw error
      haptic('success')
      setSaved({ mapId: map.id, people: data })
    } catch {
      showToast(t('Speichern fehlgeschlagen'), 'error')
    }
    setBusy(false)
  }

  async function pray() {
    if (!wish.trim() || busy) return
    setBusy(true)
    const { error } = await supabase.from('prayer_requests').insert({ person_id: saved.people[who].id, owner_id: user.id, title: wish.trim(), description: null, is_public: false })
    setBusy(false)
    if (error) { showToast(t('Speichern fehlgeschlagen'), 'error'); return }
    haptic('success')
    onDone(saved.mapId, true)
  }

  if (saved?.people?.length) {
    const name = saved.people[who].name
    const ideas = [t('Dass {name} Jesus kennenlernt', { name }), t('Gesundheit'), t('Frieden und Trost'), t('Kraft für den Alltag'), t('Ein gutes Gespräch')]
    return (
      <>
        <div className="tour-full-in tour-top hide-scrollbar" key="pray">
          <h1 id="tour-title">{t('Wofür betest du für {name}?', { name })}</h1>
          <p>{t('Ein erstes Anliegen genügt. Nur du kannst es sehen.')}</p>
          {saved.people.length > 1 && (
            <div className="tm-chips">
              {saved.people.map((p, n) => <button key={p.id} type="button" aria-pressed={n === who} onClick={() => { setWho(n); setWish('') }}>{p.name}</button>)}
            </div>
          )}
          <div className="tm-ideas">
            {ideas.map(x => <button key={x} type="button" aria-pressed={wish === x} onClick={() => { haptic('light'); setWish(x) }}>{x}{wish === x && <Check size={17} strokeWidth={3} />}</button>)}
          </div>
          <input className="eg-input tm-input" value={ideas.includes(wish) ? '' : wish} maxLength={120} onChange={e => setWish(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') pray() }} aria-label={t('Eigenes Anliegen')} placeholder={t('Oder schreibe selbst etwas')} enterKeyHint="done" />
        </div>
        <div className="tour-full-foot">
          <button type="button" className="eg-btn wide press-scale" disabled={!wish.trim() || busy} onClick={pray}>{busy ? <Loader2 size={19} className="animate-spin" /> : t('Anliegen speichern')}</button>
          <button type="button" className="tour-skip" onClick={() => onDone(saved.mapId, false)}>{t('Ohne Anliegen weiter')}</button>
        </div>
      </>
    )
  }

  const full = names.length >= MAX
  const spots = names.length ? names : [null, null, null]
  return (
    <>
      <div className="tour-full-in tour-top hide-scrollbar" key="people">
        <h1 id="tour-title">{own ? t('Wen möchtest du eintragen?') : t('Lege jetzt deine Oikos Map an')}</h1>
        <p>{t('Wer fällt dir ein? Jemand aus der Familie, von der Arbeit oder aus der Nachbarschaft.')}</p>
        <div className="tm-add">
          <input className="eg-input tm-input" value={draft} maxLength={40} disabled={full} onChange={e => setDraft(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') add() }} aria-label={t('Vorname')} placeholder={full ? t('Weitere kannst du später eintragen') : t('Vorname')} autoComplete="off" autoCapitalize="words" enterKeyHint="done" />
          <button type="button" className="eg-btn press-scale" disabled={!draft.trim() || full} onClick={add} aria-label={t('Hinzufügen')}><Plus size={21} /></button>
        </div>
        <div className="tm-map">
          <svg aria-hidden="true">{spots.map((n, i) => { const p = place(i, spots.length); return <line key={i} x1="50%" y1="47%" x2={`${p.x}%`} y2={`${p.y}%`} className={n ? '' : 'ghost'} /> })}</svg>
          <span className="tm-me">{me}</span>
          {spots.map((n, i) => {
            const p = place(i, spots.length)
            const at = { left: `${p.x}%`, top: `${p.y}%` }
            return n
              ? (
                <button key={i} type="button" className="tm-person" style={at} onClick={() => setNames(l => l.filter((_, k) => k !== i))} aria-label={t('{name} entfernen', { name: n })}>
                  <i style={{ background: BLUES[i] }}>{initials(n)}<span><X size={11} strokeWidth={3.2} /></span></i><b>{n}</b>
                </button>
              )
              : <span key={i} className="tm-person ghost" style={at}><i><Plus size={18} /></i></span>
          })}
        </div>
        {!own && <p className="tm-lock"><Lock size={14} /> {t('Nur du siehst diese Map.')}</p>}
      </div>
      <div className="tour-full-foot">
        <button type="button" className="eg-btn wide press-scale" disabled={(!names.length && !draft.trim()) || busy} onClick={save}>{busy ? <Loader2 size={19} className="animate-spin" /> : own ? t('Eintragen') : t('Map anlegen')}</button>
        <button type="button" className="tour-skip" onClick={onLater}>{t('Später')}</button>
      </div>
    </>
  )
}
