import { useState, useEffect, lazy, Suspense } from 'react'
import { Plus, Search, ArrowDownNarrowWide, ArrowUpNarrowWide, Clock } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../hooks/useAuth'
import { useT } from '../../i18n'
import { parseGermanReference } from '../../lib/bibleBooks'
import { readCache, writeCache } from '../../lib/swrCache'
import { CreedRow } from './CreedRow'
import CreedShareSheet from './CreedShareSheet'
import CreedDeleteSheet from './CreedDeleteSheet'
import { addConfession, removeConfessionLog, adoptedAudio, unpinCreed, setShowConfession, loadConfessors } from '../../lib/creedConfessions'
import { useRefresh } from '../../lib/pullRefresh'

const CreedEditorSheet = lazy(() => import('../discipleship/CreedEditorSheet'))
const BiblePassageSheet = lazy(() => import('../discipleship/BiblePassageSheet'))
const ReportSheet = lazy(() => import('../discipleship/ReportSheet'))

// Volle Bibelstellen-Spalten (siehe phase74) fürs Bearbeiten/Übernehmen -
// für die reine Anzeige (toggleExpand) reicht bible_reference als Label.
const CREED_LINE_SELECT = 'body, bible_reference, bible_verse, bible_id, bible_book, bible_chapter, bible_verse_start, bible_verse_end'

// Sortierung für "Meine Bekenntnisse" - analog zur Sortierung im Gebetsmodus
// (PrayerModeSetupSheet), nur mit "am längsten nicht bekannt" statt Zufällig,
// weil hier ein Abhak-Zähler pro Bekenntnis existiert.
const SORTS = [
  { key: 'newest', label: 'Zuletzt hochgeladen',      icon: ArrowDownNarrowWide },
  { key: 'oldest', label: 'Zuerst hochgeladen',        icon: ArrowUpNarrowWide },
  { key: 'stale',  label: 'Am längsten nicht bekannt', icon: Clock },
]

function sortOwnCreeds(creeds, sortBy, confessionByCreed) {
  const sorted = [...creeds]
  if (sortBy === 'oldest') {
    sorted.sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
  } else if (sortBy === 'stale') {
    sorted.sort((a, b) => {
      const la = confessionByCreed[a.id]?.lastConfessedAt
      const lb = confessionByCreed[b.id]?.lastConfessedAt
      if (!la && !lb) return 0
      if (!la) return -1
      if (!lb) return 1
      return new Date(la) - new Date(lb)
    })
  } else {
    sorted.sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
  }
  return sorted
}

export default function CreedsTab() {
  const { t } = useT()
  const { user } = useAuth()

  // Tab ist lazy-geladen (eigener Chunk) UND lud bisher bei jedem Öffnen
  // zwei abhängige Requests (Creeds, dann Confessions) neu, bevor irgendwas
  // sichtbar war - deshalb wie die anderen Haupt-Tabs sofort den zuletzt
  // geladenen Stand aus dem Cache zeigen und im Hintergrund aktualisieren.
  const [cached] = useState(() => readCache(user?.id, 'creedsTab'))
  const [ownCreeds, setOwnCreeds] = useState(cached?.ownCreeds ?? [])
  const [publicCreeds, setPublicCreeds] = useState(cached?.publicCreeds ?? [])
  const [publicSearch, setPublicSearch] = useState('')
  const [pinnedCreeds, setPinnedCreeds] = useState(cached?.pinnedCreeds ?? [])
  const [confessors, setConfessors] = useState(cached?.confessors ?? {})
  const [sortBy, setSortBy] = useState('newest')
  const [loading, setLoading] = useState(!cached)
  const [confessionByCreed, setConfessionByCreed] = useState(cached?.confessionByCreed ?? {})
  const [commentCounts, setCommentCounts] = useState(cached?.commentCounts ?? {})
  const [expandedId, setExpandedId] = useState(null)
  const [linesByCreed, setLinesByCreed] = useState({})
  const [historyOpenId, setHistoryOpenId] = useState(null)
  const [historyByCreed, setHistoryByCreed] = useState({})

  const [passageSheet, setPassageSheet] = useState(null)
  const [shareCreed, setShareCreed] = useState(null)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [editorInitial, setEditorInitial] = useState(undefined)
  const [showEditor, setShowEditor] = useState(false)
  const [reportTarget, setReportTarget] = useState(null)

  async function loadAll() {
    // Kein setLoading(true) hier: beim ersten Öffnen ohne Cache steht loading
    // schon auf true (Initialwert oben), bei einer Hintergrund-Aktualisierung
    // (oder nach dem Speichern im Editor) soll der bereits sichtbare Stand
    // nicht wieder durch das Skelett ersetzt werden.
    try {
      const [{ data: mine, error: mineError }, { data: allPublic, error: publicError }, { data: pins, error: pinError }] = await Promise.all([
        supabase.from('creeds').select('id, title, audio_path, audio_duration, visibility, visibility_community_id, visibility_user_ids, source_creed_id, adoption_count, created_at, updated_at, creed_comments(count)').eq('user_id', user.id).order('created_at', { ascending: false }),
        supabase.from('creeds').select('id, title, audio_path, audio_duration, user_id, adoption_count, created_at, updated_at, profiles:user_id (username, full_name), creed_comments(count)').eq('visibility', 'public').is('source_creed_id', null).order('updated_at', { ascending: false }),
        supabase.from('creed_pins').select('created_at, creed:creeds (id, title, audio_path, audio_duration, user_id, visibility, adoption_count, created_at, updated_at, profiles:user_id (username, full_name), creed_comments(count))').eq('user_id', user.id).order('created_at', { ascending: false }),
      ])
      if (mineError || publicError || pinError) throw mineError || publicError || pinError

      // Nicht mehr sichtbare Originale liefert die Datenbank als null.
      const pinned = (pins || []).map(p => p.creed).filter(c => c && c.user_id !== user.id)
      const pinnedIds = new Set(pinned.map(c => c.id))

      // .neq('user_id', ...) würde die offizielle Zeile (user_id IS NULL)
      // wegen SQL-NULL-Semantik mit rausfiltern - deshalb client-seitig filtern.
      const others = (allPublic || []).filter(c => c.user_id !== user.id && !pinnedIds.has(c.id))
      others.sort((a, b) => (a.user_id === null ? -1 : b.user_id === null ? 1 : 0))

      let confessionMap = {}
      const all = [...(mine || []), ...pinned, ...others]
      const allIds = all.map(c => c.id)
      if (allIds.length > 0) {
        const { data: confessions, error: confError } = await supabase.from('creed_confessions').select('creed_id, count, last_confessed_at, show_public').eq('user_id', user.id).in('creed_id', allIds)
        if (confError) throw confError
        for (const c of confessions || []) confessionMap[c.creed_id] = { count: c.count, lastConfessedAt: c.last_confessed_at, shown: c.show_public }
      }

      const counts = {}
      for (const c of all) counts[c.id] = c.creed_comments?.[0]?.count || 0
      const people = await loadConfessors(user.id, allIds)

      setOwnCreeds(mine || [])
      setPublicCreeds(others)
      setConfessionByCreed(confessionMap)
      setCommentCounts(counts)
      setPinnedCreeds(pinned)
      setConfessors(people)
      writeCache(user.id, 'creedsTab', { ownCreeds: mine || [], publicCreeds: others, pinnedCreeds: pinned, confessors: people, confessionByCreed: confessionMap, commentCounts: counts })
    } catch {
      // Netzwerk-/Backend-Fehler: bisherigen (ggf. gecachten) Stand behalten
      // statt ihn mit leeren Listen zu überschreiben.
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { if (user) loadAll() }, [user?.id])
  useRefresh(() => user && loadAll())

  async function toggleExpand(creed) {
    if (expandedId === creed.id) { setExpandedId(null); return }
    setExpandedId(creed.id)
    if (!linesByCreed[creed.id]) {
      const { data } = await supabase.from('creed_lines').select('id, order_index, body, bible_reference').eq('creed_id', creed.id).order('order_index')
      setLinesByCreed(prev => ({ ...prev, [creed.id]: data || [] }))
    }
  }

  async function toggleHistory(creed) {
    if (historyOpenId === creed.id) { setHistoryOpenId(null); return }
    setHistoryOpenId(creed.id)
    if (!historyByCreed[creed.id]) {
      const { data } = await supabase
        .from('creed_confession_logs')
        .select('id, confessed_at')
        .eq('user_id', user.id)
        .eq('creed_id', creed.id)
        .order('confessed_at', { ascending: false })
        .limit(50)
      setHistoryByCreed(prev => ({ ...prev, [creed.id]: data || [] }))
    }
  }

  function openLine(line) {
    if (!line.bible_reference) return
    setPassageSheet({ label: line.bible_reference, parsed: parseGermanReference(line.bible_reference) })
  }

  async function confess(creedId) {
    const nowIso = new Date().toISOString()
    const logId = crypto.randomUUID()
    const next = (confessionByCreed[creedId]?.count || 0) + 1
    setConfessionByCreed(prev => ({ ...prev, [creedId]: { ...prev[creedId], count: next, lastConfessedAt: nowIso } }))
    setHistoryByCreed(prev => prev[creedId]
      ? { ...prev, [creedId]: [{ id: logId, confessed_at: nowIso }, ...prev[creedId]] }
      : prev)
    await addConfession(user.id, creedId, next, nowIso, logId)
  }

  // Versehentlich abgehakten Eintrag aus dem Verlauf löschen.
  async function deleteConfession(creedId, logId) {
    const next = Math.max((confessionByCreed[creedId]?.count || 0) - 1, 0)
    setHistoryByCreed(prev => ({ ...prev, [creedId]: (prev[creedId] || []).filter(h => h.id !== logId) }))
    setConfessionByCreed(prev => ({ ...prev, [creedId]: { ...prev[creedId], count: next } }))
    const last = await removeConfessionLog(user.id, creedId, logId, next)
    setConfessionByCreed(prev => ({ ...prev, [creedId]: { ...prev[creedId], count: next, lastConfessedAt: last } }))
  }

  async function toggleShown(creedId) {
    const shown = !confessionByCreed[creedId]?.shown
    setConfessionByCreed(prev => ({ ...prev, [creedId]: { ...prev[creedId], shown } }))
    const { error } = await setShowConfession(user.id, creedId, shown)
    if (error) setConfessionByCreed(prev => ({ ...prev, [creedId]: { ...prev[creedId], shown: !shown } }))
  }

  async function unpin(creedId) {
    setPinnedCreeds(prev => prev.filter(c => c.id !== creedId))
    await unpinCreed(user.id, creedId)
    loadAll()
  }

  function afterDelete(creedId) {
    setDeleteTarget(null)
    setOwnCreeds(prev => prev.filter(c => c.id !== creedId))
    if (expandedId === creedId) setExpandedId(null)
    if (historyOpenId === creedId) setHistoryOpenId(null)
    loadAll()
  }

  function setCommentCount(creedId, n) {
    setCommentCounts(prev => prev[creedId] === n ? prev : { ...prev, [creedId]: n })
  }

  async function openOwnCreed(creed) {
    const { data: lines } = await supabase.from('creed_lines').select(CREED_LINE_SELECT).eq('creed_id', creed.id).order('order_index')
    setEditorInitial({
      id: creed.id, title: creed.title, visibility: creed.visibility,
      visibility_community_id: creed.visibility_community_id, visibility_user_ids: creed.visibility_user_ids,
      lines: lines || [], audio_path: creed.audio_path, audio_duration: creed.audio_duration,
    })
    setShowEditor(true)
  }

  async function adoptCreed(creed) {
    const { data: lines } = await supabase.from('creed_lines').select(CREED_LINE_SELECT).eq('creed_id', creed.id).order('order_index')
    setEditorInitial({ title: creed.title, visibility: 'private', lines: lines || [], sourceCreedId: creed.id, sourceHasRecording: !!creed.audio_path && !adoptedAudio(creed).audio_path, ...adoptedAudio(creed) })
    setShowEditor(true)
  }

  const filteredPublic = publicCreeds.filter(c => !publicSearch.trim() || c.title.toLowerCase().includes(publicSearch.trim().toLowerCase()))
  const sortedOwnCreeds = sortOwnCreeds(ownCreeds, sortBy, confessionByCreed)

  return (
    <>
      {historyOpenId && (
        <div onClick={() => setHistoryOpenId(null)} style={{ position: 'fixed', inset: 0, zIndex: 25 }} />
      )}

      <div className="px-4 py-4" style={{ paddingBottom: 16 }}>
        {loading && <p style={{ color: 'var(--color-text-tertiary)' }}>{t('Lädt…')}</p>}

        {!loading && (
          <>
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-bold" style={{ fontFamily: 'var(--font-ui)', fontSize: 18, color: 'var(--color-text)' }}>{t('Meine Bekenntnisse')}</h2>
              <button onClick={() => { setEditorInitial(undefined); setShowEditor(true) }} className="flex items-center gap-1 text-sm font-medium" style={{ color: 'var(--color-accent-dark)' }}>
                <Plus size={16} /> {t('Neu')}
              </button>
            </div>
            {ownCreeds.length === 0 && pinnedCreeds.length === 0 && (
              <p className="mb-6" style={{ fontSize: 13.5, color: 'var(--color-text-tertiary)' }}>{t('Du hast noch kein eigenes Bekenntnis erstellt.')}</p>
            )}
            {ownCreeds.length > 0 && (
              <div className="flex items-center gap-1.5 mb-3 overflow-x-auto">
                {SORTS.map(s => {
                  const Icon = s.icon
                  const active = sortBy === s.key
                  return (
                    <button
                      key={s.key}
                      onClick={() => setSortBy(s.key)}
                      className="flex items-center gap-1.5 flex-shrink-0"
                      style={{
                        padding: '6px 12px', borderRadius: 999,
                        border: `1.5px solid ${active ? 'var(--color-accent)' : 'var(--color-border)'}`,
                        backgroundColor: active ? 'var(--color-accent)' : 'var(--color-bg-secondary)',
                        color: active ? 'var(--color-on-accent)' : 'var(--color-text-secondary)',
                        fontSize: 12, fontWeight: 700, whiteSpace: 'nowrap',
                      }}
                    >
                      <Icon size={13} /> {t(s.label)}
                    </button>
                  )
                })}
              </div>
            )}
            <div className="space-y-2 mb-6">
              {sortOwnCreeds(pinnedCreeds, sortBy, confessionByCreed).map(c => (
                <CreedRow
                  key={c.id} creed={c} isOwn={false} pinned isOfficial={c.user_id === null}
                  expanded={expandedId === c.id} lines={linesByCreed[c.id]}
                  confessionCount={confessionByCreed[c.id]?.count || 0}
                  commentCount={commentCounts[c.id] || 0} onCommentCountChange={n => setCommentCount(c.id, n)}
                  historyOpen={historyOpenId === c.id} history={historyByCreed[c.id]}
                  confessors={confessors[c.id]} shown={!!confessionByCreed[c.id]?.shown} onToggleShown={() => toggleShown(c.id)}
                  onToggleExpand={() => toggleExpand(c)}
                  onShare={() => setShareCreed(c)}
                  onEdit={() => adoptCreed(c)}
                  onUnpin={() => unpin(c.id)}
                  onReport={() => setReportTarget(c.id)}
                  onConfess={() => confess(c.id)}
                  onDeleteConfession={logId => deleteConfession(c.id, logId)}
                  onToggleHistory={() => toggleHistory(c)}
                  onOpenLine={openLine}
                />
              ))}
              {sortedOwnCreeds.map(c => (
                <CreedRow
                  key={c.id} creed={c} isOwn isOfficial={false}
                  expanded={expandedId === c.id} lines={linesByCreed[c.id]}
                  confessionCount={confessionByCreed[c.id]?.count || 0}
                  commentCount={commentCounts[c.id] || 0} onCommentCountChange={n => setCommentCount(c.id, n)}
                  historyOpen={historyOpenId === c.id} history={historyByCreed[c.id]}
                  confessors={confessors[c.id]} shown={!!confessionByCreed[c.id]?.shown} onToggleShown={() => toggleShown(c.id)}
                  onToggleExpand={() => toggleExpand(c)}
                  onShare={() => setShareCreed(c)}
                  onEdit={() => openOwnCreed(c)}
                  onDelete={() => setDeleteTarget(c)}
                  onConfess={() => confess(c.id)}
                onDeleteConfession={logId => deleteConfession(c.id, logId)}
                  onToggleHistory={() => toggleHistory(c)}
                  onOpenLine={openLine}
                />
              ))}
            </div>

            <h2 className="font-bold mb-3" style={{ fontFamily: 'var(--font-ui)', fontSize: 18, color: 'var(--color-text)' }}>{t('Öffentliche Bekenntnisse entdecken')}</h2>
            <div className="flex items-center gap-2 px-3 py-2 rounded-xl mb-3" style={{ backgroundColor: 'var(--color-bg-secondary)' }}>
              <Search size={15} style={{ color: 'var(--color-text-tertiary)' }} />
              <input
                value={publicSearch}
                onChange={e => setPublicSearch(e.target.value)}
                placeholder={t('Bekenntnisse durchsuchen…')}
                className="flex-1 bg-transparent text-sm outline-none"
                style={{ color: 'var(--color-text)' }}
              />
            </div>
            <div className="space-y-2">
              {filteredPublic.map(c => (
                <CreedRow
                  key={c.id} creed={c} isOwn={false} isOfficial={c.user_id === null}
                  expanded={expandedId === c.id} lines={linesByCreed[c.id]}
                  confessionCount={confessionByCreed[c.id]?.count || 0}
                  commentCount={commentCounts[c.id] || 0} onCommentCountChange={n => setCommentCount(c.id, n)}
                  historyOpen={historyOpenId === c.id} history={historyByCreed[c.id]}
                  confessors={confessors[c.id]} shown={!!confessionByCreed[c.id]?.shown} onToggleShown={() => toggleShown(c.id)}
                  onToggleExpand={() => toggleExpand(c)}
                  onShare={() => setShareCreed(c)}
                  onAdopt={() => adoptCreed(c)}
                  onReport={() => setReportTarget(c.id)}
                  onConfess={() => confess(c.id)}
                onDeleteConfession={logId => deleteConfession(c.id, logId)}
                  onToggleHistory={() => toggleHistory(c)}
                  onOpenLine={openLine}
                />
              ))}
              {filteredPublic.length === 0 && (
                <p style={{ fontSize: 13.5, color: 'var(--color-text-tertiary)' }}>{t('Keine öffentlichen Bekenntnisse gefunden.')}</p>
              )}
            </div>
          </>
        )}
      </div>

      {shareCreed && <CreedShareSheet creed={shareCreed} lines={linesByCreed[shareCreed.id]} onClose={() => setShareCreed(null)} />}
      {deleteTarget && <CreedDeleteSheet creed={deleteTarget} onClose={() => setDeleteTarget(null)} onDeleted={afterDelete} />}
      <Suspense fallback={null}>
        {passageSheet && <BiblePassageSheet label={passageSheet.label} parsed={passageSheet.parsed} onClose={() => setPassageSheet(null)} />}
        {showEditor && (
          <CreedEditorSheet
            initial={editorInitial}
            onClose={() => setShowEditor(false)}
            onSaved={loadAll}
          />
        )}
        {reportTarget && (
          <ReportSheet contentType="creed" contentId={reportTarget} onClose={() => setReportTarget(null)} />
        )}
      </Suspense>
    </>
  )
}
