import { useState, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { Plus, X, MapPin, HandHeart, Megaphone, FileText, BookOpen } from 'lucide-react'
import { nextStudyDate } from '../../lib/studySchedule'
import { supabase } from '../../lib/supabase'
import { useToast } from '../../context/ToastContext'
import { useIsAppAdmin } from '../../hooks/useIsAppAdmin'
import { useHomeHighlights } from '../../hooks/useHomeHighlights'
import { useT, getLang, getLocale } from '../../i18n'
import { isRecurring, nextOccurrence } from '../../lib/recurrence'
import HighlightComposerSheet from './HighlightComposerSheet'
import ZoomImage from '../common/ZoomImage'

function fmtDate(iso) {
  if (!iso) return ''
  return new Date(iso).toLocaleString(getLocale(), {
    weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
  })
}

const kindLabel = { fontFamily: 'var(--font-ui)', fontSize: 11, fontWeight: 700, letterSpacing: '0.4px', textTransform: 'uppercase' }
const titleStyle = { fontFamily: 'var(--font-ui)', fontSize: 16, fontWeight: 700, color: 'var(--color-text)', margin: '0 24px 4px 0', lineHeight: 1.35 }
const textStyle = { fontFamily: 'var(--font-ui)', fontSize: 14, color: 'var(--color-text-secondary)', lineHeight: 1.55, whiteSpace: 'pre-wrap' }
const ctaStyle = { marginTop: 14, width: '100%', padding: '11px 0', border: 'none', borderRadius: 999, cursor: 'pointer', backgroundColor: 'var(--color-accent)', color: 'var(--color-on-accent)', fontFamily: 'var(--font-ui)', fontSize: 14, fontWeight: 700 }

const tileStyle = { width: 52, height: 52, borderRadius: 15, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }

// Kalenderblatt: Monat oben, Tag groß darunter
function DateTile({ iso }) {
  const d = new Date(iso)
  return (
    <div aria-hidden style={{ ...tileStyle, flexDirection: 'column', alignItems: 'stretch', justifyContent: 'flex-start', backgroundColor: 'var(--color-bg-secondary)', border: '1px solid var(--color-border)', boxSizing: 'border-box', textAlign: 'center', fontFamily: 'var(--font-ui)' }}>
      <span style={{ backgroundColor: 'var(--color-accent)', color: 'var(--color-on-accent)', fontSize: 10, fontWeight: 800, lineHeight: '17px', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
        {d.toLocaleDateString(getLocale(), { month: 'short' }).replace('.', '')}
      </span>
      <span style={{ color: 'var(--color-text)', fontSize: 21, fontWeight: 800, lineHeight: '32px', letterSpacing: '-0.5px' }}>{d.getDate()}</span>
    </div>
  )
}

// „Aktuelles aus OIKOS“: Updates/Infos, hervorgehobene Events und Gebete –
// gesetzt von Moderatoren. Moderatoren sehen zusätzlich „+ Hinzufügen“.
export default function HomeHighlights() {
  const { t } = useT()
  const navigate = useNavigate()
  const { showToast } = useToast()
  const { isAppAdmin } = useIsAppAdmin()
  const { items, reload } = useHomeHighlights()
  const [showComposer, setShowComposer] = useState(false)

  if (!isAppAdmin && items.length === 0) return null

  async function remove(item) {
    if (!window.confirm(t('Diesen Eintrag aus „Aktuelles“ entfernen?'))) return
    const { error } = await supabase.from('home_highlights').delete().eq('id', item.id)
    if (error) { showToast(t('Fehler beim Entfernen'), 'error'); return }
    showToast(t('Eintrag entfernt'))
    reload()
  }

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
        <p style={{ fontFamily: 'var(--font-ui)', fontSize: 11, fontWeight: 600, color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px', margin: 0 }}>
          {t('Aktuelles aus OIKOS')}
        </p>
        {isAppAdmin && (
          <button
            onClick={() => setShowComposer(true)}
            style={{ display: 'flex', alignItems: 'center', gap: 4, border: 'none', cursor: 'pointer', padding: '5px 12px', borderRadius: 20, backgroundColor: 'var(--color-accent-light)', color: 'var(--color-text)', fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: 600 }}
          >
            <Plus size={13} /> {t('Hinzufügen')}
          </button>
        )}
      </div>

      {items.length === 0 && isAppAdmin && (
        <p style={{ fontFamily: 'var(--font-ui)', fontSize: 13, color: 'var(--color-text-muted)', fontStyle: 'italic', margin: 0 }}>
          {t('Noch nichts hervorgehoben. Tippe auf „Hinzufügen“, um ein Update, ein Event oder ein Gebet anzuzeigen.')}
        </p>
      )}

      <HighlightCarousel
        items={items.filter(item => !(item.kind === 'event' && isRecurring(item) && !nextOccurrence(item)))}
        renderItem={item => <HighlightCard item={item} isAdmin={isAppAdmin} onRemove={() => remove(item)} navigate={navigate} />}
      />

      {showComposer && (
        <HighlightComposerSheet onClose={() => setShowComposer(false)} onCreated={() => { setShowComposer(false); reload() }} />
      )}
    </div>
  )
}

const AUTO_MS = 3000

// Mehrere Einträge: automatisch von rechts nach links weiterschieben, per Wischen/Punkte steuerbar.
function HighlightCarousel({ items, renderItem }) {
  const [idx, setIdx] = useState(0)
  const [drag, setDrag] = useState(0)
  const [paused, setPaused] = useState(false)
  const touch = useRef(null)
  const boxRef = useRef(null)
  const n = items.length
  const reduce = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  const cur = Math.min(idx, Math.max(n - 1, 0))

  useEffect(() => {
    if (n < 2 || paused) return
    const id = setTimeout(() => setIdx(i => (Math.min(i, n - 1) + 1) % n), AUTO_MS)
    return () => clearTimeout(id)
  }, [n, paused, cur])

  if (n === 0) return null
  if (n === 1) return renderItem(items[0])

  function onStart(e) {
    const t = e.touches[0]
    touch.current = { x: t.clientX, y: t.clientY, lock: null }
    setPaused(true)
  }
  function onMove(e) {
    const s = touch.current; if (!s) return
    const t = e.touches[0]
    const dx = t.clientX - s.x, dy = t.clientY - s.y
    if (!s.lock) { if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return; s.lock = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y' }
    if (s.lock === 'x') setDrag(dx)
  }
  function onEnd() {
    const s = touch.current; touch.current = null
    const w = boxRef.current?.offsetWidth || 300
    if (s?.lock === 'x' && Math.abs(drag) > w * 0.2) setIdx(i => (Math.min(i, n - 1) + (drag < 0 ? 1 : n - 1)) % n)
    setDrag(0)
    setPaused(false)
  }

  return (
    // Nur die Maus pausiert beim Darüberfahren: Touch löst sonst ein „Hover“ aus, das nie endet.
    <div
      onPointerEnter={e => { if (e.pointerType === 'mouse') setPaused(true) }}
      onPointerLeave={e => { if (e.pointerType === 'mouse') setPaused(false) }}
    >
      <div ref={boxRef} data-no-pager-swipe style={{ overflow: 'hidden', borderRadius: 16 }} onTouchStart={onStart} onTouchMove={onMove} onTouchEnd={onEnd} onTouchCancel={onEnd}>
        <div style={{
          display: 'flex', alignItems: 'stretch', touchAction: 'pan-y',
          transform: `translateX(calc(${-cur * 100}% + ${drag}px))`,
          transition: drag || reduce ? 'none' : 'transform 0.7s cubic-bezier(0.22, 1, 0.36, 1)',
        }}>
          {items.map((item, i) => (
            <div key={item.id} aria-hidden={i !== cur} style={{ flex: '0 0 100%', minWidth: 0, display: 'flex', flexDirection: 'column', boxSizing: 'border-box' }}>
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>{renderItem(item)}</div>
            </div>
          ))}
        </div>
      </div>
      <div style={{ display: 'flex', justifyContent: 'center', gap: 6, marginTop: 10 }}>
        {items.map((item, i) => (
          <button key={item.id} onClick={() => { setIdx(i); setPaused(false) }} aria-label={`${i + 1} / ${n}`}
            style={{ width: i === cur ? 18 : 6, height: 6, borderRadius: 3, border: 'none', padding: 0, cursor: 'pointer', backgroundColor: i === cur ? 'var(--color-accent)' : 'var(--color-border)', transition: 'width 0.3s, background-color 0.3s' }} />
        ))}
      </div>
    </div>
  )
}

function HighlightCard({ item, isAdmin, onRemove, navigate }) {
  const { t } = useT()
  const important = item.is_important
  const base = {
    position: 'relative',
    flex: 1,
    display: 'flex',
    flexDirection: 'column',
    borderRadius: 20,
    boxSizing: 'border-box',
    padding: 18,
    border: '1px solid var(--color-border)',
    background: important ? 'linear-gradient(140deg, var(--color-accent-light) 0%, var(--color-surface) 82%)' : 'var(--color-surface)',
  }

  const removeBtn = isAdmin && (
    <button onClick={onRemove} aria-label={t('Entfernen')} style={{ position: 'absolute', top: 8, right: 8, border: 'none', background: 'none', cursor: 'pointer', color: 'var(--color-text-tertiary)', padding: 4, display: 'flex' }}>
      <X size={15} />
    </button>
  )

  if (item.kind === 'update') {
    return (
      <div style={base}>
        {removeBtn}
        <div style={{ display: 'flex', gap: 14, alignItems: 'flex-start', margin: 'auto 0' }}>
          <div style={{ ...tileStyle, backgroundColor: 'var(--color-accent)', color: 'var(--color-on-accent)' }}><Megaphone size={22} /></div>
          <div style={{ minWidth: 0, flex: 1 }}>
            <span style={{ ...kindLabel, display: 'block', color: 'var(--color-accent-dark)', marginBottom: 3 }}>{important ? t('Wichtig') : t('Update')}</span>
            <p style={titleStyle}>{item.title}</p>
            {item.body && <p style={{ ...textStyle, margin: 0 }}>{item.body}</p>}
          </div>
        </div>
      </div>
    )
  }

  if (item.kind === 'event') {
    // Wiederkehrende Events: nächster Termin statt des Anker-Starttermins
    const next = isRecurring(item) ? nextOccurrence(item) : null
    const dateIso = isRecurring(item) ? (next ? next.toISOString() : null) : item.starts_at
    return (
      <div style={base}>
        {removeBtn}
        <div style={{ display: 'flex', gap: 14, alignItems: 'flex-start' }}>
          {item.avatar_url
            ? <img src={item.avatar_url} alt="" style={{ ...tileStyle, objectFit: 'cover' }} />
            : dateIso
              ? <DateTile iso={dateIso} />
              : <div style={{ ...tileStyle, backgroundColor: 'var(--color-accent-light)', fontSize: 24 }}>{item.emoji || '📅'}</div>}
          <div style={{ minWidth: 0, flex: 1 }}>
            <span style={{ ...kindLabel, display: 'block', color: 'var(--color-accent-dark)', marginBottom: 3 }}>{t('Event')}</span>
            <p style={{ ...titleStyle, marginBottom: 2 }}>{item.title}</p>
            {dateIso && <p style={{ fontFamily: 'var(--font-ui)', fontSize: 12.5, color: 'var(--color-text-secondary)', margin: 0 }}>{fmtDate(dateIso)}{isRecurring(item) ? ` · ${t('wiederkehrend')}` : ''}</p>}
            {item.location_name && (
              <p style={{ fontFamily: 'var(--font-ui)', fontSize: 12.5, color: 'var(--color-text-muted)', margin: '2px 0 0', display: 'flex', alignItems: 'center', gap: 4 }}>
                <MapPin size={11} /> {item.location_name}
              </p>
            )}
          </div>
        </div>
        {item.note && <p style={{ ...textStyle, margin: '10px 0 0' }}>{item.note}</p>}
        <button onClick={() => navigate(`/worldmap?activity=${item.activity_id}`)} style={ctaStyle}>
          {t('Auf der Weltkarte ansehen')}
        </button>
      </div>
    )
  }

  if (item.kind === 'study') {
    const next = nextStudyDate(item)
    return (
      <div style={base}>
        {removeBtn}
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6, color: 'var(--color-accent-dark)' }}>
          <BookOpen size={13} />
          <span style={kindLabel}>{t('Bibelstudium')}</span>
        </div>
        <p style={titleStyle}>{item.title}</p>
        {next && <p style={{ fontFamily: 'var(--font-ui)', fontSize: 12.5, color: 'var(--color-text-secondary)', margin: 0 }}>{fmtDate(next.toISOString())}</p>}
        {item.description && <p style={{ ...textStyle, margin: '4px 0 0', display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{item.description}</p>}
        {item.note && <p style={{ ...textStyle, margin: '8px 0 0' }}>{item.note}</p>}
        <button onClick={() => navigate(`/study/${item.room_id}`)} style={ctaStyle}>{t('Ansehen & zusagen')}</button>
      </div>
    )
  }

  if (item.kind === 'post' || item.kind === 'community_post') {
    const isCommunity = item.kind === 'community_post'
    return (
      <div style={base}>
        {removeBtn}
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6, color: 'var(--color-accent-dark)' }}>
          <FileText size={13} />
          <span style={kindLabel}>{isCommunity ? item.community_name : t('Beitrag')}</span>
        </div>
        {item.title && <p style={titleStyle}>{item.title}</p>}
        {item.description && (
          <p style={{ ...textStyle, margin: item.title ? 0 : '0 24px 0 0', display: '-webkit-box', WebkitLineClamp: 6, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{item.description}</p>
        )}
        {item.photo_url && (
          <ZoomImage src={item.photo_url} loading="lazy" style={{ width: '100%', maxHeight: 320, objectFit: 'contain', backgroundColor: 'var(--color-bg-secondary)', borderRadius: 12, marginTop: 10 }} />
        )}
        {item.author_name && <p style={{ fontFamily: 'var(--font-ui)', fontSize: 12, color: 'var(--color-text-muted)', margin: '6px 0 0' }}>{item.author_name}</p>}
        {item.note && <p style={{ ...textStyle, margin: '8px 0 0' }}>{item.note}</p>}
        <button
          onClick={() => navigate(isCommunity ? `/community/${item.community_id}` : `/feed/post/${item.post_id}`)}
          style={ctaStyle}
        >
          {isCommunity ? t('Zur Community') : t('Beitrag ansehen')}
        </button>
      </div>
    )
  }

  return (
    <div style={base}>
      {removeBtn}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6, color: 'var(--color-accent-dark)' }}>
        <HandHeart size={13} />
        <span style={kindLabel}>{t('Gebet im Fokus')}</span>
      </div>
      <p style={titleStyle}>{item.title}</p>
      {item.description && (
        <p style={{ ...textStyle, margin: 0, display: '-webkit-box', WebkitLineClamp: 4, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{item.description}</p>
      )}
      {item.author_name && <p style={{ fontFamily: 'var(--font-ui)', fontSize: 12, color: 'var(--color-text-muted)', margin: '6px 0 0' }}>{item.author_name}</p>}
      {item.note && <p style={{ ...textStyle, margin: '8px 0 0' }}>{item.note}</p>}
      <button onClick={() => navigate(`/prayers?focus=${item.prayer_id}`)} style={ctaStyle}>
        {t('Ansehen & mitbeten')}
      </button>
    </div>
  )
}
