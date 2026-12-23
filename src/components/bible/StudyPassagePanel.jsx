import { useCallback, useEffect, useMemo, useRef, useState, lazy, Suspense } from 'react'
import { Plus, X, Radio, Eye, EyeOff, Share2, CornerDownRight, Info, Square } from 'lucide-react'
import BibleReader from './BibleReader'
import ResizeHandle from '../common/ResizeHandle'
import { publishPassage, setPassageOpen, setVerseSync, setFollow } from '../../lib/callSession'
import { formatReferenceLabel } from '../../lib/bibleLink'
import { getLocalReadingPosition, DEFAULT_BIBLE_ID } from '../../hooks/useBible'
import { useToast } from '../../context/ToastContext'
import { useT } from '../../i18n'

const BookChapterPicker = lazy(() => import('./BookChapterPicker'))

const MAX_TABS = 8
const storeKey = roomId => `oikos-study-tabs:${roomId}`
let tabSeq = 0
const newId = () => `t${Date.now().toString(36)}${++tabSeq}`

function loadTabs(roomId) {
  try {
    const raw = JSON.parse(localStorage.getItem(storeKey(roomId)) || 'null')
    if (raw?.tabs?.length) return { tabs: raw.tabs.slice(0, MAX_TABS).map(x => ({ id: x.id || newId(), book: x.book, chapter: +x.chapter || 1 })), active: raw.active }
  } catch { /* ignorieren */ }
  return null
}

// Bibel als Fenster im unteren Teil des Raums: derselbe Reader wie im Bibel-Tab, das Meeting bleibt oben.
// Oben mehrere Tabs (z. B. vorbereitete Stellen). Genau ein Tab ist „Live“ = die Stelle, die die
// Teilnehmer sehen; eine Statuszeile sagt immer, welche das ist. Höhe per Ziehgriff.
export default function StudyPassagePanel({ roomId, passage, sharedVisible, isLeader, follow, verseSync, syncedView, height, onHeight, maxBottom, onExpand, onClose }) {
  const { t } = useT()
  const { showToast } = useToast()
  const [{ tabs, activeId, liveId }, setS] = useState(() => {
    const saved = loadTabs(roomId)
    const pos = getLocalReadingPosition()
    let tabs = saved?.tabs || [{ id: newId(), book: passage?.book || pos?.book || 'JHN', chapter: passage?.chapter || pos?.chapter || 1 }]
    let liveId = null
    if (passage?.book && sharedVisible) {
      const hit = tabs.find(x => x.book === passage.book && x.chapter === passage.chapter)
      if (hit) liveId = hit.id
      else if (tabs.length < MAX_TABS) { liveId = newId(); tabs = [...tabs, { id: liveId, book: passage.book, chapter: passage.chapter }] }
    }
    const activeId = liveId || (tabs.find(x => x.id === saved?.active) || tabs[0]).id
    return { tabs, activeId, liveId }
  })
  const active = tabs.find(x => x.id === activeId) || tabs[0]
  const [request, setRequest] = useState(() => ({ book: active.book, chapter: active.chapter, verseStart: passage && active.id === liveId ? passage.verseStart ?? null : null, verseEnd: passage && active.id === liveId ? passage.verseEnd ?? null : null, seq: 1 }))
  const reqSeq = useRef(1)
  const activeRef = useRef(active.id)
  activeRef.current = active.id
  const posRef = useRef({ bibleId: passage?.bibleId || null })
  const [picking, setPicking] = useState(false)
  const stateRef = useRef({ tabs, liveId })
  stateRef.current = { tabs, liveId }

  const goTo = useCallback((tab, extra = {}) => {
    reqSeq.current += 1
    setRequest({ book: tab.book, chapter: tab.chapter, verseStart: extra.verseStart ?? null, verseEnd: extra.verseEnd ?? null, seq: reqSeq.current })
  }, [])

  // Tabs merken (auch vorbereitete Stellen überleben ein Neuladen)
  useEffect(() => {
    try { localStorage.setItem(storeKey(roomId), JSON.stringify({ tabs: tabs.map(({ id, book, chapter }) => ({ id, book, chapter })), active: activeId })) } catch { /* ignorieren */ }
  }, [roomId, tabs, activeId])

  // Neue Stelle der Leitung (nicht meine eigene): der Live-Tab folgt; bei „Folgen“ wird er auch geöffnet.
  const lastSeq = useRef(passage?.seq ?? -1)
  useEffect(() => {
    if (!passage?.book || !sharedVisible) { lastSeq.current = passage?.seq ?? -1; return }
    if (passage.seq === lastSeq.current) return
    lastSeq.current = passage.seq
    const { tabs: cur, liveId: lid } = stateRef.current
    if (passage.own) { // meine eigene Freigabe (auch von außerhalb des Raums): der passende bzw. aktive Tab ist Live
      const hit = cur.find(x => x.book === passage.book && x.chapter === passage.chapter) || cur.find(x => x.id === activeRef.current)
      if (hit) setS(s => ({ ...s, liveId: hit.id }))
      return
    }
    const live = cur.find(x => x.id === lid)
    const id = live?.id || newId()
    const tab = { id, book: passage.book, chapter: passage.chapter }
    const nextTabs = live ? cur.map(x => (x.id === id ? tab : x)) : cur.length < MAX_TABS ? [...cur, tab] : [...cur.slice(0, -1), tab]
    const open = follow !== false || isLeader
    setS(s => ({ tabs: nextTabs, liveId: id, activeId: open ? id : s.activeId }))
    if (open) goTo(tab, { verseStart: passage.verseStart, verseEnd: passage.verseEnd })
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [passage?.seq, passage?.own, sharedVisible])

  // Leitung blendet die Stelle für alle aus → kein Live-Tab mehr
  useEffect(() => { if (!sharedVisible) setS(s => (s.liveId ? { ...s, liveId: null } : s)) }, [sharedVisible])

  // Der Reader meldet jede Position (Blättern, Live-Verse …) → Tab-Beschriftung folgt
  const onPosition = useCallback(pos => {
    posRef.current = pos
    setS(s => {
      const cur = s.tabs.find(x => x.id === activeRef.current)
      if (!cur || (cur.book === pos.book && cur.chapter === pos.chapter)) return s
      // Wer im Live-Tab weiterblättert, zeigt den Teilnehmern nicht mehr diese Stelle → Markierung weg
      return { ...s, liveId: s.liveId === cur.id ? null : s.liveId, tabs: s.tabs.map(x => (x.id === cur.id ? { ...x, book: pos.book, chapter: pos.chapter } : x)) }
    })
  }, [])

  function selectTab(id) {
    if (id === activeId) return
    const tab = tabs.find(x => x.id === id)
    if (!tab) return
    activeRef.current = id
    setS(s => ({ ...s, activeId: id }))
    goTo(tab)
  }
  function addTab(book, chapter, verse = null) {
    const tab = { id: newId(), book, chapter }
    activeRef.current = tab.id
    setS(s => ({ ...s, tabs: s.tabs.length < MAX_TABS ? [...s.tabs, tab] : [...s.tabs.slice(0, -1), tab], activeId: tab.id }))
    goTo(tab, { verseStart: verse })
  }
  function closeTab(id) {
    if (tabs.length <= 1) return
    const idx = tabs.findIndex(x => x.id === id)
    const rest = tabs.filter(x => x.id !== id)
    const next = id === activeId ? rest[Math.min(idx, rest.length - 1)] : null
    setS(s => ({ tabs: rest, liveId: s.liveId === id ? null : s.liveId, activeId: next ? next.id : s.activeId }))
    if (next) { activeRef.current = next.id; goTo(next) }
  }
  // Für alle ausblenden: beendet auch „Live teilen“ (die Teilnehmer bekommen dann die Frage: schließen oder offen lassen)
  function hideForAll() {
    if (verseSync) setVerseSync(false)
    setPassageOpen(false)
  }
  async function share() {
    await publishPassage({ bibleId: posRef.current.bibleId || DEFAULT_BIBLE_ID, book: active.book, chapter: active.chapter })
    setS(s => ({ ...s, liveId: active.id }))
    showToast(t('Stelle an alle gesendet'))
  }
  // Zu einer Stelle der Leitung springen: vorhandenen Tab nehmen, sonst neuen öffnen
  function jumpTo(tgt, markLive) {
    const hit = tabs.find(x => x.book === tgt.book && x.chapter === tgt.chapter)
    if (hit) selectTab(hit.id)
    else addTab(tgt.book, tgt.chapter, tgt.verseStart ?? null)
    if (markLive) setS(s => ({ ...s, liveId: activeRef.current }))
  }

  const label = x => formatReferenceLabel({ book: x.book, chapter: x.chapter })
  const sharedLabel = passage?.book ? formatReferenceLabel(passage) : ''
  const [info, setInfo] = useState(false)
  // „Live teilen“: Teilnehmer sehen immer genau die Ansicht der Leitung (Tab, Kapitel, markierte Verse)
  const sv = syncedView && !syncedView.off && syncedView.book ? syncedView : null
  const svLabel = sv ? formatReferenceLabel({ book: sv.book, chapter: sv.chapter }) : ''
  const leaderLive = !!isLeader && !!verseSync
  const onSv = !!sv && active.book === sv.book && active.chapter === sv.chapter
  // Der rote Live-Punkt steht immer an dem Tab, den die Teilnehmer gerade sehen
  const markId = leaderLive ? active.id : sv ? (onSv ? active.id : (tabs.find(x => x.book === sv.book && x.chapter === sv.chapter)?.id || null)) : liveId
  const activeIsLive = !!markId && active.id === markId

  // Statuszeile: immer klar, was die Teilnehmer gerade sehen
  const bar = (() => {
    const base = { display: 'flex', alignItems: 'center', flexWrap: isLeader ? 'wrap' : 'nowrap', gap: 8, padding: '5px 12px', fontSize: 12, flexShrink: 0, minHeight: 34, borderBottom: '1px solid var(--color-border)' }
    const btn = on => ({ display: 'flex', alignItems: 'center', gap: 5, padding: '5px 11px', borderRadius: 999, border: 'none', cursor: 'pointer', fontSize: 12, fontWeight: 600, whiteSpace: 'nowrap', flexShrink: 0, background: on ? 'var(--color-accent)' : 'var(--color-bg-secondary)', color: on ? '#000' : 'var(--color-text)' })
    const dot = <span aria-hidden style={{ width: 8, height: 8, borderRadius: 4, background: '#E5484D', flexShrink: 0, boxShadow: '0 0 0 3px rgba(229,72,77,.25)' }} />
    const txt = (children) => <span style={{ flex: isLeader ? '1 1 130px' : 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: 'var(--color-text)' }}>{children}</span>
    const hideBtn = isLeader ? (
      <button aria-label={t('Bibel für alle ausblenden')} title={t('Bibel für alle ausblenden')} onClick={hideForAll}
        style={{ width: 26, height: 26, borderRadius: 13, border: 'none', cursor: 'pointer', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--color-bg-secondary)', color: 'var(--color-text)' }}><EyeOff size={15} /></button>
    ) : null
    const infoBtn = isLeader ? (
      <button aria-label={t('Was bedeutet das?')} aria-pressed={info} onClick={() => setInfo(v => !v)}
        style={{ width: 26, height: 26, borderRadius: 13, border: 'none', cursor: 'pointer', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: info ? 'var(--color-accent)' : 'var(--color-bg-secondary)', color: info ? '#000' : 'var(--color-text)' }}><Info size={15} /></button>
    ) : null
    if (leaderLive) return (
      <div style={{ ...base, background: 'var(--color-accent-light)' }}>
        {dot}{txt(<><b>{t('Live')}:</b> {t('Alle sehen')} <b>{label(active)}</b></>)}{infoBtn}
        <button style={btn(false)} onClick={() => setVerseSync(false)}><Square size={12} /> {t('Live beenden')}</button>
      </div>
    )
    if (sv) {
      const own = <><b>{t('Live')}:</b> {isLeader ? t('Teilnehmer sehen') : t('Leitung zeigt')} <b>{svLabel}</b></>
      if (isLeader || (onSv && follow !== false)) return <div style={{ ...base, background: 'var(--color-accent-light)' }}>{dot}{txt(own)}{infoBtn}{hideBtn}</div>
      return (
        <div style={{ ...base, background: 'var(--color-bg-secondary)' }}>
          {dot}{txt(own)}
          <button style={btn(true)} onClick={() => { setFollow(true); jumpTo(sv) }}><CornerDownRight size={13} /> {t('Zur Stelle der Leitung')}</button>
        </div>
      )
    }
    if (isLeader) {
      if (!sharedVisible && passage?.book) return (
        <div style={{ ...base, background: 'var(--color-bg-secondary)' }}>
          <EyeOff size={14} style={{ flexShrink: 0 }} />{txt(t('Teilnehmer sehen gerade keine Bibelstelle'))}{infoBtn}
          <button style={btn(true)} onClick={() => setPassageOpen(true)}><Eye size={13} /> {t('Für alle einblenden')}</button>
        </div>
      )
      if (!passage?.book) return (
        <div style={{ ...base, background: 'var(--color-bg-secondary)' }}>
          {txt(t('Noch keine Stelle für die Teilnehmer geteilt'))}{infoBtn}
          <button style={btn(true)} onClick={share}><Share2 size={13} /> {t('Für alle teilen')}</button>
        </div>
      )
      if (activeIsLive) return (
        <div style={{ ...base, background: 'var(--color-accent-light)' }}>
          {dot}{txt(<b>{t('Teilnehmer sehen diese Stelle')}</b>)}{infoBtn}
          <button style={btn(false)} onClick={hideForAll}><EyeOff size={13} /> {t('Ausblenden')}</button>
        </div>
      )
      return (
        <div style={{ ...base, background: 'var(--color-bg-secondary)' }}>
          {dot}{txt(<>{t('Teilnehmer sehen')}: <b>{sharedLabel}</b></>)}{infoBtn}{hideBtn}
          <button style={btn(true)} onClick={share}><Share2 size={13} /> {t('Diese teilen')}: {label(active)}</button>
        </div>
      )
    }
    if (sharedVisible && passage?.book) {
      if (activeIsLive) return (
        <div style={{ ...base, background: 'var(--color-accent-light)' }}>{dot}{txt(<><b>{t('Stelle der Leitung')}</b>: {sharedLabel}</>)}</div>
      )
      return (
        <div style={{ ...base, background: 'var(--color-bg-secondary)' }}>
          {dot}{txt(<>{t('Leitung zeigt')}: <b>{sharedLabel}</b></>)}
          <button style={btn(true)} onClick={() => jumpTo(passage, true)}><CornerDownRight size={13} /> {t('Zur Stelle der Leitung')}</button>
        </div>
      )
    }
    return <div style={{ ...base, background: 'var(--color-bg-secondary)' }}>{txt(t('Die Leitung zeigt gerade keine Stelle – du liest für dich'))}</div>
  })()

  // Reader bleibt beim Ziehen des Fensters unverändert (kein Neurendern → flüssig)
  const cb = useRef({})
  cb.current = { onExpand, onClose }
  const expand = useCallback(pos => cb.current.onExpand?.(pos), [])
  const close = useCallback(() => cb.current.onClose?.(), [])
  const reader = useMemo(() => (
    <BibleReader embedded initial={request} onPosition={onPosition} onExpand={expand} onClose={close} />
  ), [request, onPosition, expand, close])

  return (
    <div data-no-swipe-back data-resize-panel style={{
      flex: `0 0 ${(height * 100).toFixed(2)}%`, minHeight: 0, maxHeight: maxBottom ? `calc(100% - ${maxBottom}px)` : undefined,
      display: 'flex', flexDirection: 'column', position: 'relative', background: 'var(--color-bg)',
      borderTop: '1px solid #26323f', borderRadius: '16px 16px 0 0', boxShadow: '0 -8px 24px rgba(0,0,0,.35)', overflow: 'hidden',
      color: 'var(--color-text)',
    }}>
      <ResizeHandle onHeight={onHeight} reserve={maxBottom || 0} />
      <div role="tablist" data-no-swipe-back style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '0 10px 6px', overflowX: 'auto', flexShrink: 0, scrollbarWidth: 'none' }}>
        {tabs.map(x => {
          const on = x.id === active.id
          const live = x.id === markId
          return (
            <div key={x.id} role="tab" aria-selected={on} onClick={() => selectTab(x.id)}
              style={{ display: 'flex', alignItems: 'center', gap: 5, padding: '5px 6px 5px 10px', borderRadius: 999, flexShrink: 0, cursor: 'pointer', fontSize: 13, fontWeight: on ? 700 : 500, maxWidth: 170,
                background: on ? 'var(--color-accent-light)' : 'var(--color-bg-secondary)', color: 'var(--color-text)', border: `1.5px solid ${on ? 'var(--color-accent)' : 'transparent'}` }}>
              {live && <Radio size={13} aria-label={t('Live')} style={{ color: '#E5484D', flexShrink: 0 }} />}
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{label(x)}</span>
              {tabs.length > 1
                ? <button aria-label={t('Tab schließen')} onClick={e => { e.stopPropagation(); closeTab(x.id) }} style={{ border: 'none', background: 'none', color: 'var(--color-text-secondary)', cursor: 'pointer', padding: 2, display: 'flex' }}><X size={13} /></button>
                : <span style={{ width: 4 }} />}
            </div>
          )
        })}
        <button aria-label={t('Neuer Tab')} title={t('Weitere Stelle in neuem Tab öffnen')} onClick={() => setPicking(true)} disabled={tabs.length >= MAX_TABS}
          style={{ width: 30, height: 30, borderRadius: 15, border: 'none', flexShrink: 0, cursor: 'pointer', background: 'var(--color-bg-secondary)', color: 'var(--color-text)', display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: tabs.length >= MAX_TABS ? .4 : 1 }}><Plus size={17} /></button>
      </div>
      {bar}
      {info && isLeader && (
        <div style={{ flexShrink: 0, padding: '8px 12px', fontSize: 12, lineHeight: 1.45, background: 'var(--color-surface)', color: 'var(--color-text)', borderBottom: '1px solid var(--color-border)' }}>
          <div><b>{t('Live teilen')}</b> – {t('Die Teilnehmer sehen in Echtzeit genau das, was du offen hast: Tab, Kapitel und markierte Verse. Wechselst du den Tab, wechseln sie mit. Mit „Live beenden“ lesen sie wieder selbst.')}</div>
          <div style={{ marginTop: 4 }}><b>{t('Diese teilen')}</b> – {t('Schickt einmalig eine Stelle an alle. Danach kannst du in anderen Tabs vorbereiten, ohne dass die Teilnehmer mitwechseln.')}</div>
          <div style={{ marginTop: 4, display: 'flex', alignItems: 'center', gap: 5 }}><Radio size={12} style={{ color: '#E5484D' }} /> {t('Der rote Punkt markiert den Tab, den die Teilnehmer gerade sehen.')}</div>
        </div>
      )}
      <div style={{ flex: 1, minHeight: 0 }}>{reader}</div>
      {picking && (
        <Suspense fallback={null}>
          <div style={{ position: 'fixed', inset: 0, zIndex: 85 }}>
            <BookChapterPicker currentBook={active.book} currentChapter={active.chapter} bibleId={posRef.current.bibleId || DEFAULT_BIBLE_ID}
              onSelect={(book, chapter, verse) => { setPicking(false); addTab(book, chapter, verse ?? null) }}
              onClose={() => setPicking(false)} />
          </div>
        </Suspense>
      )}
    </div>
  )
}
