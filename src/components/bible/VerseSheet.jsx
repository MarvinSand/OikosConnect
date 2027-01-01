import { lazy, Suspense, useState, useEffect, useRef, useLayoutEffect, useCallback } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { Bookmark, StickyNote, X, Share2, ChevronDown, ChevronUp, MoreHorizontal, Link2, Globe, GitBranch, ChevronRight, Languages, Plus, Headphones, Image as ImageIcon } from 'lucide-react'
import { useT } from '../../i18n'
import { loadVerseSnippet, useVersionMeta } from '../../hooks/useBible'
import { crossRefsFor } from '../../lib/crossRefs'
import { HIGHLIGHT_COLORS, PRIMARY_COLORS, MORE_COLORS, highlightTextColor, colorsEqual, isCustomHex, normalizeColorKey } from '../../lib/bibleColors'
import BibleReferenceChip from './BibleReferenceChip'
import BibleNoteCard from './BibleNoteCard'
import VersionPicker from './VersionPicker'
import VisibilityPicker, { VISIBILITY_OPTIONS } from '../common/VisibilityPicker'

const BiblePassageSheet = lazy(() => import('../discipleship/BiblePassageSheet'))

const EASE = 'cubic-bezier(0.22, 0.9, 0.24, 1)'

// Einzelner Querverweis: Stelle + Text in der gewählten Übersetzung, Tippen springt dorthin.
function CrossRefItem({ item, bibleId, onJump, load }) {
  const [text, setText] = useState(null)
  useEffect(() => {
    if (!load) return
    let off = false
    loadVerseSnippet(bibleId, item.ref).then(s => { if (!off) setText(s.text || '') })
    return () => { off = true }
  }, [load, bibleId, item.ref])
  return (
    <button
      onClick={() => onJump(item)}
      className="w-full flex items-start gap-2 text-left rounded-xl px-3 py-2.5"
      style={{ backgroundColor: 'var(--color-bg-secondary)' }}
    >
      <div className="flex-1 min-w-0">
        <p className="text-xs font-semibold mb-0.5" style={{ color: 'var(--color-accent-dark, var(--color-accent))' }}>{item.label}</p>
        <p className="text-sm" style={{ color: 'var(--color-text)', fontFamily: 'var(--font-ui)', lineHeight: 1.5, minHeight: 20 }}>
          {text == null ? <span style={{ color: 'var(--color-text-tertiary)' }}>…</span> : (text || '')}
        </p>
      </div>
      <ChevronRight size={16} style={{ color: 'var(--color-text-tertiary)', marginTop: 2, flexShrink: 0 }} />
    </button>
  )
}

const CMP_KEY = 'oikos_compare_versions'
function loadCompareIds() { try { return JSON.parse(localStorage.getItem(CMP_KEY)) || [] } catch { return [] } }

// Dieselben Verse in weiteren Übersetzungen (Auswahl wird gemerkt).
function ComparePanel({ book, chapter, verseStart, verseEnd, bibleId, favorites, onToggleFavorite }) {
  const { t } = useT()
  const [ids, setIds] = useState(loadCompareIds)
  const [picking, setPicking] = useState(false)
  const metaOf = useVersionMeta(ids)
  const ref = `${book}.${chapter}.${verseStart}${verseEnd && verseEnd !== verseStart ? `-${book}.${chapter}.${verseEnd}` : ''}`
  const save = (next) => { setIds(next); try { localStorage.setItem(CMP_KEY, JSON.stringify(next)) } catch { /* ignore */ } }
  const shown = ids.filter(id => String(id) !== String(bibleId))
  return (
    <div className="flex flex-col gap-2">
      {shown.map(id => <CompareItem key={id} id={id} ref_={ref} meta={metaOf(id)} onRemove={() => save(ids.filter(x => x !== id))} />)}
      <button onClick={() => setPicking(true)} className="flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-sm font-semibold" style={{ backgroundColor: 'var(--color-bg-secondary)', color: 'var(--color-accent-dark, var(--color-accent))' }}>
        <Plus size={16} />{t('Übersetzung hinzufügen')}
      </button>
      {picking && createPortal(
        <div style={{ position: 'fixed', inset: 0, zIndex: 90 }} data-no-swipe-back>
          <VersionPicker
            currentId={bibleId}
            favorites={favorites}
            onToggleFavorite={onToggleFavorite}
            onSelect={(vid) => { const v = String(vid); if (!ids.map(String).includes(v)) save([...ids, v]); setPicking(false) }}
            onClose={() => setPicking(false)}
          />
        </div>,
        document.body,
      )}
    </div>
  )
}

function CompareItem({ id, ref_, meta, onRemove }) {
  const [text, setText] = useState(null)
  useEffect(() => {
    let off = false
    setText(null)
    loadVerseSnippet(id, ref_).then(s => { if (!off) setText(s.text || '') })
    return () => { off = true }
  }, [id, ref_])
  return (
    <div className="rounded-xl px-3 py-2.5" style={{ backgroundColor: 'var(--color-bg-secondary)' }}>
      <div className="flex items-center justify-between mb-0.5">
        <p className="text-xs font-semibold" style={{ color: 'var(--color-accent-dark, var(--color-accent))' }}>{meta?.abbreviation || meta?.localized_abbreviation || meta?.title || id}</p>
        <button onClick={onRemove} aria-label="Entfernen" style={{ color: 'var(--color-text-tertiary)' }}><X size={14} /></button>
      </div>
      <p className="text-sm" style={{ color: 'var(--color-text)', fontFamily: 'var(--font-ui)', lineHeight: 1.5, minHeight: 20 }}>
        {text == null ? <span style={{ color: 'var(--color-text-tertiary)' }}>…</span> : (text || '–')}
      </p>
    </div>
  )
}

function CrossRefsPanel({ book, chapter, verseStart, verseEnd, bibleId, onJump, onCount }) {
  const { t } = useT()
  const [items, setItems] = useState(null) // null = lädt, false = nicht verfügbar
  const [shown, setShown] = useState(8)
  useEffect(() => {
    let off = false
    setItems(null); setShown(8)
    crossRefsFor(book, chapter, verseStart, verseEnd).then(r => {
      if (off) return
      setItems(r ?? false)
      onCount?.(r ? r.length : 0)
    })
    return () => { off = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [book, chapter, verseStart, verseEnd])
  if (items === null) return <p className="text-sm py-3" style={{ color: 'var(--color-text-tertiary)' }}>{t('Lädt…')}</p>
  if (items === false) return <p className="text-sm py-3" style={{ color: 'var(--color-text-tertiary)' }}>{t('Querverweise sind gerade nicht verfügbar.')}</p>
  if (!items.length) return <p className="text-sm py-3" style={{ color: 'var(--color-text-tertiary)' }}>{t('Keine Querverweise für diese Stelle.')}</p>
  return (
    <div className="flex flex-col gap-2">
      {items.slice(0, shown).map(it => <CrossRefItem key={it.ref} item={it} bibleId={bibleId} onJump={onJump} load />)}
      {items.length > shown && (
        <button onClick={() => setShown(s => s + 10)} className="text-xs font-semibold py-2" style={{ color: 'var(--color-accent-dark, var(--color-accent))' }}>
          {t('Mehr anzeigen')}
        </button>
      )}
      <p className="text-[11px] text-center pt-1" style={{ color: 'var(--color-text-tertiary)' }}>
        {t('Querverweise: OpenBible.info (CC BY)')}
      </p>
    </div>
  )
}

function ActionChip({ icon: Icon, label, count, active, onClick }) {
  return (
    <button
      onClick={onClick}
      className="flex items-center gap-1 px-2.5 py-1.5 rounded-full text-[12px] font-semibold whitespace-nowrap flex-shrink-0"
      style={{
        backgroundColor: active ? 'var(--color-accent)' : 'var(--color-bg-secondary)',
        color: active ? 'var(--color-on-accent)' : 'var(--color-text-secondary)',
        border: active ? '1px solid var(--color-accent)' : '1px solid var(--color-border)',
        transition: 'background-color 160ms, color 160ms',
      }}
    >
      <Icon size={14} />
      {label}
      {count > 0 && (
        <span className="px-1.5 rounded-full text-[10px]" style={{ backgroundColor: active ? 'rgba(255,255,255,0.25)' : 'var(--color-border)', color: active ? '#fff' : 'var(--color-text)' }}>{count}</span>
      )}
    </button>
  )
}

function IconBtn({ children, onClick, label }) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      title={label}
      className="w-8 h-8 rounded-full flex items-center justify-center"
      style={{ backgroundColor: 'var(--color-bg-secondary)' }}
    >
      {children}
    </button>
  )
}

// Vers-Sheet: oben immer Stelle + Farben + Aktionen; nach Hochziehen (Drag folgt dem Finger,
// rastet ein) Notizen, Querverweise und öffentliche Notizen.
export default function VerseSheet({
  inPanel, referenceLabel, book, chapter, verseStart, verseEnd, bibleId, existingHighlight, bookmarked, showBookmark, notes, currentUserId,
  noteDraft, setNoteDraft, noteLinks, setNoteLinks, onOpenLinkPicker,
  noteVisibility, setNoteVisibility, noteCommunityId, setNoteCommunityId, noteSiblingIds, setNoteSiblingIds, myCommunities,
  linkedFeedPosts, linkedPrayers, linkedCreeds, referencesLoading,
  savedColors, recentColors, isColorSaved, onToggleSaveColor,
  onClose, onHighlight, onRemoveHighlight, onBookmark, onSaveNote, onRemoveNote, onShareToFeed, onCreateCard, onListen, onJumpTo, favoriteVersionIds, onToggleFavoriteVersion,
}) {
  const navigate = useNavigate()
  const { t } = useT()
  const [showVisibilityPicker, setShowVisibilityPicker] = useState(false)
  const [showReferences, setShowReferences] = useState(false)
  const [showMoreColors, setShowMoreColors] = useState(false)
  const [section, setSection] = useState('note') // 'note' | 'refs' | 'public'
  const [expanded, setExpanded] = useState(false)
  const [dragH, setDragH] = useState(null) // px während des Ziehens
  const [collapsedH, setCollapsedH] = useState(130)
  const [maxH, setMaxH] = useState(480)
  const [refCount, setRefCount] = useState(0)
  const sheetRef = useRef(null)
  const topRef = useRef(null)
  const drag = useRef(null)
  const justDragged = useRef(false)

  const publicNotes = notes.filter(n => !n.isOwn && n.visibility === 'public')
  const ownNotes = notes.filter(n => n.isOwn)
  const visibilityObj = VISIBILITY_OPTIONS.find(o => o.key === noteVisibility) || VISIBILITY_OPTIONS[0]
  const VisibilityIcon = visibilityObj.icon
  const activeHex = existingHighlight && isCustomHex(existingHighlight.color) ? normalizeColorKey(existingHighlight.color) : null
  void activeHex; void recentColors

  const references = [
    ...(linkedFeedPosts || []).map(p => ({ type: 'feed', id: p.id, text: p.body, author: p.author, to: `/feed/post/${p.id}` })),
    ...(linkedPrayers || []).map(p => ({ type: 'prayer', id: p.id, text: p.title || p.description, author: p.author, to: `/prayer/${p.id}` })),
    ...(linkedCreeds || []).map(c => ({ type: 'creed', id: c.id, text: c.body || c.creed?.title, author: c.creed?.author, to: c.creed?.user_id ? `/user/${c.creed.user_id}` : null })),
  ]

  // Höhen messen: eingeklappt = Kopfbereich, ausgeklappt = max. verfügbarer Platz (ResizeObserver).
  const measure = useCallback(() => {
    const top = topRef.current
    if (top) setCollapsedH(Math.ceil(top.offsetHeight))
    const el = sheetRef.current
    const parentH = inPanel ? (el?.offsetParent?.clientHeight || window.innerHeight) : window.innerHeight
    const nav = inPanel ? 0 : (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--bottom-nav-h')) || 0)
    const avail = parentH - nav - 12
    setMaxH(Math.max(260, Math.min(avail, Math.round(parentH * 0.82))))
  }, [inPanel])
  useLayoutEffect(() => {
    measure()
    const ro = new ResizeObserver(measure)
    if (topRef.current) ro.observe(topRef.current)
    window.addEventListener('resize', measure)
    return () => { ro.disconnect(); window.removeEventListener('resize', measure) }
  }, [measure])

  const targetH = expanded ? Math.max(maxH, collapsedH) : collapsedH
  const height = dragH ?? targetH

  function onPointerDown(e) {
    if (e.target.closest('button, input, textarea, [data-nodrag]') && !e.target.closest('[data-grip]')) return
    drag.current = { y: e.clientY, h: targetH, t: performance.now(), lastY: e.clientY, lastT: performance.now(), v: 0, moved: false }
    e.currentTarget.setPointerCapture?.(e.pointerId)
  }
  function onPointerMove(e) {
    const d = drag.current
    if (!d) return
    const dy = e.clientY - d.y
    if (!d.moved && Math.abs(dy) < 4) return
    d.moved = true
    const now = performance.now()
    d.v = (e.clientY - d.lastY) / Math.max(1, now - d.lastT)
    d.lastY = e.clientY; d.lastT = now
    // Gummiband über die Grenzen hinaus
    let h = d.h - dy
    const lo = collapsedH, hi = Math.max(maxH, collapsedH)
    if (h < lo) h = lo - Math.min(24, (lo - h) * 0.3)
    if (h > hi) h = hi + Math.min(24, (h - hi) * 0.3)
    setDragH(h)
  }
  function onPointerUp(e) {
    const d = drag.current
    drag.current = null
    if (!d) return
    e.currentTarget.releasePointerCapture?.(e.pointerId)
    if (!d.moved) { return }
    justDragged.current = true
    setTimeout(() => { justDragged.current = false }, 50)
    const mid = (collapsedH + Math.max(maxH, collapsedH)) / 2
    const cur = dragH ?? d.h
    const next = d.v < -0.4 ? true : d.v > 0.4 ? false : cur > mid
    setExpanded(next)
    setDragH(null)
  }

  function pick(sec) {
    if (expanded && section === sec) { setExpanded(false); return }
    setSection(sec)
    setExpanded(true)
  }

  const [previewRef, setPreviewRef] = useState(null)
  const jump = (item) => setPreviewRef(item)

  return (
    <div
      ref={sheetRef}
      className={`verse-action-bar ${inPanel ? 'absolute left-0 right-0' : 'fixed left-1/2 -translate-x-1/2 w-full max-w-md'} z-50 flex flex-col overflow-hidden`}
      data-no-swipe-back
      style={{
        bottom: inPanel ? 0 : 'calc(var(--bottom-nav-h, 0px) + var(--keyboard-inset, 0px))',
        height,
        maxHeight: '100%',
        borderRadius: '22px 22px 0 0',
        backgroundColor: 'var(--color-bg)',
        borderTop: '1px solid var(--color-border)',
        boxShadow: '0 -8px 32px rgba(0,0,0,0.18)',
        transition: dragH == null ? `height 280ms ${EASE}` : 'none',
        willChange: 'height',
      }}
    >
      {/* Kopfbereich: immer sichtbar, Griff/Kopf ziehbar */}
      <div ref={topRef} className="flex-shrink-0 px-4 pb-3" style={{ touchAction: 'none' }}
        onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}>
        <button
          data-grip
          type="button"
          aria-label={expanded ? t('Einklappen') : t('Mehr anzeigen')}
          onClick={() => { if (!justDragged.current) setExpanded(v => !v) }}
          className="flex flex-col items-center w-full pt-2 pb-1.5"
        >
          <span style={{ width: 38, height: 4, borderRadius: 2, backgroundColor: 'var(--color-border)' }} />
        </button>

        <div className="flex items-center justify-between mb-3">
          <p className="font-bold text-base truncate pr-2" style={{ color: 'var(--color-text)', fontFamily: 'var(--font-ui)' }}>{referenceLabel}</p>
          <div className="flex items-center gap-1.5 flex-shrink-0">
            {showBookmark && (
              <IconBtn onClick={onBookmark} label={t('Lesezeichen')}>
                <Bookmark size={16} style={{ color: bookmarked ? 'var(--color-accent-dark)' : 'var(--color-text-tertiary)' }} fill={bookmarked ? 'var(--color-accent)' : 'none'} />
              </IconBtn>
            )}
            {onShareToFeed && (
              <IconBtn onClick={onShareToFeed} label={t('Teilen')}>
                <Share2 size={16} style={{ color: 'var(--color-text-tertiary)' }} />
              </IconBtn>
            )}
            <IconBtn onClick={onClose} label={t('Schließen')}>
              <X size={16} style={{ color: 'var(--color-text-tertiary)' }} />
            </IconBtn>
          </div>
        </div>

        {/* Farben */}
        <div className="flex items-center gap-2 mb-3 flex-wrap">
          {(showMoreColors ? MORE_COLORS : PRIMARY_COLORS).map(name => {
            const hex = HIGHLIGHT_COLORS[name]
            const isActive = colorsEqual(existingHighlight?.color, name) || colorsEqual(existingHighlight?.color, hex)
            return (
              <button
                key={name}
                onClick={() => isActive ? onRemoveHighlight(existingHighlight.id) : onHighlight(name)}
                className="w-9 h-9 rounded-full flex items-center justify-center"
                style={{ backgroundColor: hex, boxShadow: isActive ? '0 0 0 2px var(--color-accent)' : '0 0 0 1px var(--color-border)', color: highlightTextColor(hex) }}
              >
                {isActive && <span style={{ fontSize: 12 }}>✓</span>}
              </button>
            )
          })}
          {showMoreColors ? (
            <>
              {(savedColors || []).map(hex => {
                const isActive = colorsEqual(existingHighlight?.color, hex)
                return (
                  <button
                    key={hex}
                    onClick={() => isActive ? onRemoveHighlight(existingHighlight.id) : onHighlight(hex)}
                    onContextMenu={e => { e.preventDefault(); onToggleSaveColor?.(hex) }}
                    title={t('Gespeicherte Farbe (lang drücken: entfernen)')}
                    className="w-9 h-9 rounded-full flex items-center justify-center"
                    style={{ backgroundColor: hex, boxShadow: isActive ? '0 0 0 2px var(--color-accent)' : '0 0 0 1px var(--color-border)', color: highlightTextColor(hex) }}
                  >
                    {isActive && <span style={{ fontSize: 12 }}>✓</span>}
                  </button>
                )
              })}
              <CustomColorButton
                value={null}
                onPick={(hex) => onHighlight(hex)}
                onCommit={(hex) => { if (!isColorSaved?.(hex)) onToggleSaveColor?.(hex) }}
                onRemove={() => onRemoveHighlight(existingHighlight.id)}
              />
              <button
                onClick={() => setShowMoreColors(false)}
                className="w-9 h-9 rounded-full flex items-center justify-center ml-1"
                style={{ backgroundColor: 'var(--color-bg-secondary)' }}
                aria-label={t('Zurück')}
              >
                <X size={16} style={{ color: 'var(--color-text)' }} />
              </button>
            </>
          ) : (
            <button
              onClick={() => setShowMoreColors(true)}
              className="w-9 h-9 rounded-full relative"
              aria-label={t('Weitere Farben')}
            >
              {['#f09ae9', '#e8312a', '#8ef98b'].map((c, i) => (
                <span key={c} className="absolute w-6 h-6 rounded-full" style={{ backgroundColor: c, left: 2 + i * 5, top: 6, border: '1px solid var(--color-bg)' }} />
              ))}
            </button>
          )}
        </div>

        {/* Aktionen */}
        <div className="flex items-center gap-1.5 flex-wrap" data-nodrag>
          {onListen && <ActionChip icon={Headphones} label={t('Ab hier anhören')} onClick={onListen} />}
          {onCreateCard && <ActionChip icon={ImageIcon} label={t('Verskarte')} onClick={onCreateCard} />}
          <ActionChip icon={Languages} label={t('Vergleichen')} active={expanded && section === 'compare'} onClick={() => pick('compare')} />
          <ActionChip icon={GitBranch} label={t('Querverweise')} count={refCount} active={expanded && section === 'refs'} onClick={() => pick('refs')} />
          <ActionChip icon={Globe} label={t('Öffentliche Notizen')} count={publicNotes.length} active={expanded && section === 'public'} onClick={() => pick('public')} />
          <ActionChip icon={StickyNote} label={t('Notiz')} count={ownNotes.length} active={expanded && section === 'note'} onClick={() => pick('note')} />
        </div>
      </div>

      {/* Inhalt (nach dem Hochziehen) */}
      <div className="flex-1 min-h-0 overflow-y-auto px-4 pb-4" style={{ borderTop: '1px solid var(--color-border)', paddingTop: 12, overscrollBehavior: 'contain' }}>
        {section === 'compare' && verseStart != null && (
          <ComparePanel book={book} chapter={chapter} verseStart={verseStart} verseEnd={verseEnd} bibleId={bibleId}
            favorites={favoriteVersionIds} onToggleFavorite={onToggleFavoriteVersion} />
        )}

        {section === 'refs' && (
          <CrossRefsPanel
            book={book} chapter={chapter} verseStart={verseStart} verseEnd={verseEnd} bibleId={bibleId}
            onJump={jump} onCount={setRefCount}
          />
        )}

        {section === 'public' && (
          publicNotes.length ? (
            <div className="flex flex-col gap-2">
              {publicNotes.map(n => <BibleNoteCard key={n.id} note={n} />)}
            </div>
          ) : (
            <p className="text-sm py-3" style={{ color: 'var(--color-text-tertiary)' }}>{t('Noch keine öffentlichen Notizen zu dieser Stelle.')}</p>
          )
        )}

        {section === 'note' && (<>
          {ownNotes.map(n => (
            <BibleNoteCard key={n.id} note={n} onRemove={() => onRemoveNote(n.id)} />
          ))}

          {(referencesLoading || references.length > 0) && (
            <div className="mb-3">
              <button
                onClick={() => setShowReferences(v => !v)}
                className="flex items-center gap-1.5 text-xs font-medium"
                style={{ color: 'var(--color-text-secondary)' }}
              >
                {showReferences ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                {referencesLoading ? t('Lädt Erwähnungen…') : references.length === 1 ? t('1 Erwähnung anzeigen') : t('{n} Erwähnungen anzeigen', { n: references.length })}
              </button>
              {showReferences && (
                <div className="mt-2 flex flex-col gap-1.5">
                  {references.map(r => (
                    <button
                      key={`${r.type}-${r.id}`}
                      onClick={() => r.to && navigate(r.to)}
                      className="flex items-start gap-2 p-2 rounded-lg text-left"
                      style={{ backgroundColor: 'var(--color-bg-secondary)' }}
                    >
                      <span style={{ fontSize: 14, flexShrink: 0 }}>
                        {r.type === 'feed' ? '📖' : r.type === 'prayer' ? '🙏' : '✝️'}
                      </span>
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-semibold" style={{ color: 'var(--color-text)' }}>
                          {r.author?.full_name || r.author?.username || t('Jemand')}
                        </p>
                        {r.text && (
                          <p className="text-xs truncate" style={{ color: 'var(--color-text-secondary)' }}>{r.text}</p>
                        )}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          <textarea
            value={noteDraft}
            onChange={e => { setNoteDraft(e.target.value); e.target.style.height = 'auto'; e.target.style.height = `${Math.min(e.target.scrollHeight, 140)}px` }}
            placeholder={t('Notiz hinzufügen…')}
            rows={2}
            className="w-full px-3 py-2 rounded-xl text-sm mb-2"
            style={{ backgroundColor: 'var(--color-bg-secondary)', color: 'var(--color-text)', border: '1px solid var(--color-border)', resize: 'none', lineHeight: 1.4 }}
          />

          <div className="flex items-center gap-2 flex-wrap mb-2">
            {noteLinks.map((att, i) => (
              <BibleReferenceChip key={i} attachment={att} variant="chip" openAsSheet onRemove={() => setNoteLinks(noteLinks.filter((_, j) => j !== i))} />
            ))}
            <button
              onClick={onOpenLinkPicker}
              className="flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium"
              style={{ backgroundColor: 'var(--color-bg-secondary)', color: 'var(--color-text-secondary)' }}
            >
              <Link2 size={13} /> {t('Bibelvers verknüpfen')}
            </button>
          </div>

          {noteDraft.trim() && (
            <div className="mb-2">
              <button
                onClick={() => setShowVisibilityPicker(v => !v)}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium"
                style={{ backgroundColor: 'var(--color-bg-secondary)', color: 'var(--color-text-secondary)' }}
              >
                <VisibilityIcon size={13} /> {t(visibilityObj.label)}
                {showVisibilityPicker ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
              </button>
              {showVisibilityPicker && (
                <div className="mt-2">
                  <VisibilityPicker
                    value={noteVisibility}
                    onChange={setNoteVisibility}
                    communityId={noteCommunityId}
                    onCommunityIdChange={setNoteCommunityId}
                    siblingIds={noteSiblingIds}
                    onSiblingIdsChange={setNoteSiblingIds}
                    myCommunities={myCommunities}
                  />
                </div>
              )}
            </div>
          )}

          <button
            onClick={onSaveNote}
            disabled={!noteDraft.trim()}
            className="w-full px-3 py-2.5 rounded-xl text-sm font-semibold"
            style={{ backgroundColor: noteDraft.trim() ? 'var(--color-accent)' : 'var(--color-bg-secondary)', color: noteDraft.trim() ? 'var(--color-on-accent)' : 'var(--color-text-tertiary)' }}
          >
            {t('Notiz sichern')}
          </button>
        </>)}
      </div>
      {previewRef && createPortal(
        <div style={{ position: 'fixed', inset: 0, zIndex: 90 }} data-no-swipe-back>
          <Suspense fallback={null}>
            <BiblePassageSheet
              label={previewRef.label}
              parsed={{ book: previewRef.book, chapter: previewRef.chapter, verseStart: previewRef.verseStart, verseEnd: previewRef.verseEnd }}
              bibleId={bibleId}
              onClose={() => setPreviewRef(null)}
              onContext={() => onJumpTo?.(previewRef)}
            />
          </Suspense>
        </div>,
        document.body,
      )}
    </div>
  )
}

// "…"-Button für frei wählbare Farben über den nativen Farbwähler (<input type="color">).
function CustomColorButton({ value, onPick, onCommit, onRemove }) {
  const { t } = useT()
  const inputRef = useRef(null)
  // Natives "change" feuert erst beim Schließen des Farbwählers → dann speichern
  // (React-onChange entspricht "input" und käme bei jedem Ziehen).
  useEffect(() => {
    const el = inputRef.current
    if (!el) return
    const h = e => onCommit?.(e.target.value)
    el.addEventListener('change', h)
    return () => el.removeEventListener('change', h)
  })
  const isActive = !!value

  return (
    <button
      type="button"
      onContextMenu={e => { e.preventDefault(); if (isActive) onRemove?.() }}
      className="w-9 h-9 rounded-full flex items-center justify-center relative overflow-hidden"
      style={{
        backgroundColor: isActive ? value : 'var(--color-bg-secondary)',
        boxShadow: isActive ? '0 0 0 2px var(--color-accent)' : 'none',
        color: isActive ? highlightTextColor(value) : undefined,
      }}
      title={t('Eigene Farbe')}
    >
      {isActive ? <span style={{ fontSize: 12 }}>✓</span> : <MoreHorizontal size={16} style={{ color: 'var(--color-text-tertiary)' }} />}
      <input
        ref={inputRef}
        type="color"
        value={value || '#fff94f'}
        onInput={e => onPick(e.target.value)}
        onChange={() => {}}
        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
        aria-label={t('Eigene Farbe wählen')}
      />
    </button>
  )
}

