import { lazy, Suspense, useState, useEffect, useRef } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { ChevronLeft, ChevronRight, ChevronDown, BookMarked, Bookmark, X, Search, Plus, Star, Maximize2, Radio, Headphones } from 'lucide-react'
import { useAuth } from '../../hooks/useAuth'
import { useCommunities } from '../../hooks/useCommunities'
import {
  useChapterText, useBibleMarkers, useVersionMeta, useFavoriteBibleVersions,
  useSavedBibleColors, useRecentBibleColors, useReadingProgress, useVerseReferences, saveReadingProgress, getLocalReadingPosition, DEFAULT_BIBLE_ID,
} from '../../hooks/useBible'
import { useYouVersionAccount } from '../../hooks/useYouVersionAccount'
import { isNativeApp, publicOrigin } from '../../lib/platform'
import { useToast } from '../../context/ToastContext'
import { useT } from '../../i18n'
import { BIBLE_BOOKS, findBook } from '../../lib/bibleBooks'
import SavedVersesSheet from './SavedVersesSheet'
import { resolveHighlightColor, highlightTextColor } from '../../lib/bibleColors'
import { formatReferenceLabel, parseBibleLinkParams, buildBibleLink } from '../../lib/bibleLink'
import { verseTextFromContainer } from '../../lib/biblePassageHtml'
import ShareSheet from '../common/ShareSheet'
import { verseDesign } from '../../lib/shareDesigns'
import { offerPrompt, openEngage } from '../../lib/engage'
import BookChapterPicker from './BookChapterPicker'
import VersePickerSheet from './VersePickerSheet'
import VersionPicker from './VersionPicker'
import StudyBanner from './StudyBanner'
import { useCallSession, isStudyLeader, setVerseSync, publishStudyView, setFollow } from '../../lib/callSession'
import VerseSheet from './VerseSheet'
import { SILENCE } from '../../lib/bibleAudio'
import { haptic } from '../../lib/haptics'
import { useRefresh } from '../../lib/pullRefresh'

const BibleAudioPlayer = lazy(() => import('./BibleAudioPlayer'))

const BIBLE_ID_STORAGE_KEY = 'oikos_bible_version_id'
const NO_PARAMS = new URLSearchParams()
const NOOP = () => {}

// `embedded`: Reader als Fenster im Raum (CallRoom) – ohne URL-Sync, Position kommt über `initial`
// ({ book, chapter, verseStart?, verseEnd?, seq }); `onExpand`/`onClose` für die Fenster-Knöpfe.
// `active`: false, solange der Reader nur verdeckt im Hintergrund liegt (Reiter „Bibelstudium“).
export default function BibleReader({ embedded = false, initial = null, onExpand, onClose, onPosition, active = true }) {
  const navigate = useNavigate()
  const { t } = useT()
  const { user } = useAuth()
  const { showToast } = useToast()
  const [urlParams, setUrlParams] = useSearchParams()
  const searchParams = embedded ? NO_PARAMS : urlParams
  const setSearchParams = embedded ? NOOP : setUrlParams
  const call = useCallSession()
  const isLeader = call.status === 'connected' && isStudyLeader(call.meta, user?.id)
  const inStudy = call.status === 'connected' && !!call.meta?.isStudy
  const contentRef = useRef(null)
  const headerRef = useRef(null)
  // Vorlesen: nicht im Raum-Fenster und nicht während eines Anrufs (alle würden es über das Mikrofon hören)
  const audioRef = useRef(null)
  const canListen = !embedded && call.status === 'idle'
  const [listen, setListen] = useState(null) // { seq, verse } | null
  if (listen && !canListen) setListen(null)
  const [book, setBook] = useState(() => initial?.book ?? parseBibleLinkParams(searchParams)?.book ?? getLocalReadingPosition()?.book ?? 'JHN')
  const [chapter, setChapter] = useState(() => initial?.chapter ?? parseBibleLinkParams(searchParams)?.chapter ?? getLocalReadingPosition()?.chapter ?? 3)
  const [bibleId, setBibleId] = useState(() => {
    const fromLink = parseBibleLinkParams(searchParams)?.bibleId
    if (fromLink) return fromLink
    if (!parseBibleLinkParams(searchParams) && getLocalReadingPosition()?.bibleId) return getLocalReadingPosition().bibleId
    try { return localStorage.getItem(BIBLE_ID_STORAGE_KEY) || DEFAULT_BIBLE_ID } catch { return DEFAULT_BIBLE_ID }
  })
  // Hat der Nutzer schon selbst geblättert, darf die (bei kaltem Backend
  // evtl. erst Sekunden später eintreffende) DB-Leseposition ihn nicht mehr
  // zurückspringen lassen.
  const userNavigatedRef = useRef(false)
  // Vers(e), auf die nach dem Laden des Kapitels gesprungen + kurz geflasht
  // werden soll (aus einem Deep-Link wie /bible?book=JHN&chapter=3&verse=16).
  const [pendingVerses, setPendingVerses] = useState(() => {
    const parsed = initial?.verseStart != null ? { verseStart: initial.verseStart, verseEnd: initial.verseEnd } : parseBibleLinkParams(searchParams)
    return parsed?.verseStart != null ? { start: parsed.verseStart, end: parsed.verseEnd ?? parsed.verseStart } : null
  })
  const [flashVerses, setFlashVerses] = useState(null) // Set<number> | null
  const [showBookPicker, setShowBookPicker] = useState(false)
  const [showVersionPicker, setShowVersionPicker] = useState(false)
  // "Marker-Modus" wie in der YouVersion-App: erster Tap auf einen Vers
  // öffnet den Modus und wählt ihn aus, weitere Taps erweitern/verkleinern
  // die Auswahl. Die Aktionsleiste wirkt dann auf den gesamten (zusammen-
  // hängenden) Bereich min…max der ausgewählten Versnummern.
  const [selectedVerses, setSelectedVerses] = useState(new Set())
  const [noteDraft, setNoteDraft] = useState('')
  const [noteLinks, setNoteLinks] = useState([])
  const [showLinkPicker, setShowLinkPicker] = useState(false)
  const [showSaved, setShowSaved] = useState(false)
  const [noteVisibility, setNoteVisibility] = useState('private')
  const [noteCommunityId, setNoteCommunityId] = useState(null)
  const [noteSiblingIds, setNoteSiblingIds] = useState([])
  const [sharePayload, setSharePayload] = useState(null) // { attachment, body } | null

  const bookInfo = findBook(book)
  const readingProgress = useReadingProgress()
  // Ohne Deep-Link und ohne lokal gespeicherte Stelle (neues Gerät/Browser)
  // kurz auf die DB-Leseposition warten, statt erst Johannes 3 zu laden und
  // dann sichtbar zur gespeicherten Stelle zu springen. Max. 2,5 s.
  const [needsDbPosition] = useState(() => !initial && !parseBibleLinkParams(searchParams) && !getLocalReadingPosition())
  const [positionWaitOver, setPositionWaitOver] = useState(false)
  useEffect(() => {
    if (!needsDbPosition) return
    const timer = setTimeout(() => setPositionWaitOver(true), 2500)
    return () => clearTimeout(timer)
  }, [needsDbPosition])
  const waitingForPosition = needsDbPosition && readingProgress === undefined && !positionWaitOver && !userNavigatedRef.current
  const { html, loading, error, rateLimited, retry: retryChapter } = useChapterText(bibleId, waitingForPosition ? null : book, chapter)
  // Der volle ~1479-Übersetzungen-Katalog wird erst geladen, wenn der Picker
  // tatsächlich geöffnet wird - nicht schon beim Öffnen des Bibel-Tabs.
  const { favorites: favoriteVersionIds, toggleFavorite: toggleFavoriteVersion } = useFavoriteBibleVersions()
  const versionMetaOf = useVersionMeta([bibleId])
  const yv = useYouVersionAccount()
  useRefresh(() => error && !rateLimited && retryChapter())
  const { highlights, notes, bookmarks, addHighlight, removeHighlight, addNote, removeNote, toggleBookmark } = useBibleMarkers(bibleId, book, chapter, { youversionConnected: !!yv.connected, spread: embedded })
  const { colors: savedColors, isSaved: isColorSaved, toggleColor: toggleSaveColor } = useSavedBibleColors()
  const { colors: recentColors, reload: reloadRecentColors } = useRecentBibleColors()
  const { myCommunities } = useCommunities()
  // Solange der volle Katalog nicht geladen ist (Normalfall: Picker war noch
  // nie offen), reicht die Chip-Anzeige der aktuellen Übersetzung aus den
  // Defaults - deckt HFA (Standardwert) und die anderen Standard-Favoriten
  // ohne jeden Netzwerk-Call ab.
  const currentVersion = versionMetaOf(bibleId)

  // Schreibt die aktuelle Position (Buch/Kapitel/Übersetzung) in die URL, damit
  // sie einen Tab-Reload übersteht (mobile/Desktop-Browser können einen im
  // Hintergrund liegenden Tab bei Speicherdruck verwerfen und beim
  // Zurückwechseln neu laden - ohne Query-Params bliebe dann nur der
  // Hardcoded-Default JHN/3 übrig).
  function syncPositionToUrl(nextBook, nextChapter, nextBibleId, nextVerse = null) {
    const params = new URLSearchParams()
    params.set('book', nextBook)
    params.set('chapter', String(nextChapter))
    if (nextVerse != null) params.set('verse', String(nextVerse))
    if (nextBibleId && String(nextBibleId) !== String(DEFAULT_BIBLE_ID)) params.set('bibleId', String(nextBibleId))
    setSearchParams(params, { replace: true })
  }

  // Kein Deep-Link in der URL (z.B. Einstieg über die Bottom-Nav) -> letzte
  // gelesene Stelle statt Johannes 3 laden, sobald sie geladen ist.
  useEffect(() => {
    if (embedded || parseBibleLinkParams(searchParams)) return
    if (!readingProgress || userNavigatedRef.current) return
    const sameSpot = readingProgress.book === book
      && Number(readingProgress.chapter) === Number(chapter)
      && (!readingProgress.bible_id || String(readingProgress.bible_id) === String(bibleId))
    if (sameSpot) return
    setBook(readingProgress.book)
    setChapter(readingProgress.chapter)
    if (readingProgress.bible_id) setBibleId(String(readingProgress.bible_id))
    syncPositionToUrl(readingProgress.book, readingProgress.chapter, readingProgress.bible_id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [readingProgress])

  // Router remountet BibleView bei /bible?... -> /bible?...-Navigation NICHT
  // (z.B. wenn man aus dem bereits offenen Reader einen zweiten Chip antippt)
  // - Params deshalb bei jeder Änderung erneut anwenden.
  useEffect(() => {
    const parsed = parseBibleLinkParams(searchParams)
    if (!parsed) return
    setBook(parsed.book)
    setChapter(parsed.chapter)
    if (parsed.bibleId) setBibleId(parsed.bibleId)
    setPendingVerses(parsed.verseStart != null ? { start: parsed.verseStart, end: parsed.verseEnd ?? parsed.verseStart } : null)
    setSelectedVerses(new Set())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams])

  // Sobald der Kapiteltext gerendert ist: zum Zielvers scrollen, kurz
  // hervorheben, dann aufräumen (URL bereinigen, damit ein Reload/manuelles
  // Blättern nicht erneut springt).
  useEffect(() => {
    if (!html || !pendingVerses || !contentRef.current) return
    const el = contentRef.current.querySelector(`[data-verse="${pendingVerses.start}"]`)
    el?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    const nums = new Set()
    for (let n = pendingVerses.start; n <= pendingVerses.end; n++) nums.add(n)
    setFlashVerses(nums)
    const timeout = setTimeout(() => {
      setFlashVerses(null)
      setPendingVerses(null)
      setSearchParams({}, { replace: true })
    }, 2000)
    return () => clearTimeout(timeout)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [html, pendingVerses])

  // Fenster im Raum: aktuelle Position melden (Tab-Beschriftung, „Diese Stelle teilen“)
  useEffect(() => { if (embedded) onPosition?.({ book, chapter, bibleId }) }, [embedded, book, chapter, bibleId]) // eslint-disable-line react-hooks/exhaustive-deps

  // Fenster im Raum: neue Stelle der Leitung → dorthin springen (eigene Übersetzung bleibt)
  useEffect(() => {
    if (!embedded || !initial?.book) return
    setBook(initial.book)
    setChapter(initial.chapter)
    setSelectedVerses(new Set())
    setPendingVerses(initial.verseStart != null ? { start: initial.verseStart, end: initial.verseEnd ?? initial.verseStart } : null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial?.seq, initial?.book, initial?.chapter])

  // Leitung teilt Verse live: Zuschauer (mit „Folgen“) sehen die ausgewählten Verse + Kapitel der Leitung.
  const [synced, setSynced] = useState(null) // { book, chapter, set } | null
  const sv = call.syncedView
  const sharedRef = useRef({ book: null, chapter: null, set: new Set() }) // zuletzt gesendeter/empfangener gemeinsamer Stand
  useEffect(() => {
    if (!sv) return
    // Leitung: gemeinsame Auswahl – Änderungen (hinzu/weg) der anderen Leitung werden eingemischt,
    // eigene Auswahl bleibt erhalten, bis eine Leitung den Vers wegwählt.
    if (isLeader) {
      if (sv.off) return
      const sameChapter = sv.book === book && sv.chapter === chapter
      let next
      if (sameChapter) {
        next = new Set(selectedVerses)
        sv.added.forEach(v => next.add(v)); sv.removed.forEach(v => next.delete(v))
      } else {
        userNavigatedRef.current = true
        setBook(sv.book); setChapter(sv.chapter)
        next = new Set(sv.verses)
      }
      sharedRef.current = { book: sv.book, chapter: sv.chapter, set: new Set(next) }
      setSelectedVerses(next)
      return
    }
    if (sv.off) { setSynced(null); return }
    if (!isLeader && !call.follow) return
    if (sv.book !== book || sv.chapter !== chapter) {
      userNavigatedRef.current = true
      setBook(sv.book); setChapter(sv.chapter); setSelectedVerses(new Set())
    }
    setSynced({ book: sv.book, chapter: sv.chapter, set: new Set(sv.verses) })
    // Immer zum zuletzt markierten Vers scrollen (auch wenn davor schon andere markiert waren).
    const last = sv.added?.length ? sv.added[sv.added.length - 1] : sv.verses[sv.verses.length - 1]
    const onlyRemoved = !sv.added?.length && sv.removed?.length
    if (last != null && !onlyRemoved) setPendingVerses({ start: last, end: last })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sv?.seq])
  // „Folgen“ aus → von der Leitung gesetzte Auswahl verschwindet.
  useEffect(() => {
    if (call.follow || isLeader) return
    setSynced(prev => { if (prev) setPendingVerses(null); return null })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [call.follow])
  const syncedSet = synced && synced.book === book && synced.chapter === chapter ? synced.set : null

  function selectVersion(id) {
    userNavigatedRef.current = true
    setBibleId(String(id))
    try { localStorage.setItem(BIBLE_ID_STORAGE_KEY, String(id)) } catch { /* ignore */ }
    setShowVersionPicker(false)
    syncPositionToUrl(book, chapter, id)
    if (user) saveReadingProgress(user.id, { bibleId: String(id), book, chapter })
  }

  function handleContentClick(e) {
    const el = e.target.closest('[data-verse]')
    if (!el) return
    const num = parseInt(el.getAttribute('data-verse'), 10)
    if (isNaN(num)) return
    setSelectedVerses(prev => {
      const next = new Set(prev)
      if (next.has(num)) next.delete(num)
      else next.add(num)
      return next
    })
  }

  const highlightFor = (verseNum) => highlights.find(h => verseNum >= h.verse_start && verseNum <= (h.verse_end ?? h.verse_start))
  const notesFor = (verseNum) => notes.filter(n => verseNum >= n.verse_start && verseNum <= (n.verse_end ?? n.verse_start))
  const isBookmarked = (verseNum) => bookmarks.some(b => b.verse === verseNum)

  // DOM-Overlay für Auswahl + bestehende Markierungen direkt auf die
  // gewrappten [data-verse]-Spans anwenden (dangerouslySetInnerHTML wird
  // von React nicht re-diffed, deshalb hier imperativ).
  useEffect(() => {
    const container = contentRef.current
    if (!container) return
    container.querySelectorAll('[data-verse]').forEach(el => {
      const num = parseInt(el.getAttribute('data-verse'), 10)
      const hl = highlightFor(num)
      if (selectedVerses.has(num)) {
        el.style.backgroundColor = hl ? resolveHighlightColor(hl.color) : 'var(--color-bg-secondary)'
        el.style.boxShadow = '0 0 0 2px var(--color-accent)'
        el.style.color = hl ? highlightTextColor(hl.color) : ''
        el.style.transition = ''
      } else if (flashVerses?.has(num)) {
        // Kurzes Aufblitzen nach einem Deep-Link-Sprung (siehe pendingVerses-
        // Effekt) - läuft bewusst im selben Overlay-Effekt wie Auswahl/
        // Highlights, sonst überschreiben sich die style-Properties gegenseitig.
        el.style.backgroundColor = 'var(--color-accent-light, var(--color-bg-secondary))'
        el.style.boxShadow = '0 0 0 2px var(--color-accent)'
        el.style.color = ''
        el.style.transition = 'background-color .4s ease'
      } else if (syncedSet?.has(num)) {
        // Von der Leitung live ausgewählt
        el.style.backgroundColor = hl ? resolveHighlightColor(hl.color) : 'var(--color-accent-light, var(--color-bg-secondary))'
        el.style.boxShadow = '0 0 0 2px var(--color-accent)'
        el.style.color = hl ? highlightTextColor(hl.color) : ''
        el.style.transition = 'background-color .3s ease'
      } else if (hl) {
        el.style.backgroundColor = resolveHighlightColor(hl.color)
        el.style.boxShadow = 'none'
        // Kontrast: dunkle Custom-Farben brauchen hellen Text (WCAG-ish).
        el.style.color = highlightTextColor(hl.color)
        el.style.transition = ''
      } else {
        el.style.backgroundColor = 'transparent'
        el.style.boxShadow = 'none'
        el.style.color = ''
        el.style.transition = ''
      }
    })
  }, [html, selectedVerses, highlights, flashVerses, syncedSet])

  // Leitung mit aktivem „Live teilen“: Kapitel + ausgewählte Verse an alle senden.
  useEffect(() => {
    if (!isLeader || !call.verseSync) return
    const sh = sharedRef.current
    const same = sh.book === book && sh.chapter === chapter
    const base = same ? sh.set : new Set()
    const added = [...selectedVerses].filter(v => !base.has(v))
    const removed = [...base].filter(v => !selectedVerses.has(v))
    if (same && !added.length && !removed.length) return
    const id = setTimeout(() => {
      const verses = [...selectedVerses].sort((x, y) => x - y)
      sharedRef.current = { book, chapter, set: new Set(selectedVerses) }
      publishStudyView({ book, chapter, verses, added, removed })
    }, 150)
    return () => clearTimeout(id)
  }, [isLeader, call.verseSync, book, chapter, selectedVerses])

  function referenceLabel() {
    const nums = Array.from(selectedVerses).sort((a, b) => a - b)
    if (nums.length === 0) return ''
    return formatReferenceLabel({ book, chapter, verseStart: nums[0], verseEnd: nums[nums.length - 1] })
  }

  // `verse` (optional, aus der Verssuche): nach dem Laden zum Vers scrollen + hervorheben
  function goToChapter(nextBook, nextChapter, verse = null) {
    userNavigatedRef.current = true
    setBook(nextBook)
    setChapter(nextChapter)
    setSelectedVerses(new Set())
    setShowBookPicker(false)
    setPendingVerses(verse != null ? { start: verse, end: verse } : null)
    syncPositionToUrl(nextBook, nextChapter, bibleId, verse)
    if (user) saveReadingProgress(user.id, { bibleId, book: nextBook, chapter: nextChapter })
  }

  // Ausgewählte Verse als Bild gestalten (Verskarte)
  function cardProps() {
    const nums = Array.from(selectedVerses).sort((a, b) => a - b)
    const text = nums.length ? verseTextFromContainer(contentRef.current, nums) : ''
    if (!text) return null
    const reference = referenceLabel()
    return {
      text, reference, version: currentVersion?.localized_abbreviation || currentVersion?.abbreviation || '',
      attachment: { bibleId, book, chapter, verseStart: nums[0], verseEnd: nums[nums.length - 1], referenceLabel: reference, verseText: text },
    }
  }
  const createCard = () => { const p = cardProps(); markedRef.current = null; if (p) openEngage('verseCard', p) }

  // Gerade einen Vers markiert und das Fenster geschlossen: Verskarte anbieten
  const markedRef = useRef(null)
  useEffect(() => {
    const card = markedRef.current
    if (selectedVerses.size || !card) return
    markedRef.current = null
    offerPrompt({ id: 'verse', emoji: '🎨', title: t('Schöner Vers!'), text: t('Mach daraus ein Bild zum Teilen.'), cta: t('Karte gestalten'), onAct: () => openEngage('verseCard', card) }, 450)
  }, [selectedVerses]) // eslint-disable-line react-hooks/exhaustive-deps

  // "Als Beitrag teilen": markierte(r) Vers(e) + optionale Notiz als Feed-
  // Post vorschlagen (FeedPostSheet vorausgefüllt geöffnet).
  function handleShareToFeed() {
    const nums = Array.from(selectedVerses).sort((a, b) => a - b)
    if (!nums.length) return
    const vStart = nums[0]
    const vEnd = nums[nums.length - 1]
    const verseText = verseTextFromContainer(contentRef.current, nums)
    const attachment = {
      bibleId, book, chapter, verseStart: vStart, verseEnd: vEnd,
      referenceLabel: referenceLabel(), verseText,
    }
    const body = noteDraft.trim() || uniqueActiveNotes[0]?.note || ''
    setSharePayload({ attachment, body })
  }

  // Kapitel vorlesen, optional ab einem Vers. Der Ton muss direkt im Antippen beginnen, sonst
  // blockiert ihn das iPhone. Bis die Aufnahme geladen ist, läuft deshalb kurz Stille.
  function startListening(verse = null) {
    haptic('light')
    const el = audioRef.current
    if (el && !el.dataset.track) { el.src = SILENCE; el.play().catch(() => {}) }
    setListen(prev => ({ seq: (prev?.seq || 0) + 1, verse }))
    setSelectedVerses(new Set())
  }

  function goPrevChapter() {
    if (chapter > 1) return goToChapter(book, chapter - 1)
    const idx = BIBLE_BOOKS.findIndex(b => b.code === book)
    if (idx > 0) goToChapter(BIBLE_BOOKS[idx - 1].code, BIBLE_BOOKS[idx - 1].chapters)
  }

  function goNextChapter() {
    if (bookInfo && chapter < bookInfo.chapters) return goToChapter(book, chapter + 1)
    const idx = BIBLE_BOOKS.findIndex(b => b.code === book)
    if (idx < 0 || idx >= BIBLE_BOOKS.length - 1) return false // Ende der Bibel
    goToChapter(BIBLE_BOOKS[idx + 1].code, 1)
  }

  const selectedNums = Array.from(selectedVerses).sort((a, b) => a - b)
  const verseStart = selectedNums[0]
  const verseEnd = selectedNums[selectedNums.length - 1]
  const activeNotes = selectedNums.length ? notesFor(verseStart).concat(verseEnd !== verseStart ? notesFor(verseEnd) : []) : []
  const uniqueActiveNotes = [...new Map(activeNotes.map(n => [n.id, n])).values()]
  // Nur abfragen, wenn ein Vers ausgewählt ist - keine unnötigen Requests beim
  // reinen Lesen ohne Marker-Modus.
  const { feedPosts: linkedFeedPosts, prayers: linkedPrayers, creeds: linkedCreeds, loading: referencesLoading } =
    useVerseReferences(book, selectedNums.length ? chapter : null, verseStart, verseEnd)

  const over = node => (embedded ? <div style={{ position: 'fixed', inset: 0, zIndex: 80 }}>{node}</div> : node)
  const iconBtn = { width: 32, height: 32, borderRadius: 16, display: 'flex', alignItems: 'center', justifyContent: 'center', backgroundColor: 'var(--color-bg-secondary)', color: 'var(--color-text-secondary)', flexShrink: 0 }

  return (
    <div
      className={embedded ? '' : 'min-h-screen'}
      style={embedded
        ? { backgroundColor: 'var(--color-bg)', height: '100%', display: 'flex', flexDirection: 'column', position: 'relative', minHeight: 0 }
        : { backgroundColor: 'var(--color-bg)' }}
    >
      {embedded ? (
        /* Fenster-Kopf im Raum: Kapitel, Übersetzung, Meine Verse, Live, Groß, Schließen */
        <div className="flex items-center gap-1.5 px-3 pt-2 pb-2 flex-shrink-0" style={{ borderBottom: '1px solid var(--color-border)' }}>
          <button onClick={goPrevChapter} style={{ color: 'var(--color-text-secondary)' }} aria-label={t('Zurück')}><ChevronLeft size={18} /></button>
          <button
            onClick={() => setShowBookPicker(true)}
            className="flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-xl font-semibold text-sm min-w-0"
            style={{ backgroundColor: 'var(--color-bg-secondary)', color: 'var(--color-text)' }}
          >
            <span className="truncate">{`${bookInfo?.name || book} ${chapter}`}</span> <ChevronDown size={14} className="flex-shrink-0" />
          </button>
          <button onClick={goNextChapter} style={{ color: 'var(--color-text-secondary)' }}><ChevronRight size={18} /></button>
          <button onClick={() => setShowVersionPicker(true)} className="flex items-center gap-0.5 text-xs font-medium px-1" style={{ color: 'var(--color-accent-dark)' }}>
            {currentVersion?.localized_abbreviation || currentVersion?.abbreviation || '…'} <ChevronDown size={11} />
          </button>
          <span className="flex-1" />
          {inStudy && (isLeader ? (
            <button
              onClick={() => setVerseSync(!call.verseSync)}
              className="flex items-center gap-1 px-2 py-1 rounded-full text-xs font-medium whitespace-nowrap flex-shrink-0"
              style={{ backgroundColor: call.verseSync ? 'var(--color-accent)' : 'var(--color-bg-secondary)', color: call.verseSync ? '#000' : 'var(--color-text-secondary)' }}
              title={t('Teilnehmer sehen live genau deine Ansicht: Kapitel und markierte Verse')}
            ><Radio size={12} style={{ color: '#E5484D' }} /> {call.verseSync ? t('Live: an') : t('Live teilen')}</button>
          ) : (
            <button
              onClick={() => setFollow(!call.follow)}
              className="px-2 py-1 rounded-full text-xs font-medium whitespace-nowrap flex-shrink-0"
              style={{ backgroundColor: call.follow ? 'var(--color-accent-light)' : 'var(--color-bg-secondary)', color: 'var(--color-text)' }}
            >{call.follow ? t('Folgen: an') : t('Folgen: aus')}</button>
          ))}
          <button onClick={() => setShowSaved(true)} style={iconBtn} aria-label={t('Meine Verse')}><Bookmark size={15} /></button>
          {onExpand && <button onClick={() => onExpand({ book, chapter, bibleId, verseStart: selectedNums[0] ?? null })} style={iconBtn} aria-label={t('Bibel groß')}><Maximize2 size={15} /></button>}
          {onClose && <button onClick={onClose} style={iconBtn} aria-label={t('Schließen')}><X size={16} /></button>}
        </div>
      ) : (
      <div ref={headerRef} className="sticky z-20 px-4 pt-4 pb-3" style={{ top: 56, backgroundColor: 'var(--color-bg)', borderBottom: '1px solid var(--color-border)' }}>
        <div className="flex items-center justify-between mb-3">
          <h1 className="text-lg font-bold flex items-center gap-2" style={{ color: 'var(--color-text)' }}>
            <BookMarked size={20} style={{ color: 'var(--color-accent-dark)' }} /> {t('Bibel')}
          </h1>
          <YouVersionBadge yv={yv} />
        </div>

        <StudyBanner book={book} chapter={chapter} bibleId={bibleId} />
        <div className="flex items-center justify-between gap-2">
          <button onClick={goPrevChapter} className="p-2 rounded-lg" style={{ color: 'var(--color-text-secondary)' }}>
            <ChevronLeft size={20} />
          </button>

          <button
            onClick={() => setShowBookPicker(true)}
            className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl font-semibold"
            style={{ backgroundColor: 'var(--color-bg-secondary)', color: 'var(--color-text)' }}
          >
            {waitingForPosition ? "…" : `${bookInfo?.name || book} ${chapter}`} <ChevronDown size={16} />
          </button>

          <button onClick={goNextChapter} className="p-2 rounded-lg" style={{ color: 'var(--color-text-secondary)' }}>
            <ChevronRight size={20} />
          </button>
        </div>

        <div className="mt-2 flex items-center justify-between gap-2">
          <button
            onClick={() => setShowVersionPicker(true)}
            className="flex-1 flex items-center gap-1 text-xs font-medium"
            style={{ color: 'var(--color-accent-dark)' }}
          >
            {currentVersion?.localized_abbreviation || currentVersion?.abbreviation || '…'} <ChevronDown size={12} />
          </button>
          {canListen && !listen && (
            <button
              onClick={() => startListening()}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold"
              style={{ backgroundColor: 'var(--color-accent)', color: 'var(--color-on-accent)' }}
            >
              <Headphones size={14} /> {t('Anhören')}
            </button>
          )}
          <span className="flex-1 flex justify-end">
            <button
              onClick={() => setShowSaved(true)}
              className="p-1.5 rounded-lg"
              aria-label={t('Meine Verse')}
              style={{ color: 'var(--color-accent-dark)' }}
            >
              <Bookmark size={18} />
            </button>
          </span>
        </div>
      </div>
      )}

      {/* Content */}
      <div
        className={embedded ? 'px-4 py-3' : 'px-5 py-5'}
        data-no-swipe-back={embedded ? true : undefined}
        style={embedded
          ? { flex: 1, minHeight: 0, overflowY: 'auto', paddingBottom: selectedVerses.size > 0 ? 150 : 16 }
          : { paddingBottom: selectedVerses.size > 0 ? 160 : 'calc(84px + env(safe-area-inset-bottom, 0px))' }}
      >
        {loading && <p style={{ color: 'var(--color-text-tertiary)' }}>{t('Lädt…')}</p>}
        {error && (
          <div className="rounded-xl p-4 text-sm" style={{ backgroundColor: 'var(--color-bg-secondary)', color: 'var(--color-text-secondary)' }}>
            {rateLimited
              ? t('Der Bibeltext macht gerade eine kurze Pause: Unser Bibel-Anbieter (YouVersion) bremst im Moment die Abrufe. Wir laden ihn in ein paar Minuten automatisch neu. Bereits geöffnete Kapitel bleiben verfügbar.')
              : t('Der Bibeltext konnte gerade nicht geladen werden. Bitte prüfe deine Internetverbindung.')}
            <button
              onClick={retryChapter}
              className="block mt-3 px-4 py-2 rounded-full text-sm font-semibold"
              style={{ backgroundColor: 'var(--color-accent)', color: 'var(--color-on-accent)' }}
            >
              {t('Erneut versuchen')}
            </button>
          </div>
        )}

        {!loading && !error && html && (
          // Text stammt aus der eigenen Edge Function (Proxy zu api.youversion.com),
          // nicht aus Nutzereingaben - dangerouslySetInnerHTML ist hier unbedenklich.
          <div
            ref={contentRef}
            className="bible-passage-content"
            onClick={handleContentClick}
            style={{ fontFamily: 'var(--font-ui)', fontSize: embedded ? 16 : 17, lineHeight: embedded ? 1.8 : 1.9, color: 'var(--color-text)' }}
            dangerouslySetInnerHTML={{ __html: html }}
          />
        )}

        {!loading && !error && !html && (
          <p style={{ color: 'var(--color-text-tertiary)' }}>{t('Kein Text gefunden.')}</p>
        )}
      </div>

      {!embedded && <audio ref={audioRef} preload="none" data-oikos-media="1" />}
      {listen && canListen && (
        <Suspense fallback={null}>
          <BibleAudioPlayer
            audioRef={audioRef} contentRef={contentRef} headerRef={headerRef}
            bibleId={bibleId} book={book} chapter={chapter} html={!loading && !error ? html : null}
            language={currentVersion?.language_tag} request={listen} active={active}
            onNext={goNextChapter} onPrev={goPrevChapter} onPickVersion={selectVersion}
            onClose={() => setListen(null)}
          />
        </Suspense>
      )}

      {/* Marker-Aktionsleiste */}
      {selectedVerses.size > 0 && (
        <VerseSheet
          inPanel={embedded}
          book={book}
          chapter={chapter}
          verseStart={verseStart}
          verseEnd={verseEnd}
          bibleId={bibleId}
          favoriteVersionIds={favoriteVersionIds}
          onToggleFavoriteVersion={toggleFavoriteVersion}
          onJumpTo={(r) => goToChapter(r.book, r.chapter, r.verseStart)}
          referenceLabel={referenceLabel()}
          existingHighlight={verseStart != null ? highlightFor(verseStart) : null}
          bookmarked={verseStart != null && verseEnd === verseStart && isBookmarked(verseStart)}
          showBookmark={verseStart != null && verseEnd === verseStart}
          notes={uniqueActiveNotes}
          currentUserId={user?.id}
          noteDraft={noteDraft}
          setNoteDraft={setNoteDraft}
          noteLinks={noteLinks}
          setNoteLinks={setNoteLinks}
          onOpenLinkPicker={() => setShowLinkPicker(true)}
          noteVisibility={noteVisibility}
          setNoteVisibility={setNoteVisibility}
          noteCommunityId={noteCommunityId}
          setNoteCommunityId={setNoteCommunityId}
          noteSiblingIds={noteSiblingIds}
          setNoteSiblingIds={setNoteSiblingIds}
          myCommunities={myCommunities}
          linkedFeedPosts={linkedFeedPosts}
          linkedPrayers={linkedPrayers}
          linkedCreeds={linkedCreeds}
          referencesLoading={referencesLoading}
          savedColors={savedColors}
          recentColors={recentColors}
          isColorSaved={isColorSaved}
          onToggleSaveColor={toggleSaveColor}
          onClose={() => {
            setSelectedVerses(new Set())
            setNoteDraft(''); setNoteLinks([])
            setNoteVisibility('private')
            setNoteCommunityId(null)
            setNoteSiblingIds([])
          }}
          onHighlight={async (color) => {
            const card = cardProps()
            await addHighlight({ verseStart, verseEnd, referenceLabel: referenceLabel(), color, bibleId })
            reloadRecentColors()
            // Kurze Verse eignen sich als Bild; im Live-Bibelstudium nicht ablenken
            markedRef.current = card && !embedded && card.text.length < 260 ? card : null
          }}
          onRemoveHighlight={(id) => removeHighlight(id)}
          onBookmark={() => toggleBookmark({ verse: verseStart, referenceLabel: referenceLabel(), bibleId })}
          onSaveNote={async () => {
            if (!noteDraft.trim()) return
            await addNote({
              verseStart, verseEnd, referenceLabel: referenceLabel(), note: noteDraft.trim(), bibleId,
              visibility: noteVisibility, visibilityCommunityId: noteCommunityId, visibilitySiblingIds: noteSiblingIds,
              linkedVerses: noteLinks,
            })
            setNoteDraft(''); setNoteLinks([])
            setNoteVisibility('private')
            setNoteCommunityId(null)
            setNoteSiblingIds([])
          }}
          onRemoveNote={(id) => removeNote(id)}
          onShareToFeed={handleShareToFeed}
          onCreateCard={createCard}
          onListen={canListen ? () => startListening(verseStart) : undefined}
        />
      )}

      {showLinkPicker && over(
        <div style={{ position: 'fixed', inset: 0, zIndex: 60 }}>
          <VersePickerSheet
            onClose={() => setShowLinkPicker(false)}
            onSelect={(att) => { setNoteLinks(prev => [...prev, att]); setShowLinkPicker(false) }}
          />
        </div>
      )}

      {showSaved && over(
        <SavedVersesSheet
          onClose={() => setShowSaved(false)}
          onOpen={(v) => { setShowSaved(false); if (embedded) { setBook(v.book); setChapter(v.chapter); setSelectedVerses(new Set()); setPendingVerses(v.verseStart != null ? { start: v.verseStart, end: v.verseEnd ?? v.verseStart } : null) } else navigate(buildBibleLink({ ...v, bibleId: v.bibleId || bibleId })) }}
        />
      )}

      {showBookPicker && over(
        <BookChapterPicker
          currentBook={book}
          currentChapter={chapter}
          bibleId={bibleId}
          onSelect={(code, ch, verse) => goToChapter(code, ch, verse)}
          onClose={() => setShowBookPicker(false)}
        />
      )}

      {showVersionPicker && over(
        <VersionPicker
          currentId={bibleId}
          favorites={favoriteVersionIds}
          onToggleFavorite={toggleFavoriteVersion}
          onSelect={selectVersion}
          onClose={() => setShowVersionPicker(false)}
        />
      )}

      {sharePayload && (
        <ShareSheet
          heading={t('Bibelstelle teilen')}
          preview={{ title: sharePayload.attachment.referenceLabel, subtitle: sharePayload.attachment.verseText, emoji: '📖' }}
          url={`${publicOrigin()}${buildBibleLink(sharePayload.attachment)}`}
          text={`📖 ${sharePayload.attachment.referenceLabel}${sharePayload.attachment.verseText ? `\n„${sharePayload.attachment.verseText}“` : ''}`}
          message={() => {
            const att = sharePayload.attachment
            return {
              type: 'bible_verse',
              text: sharePayload.body || null,
              bible_verse_reference: att.referenceLabel,
              bible_verse_text: att.verseText,
              bible_id: att.bibleId != null ? String(att.bibleId) : null,
              bible_book: att.book ?? null,
              bible_chapter: att.chapter ?? null,
              bible_verse_start: att.verseStart ?? null,
              bible_verse_end: att.verseEnd ?? null,
            }
          }}
          feed={{ body: sharePayload.body, category: 'bibelstelle', verse: sharePayload.attachment }}
          design={sharePayload.attachment.verseText ? verseDesign({ text: sharePayload.attachment.verseText, reference: sharePayload.attachment.referenceLabel, version: currentVersion?.localized_abbreviation || currentVersion?.abbreviation || '', url: `${publicOrigin()}${buildBibleLink(sharePayload.attachment)}` }) : undefined}
          onShared={() => { setSelectedVerses(new Set()); setNoteDraft(''); setNoteLinks([]) }}
          onClose={() => setSharePayload(null)}
        />
      )}
    </div>
  )
}

function YouVersionBadge({ yv }) {
  const { t } = useT()
  if (yv.connected === null) return null
  // Verbinden per OAuth-Redirect funktioniert nur im Browser (siehe Auth.jsx)
  if (!yv.connected && isNativeApp) return null
  if (yv.connected) {
    return (
      <span
        className="flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium"
        style={{ backgroundColor: 'var(--color-bg-secondary)', color: 'var(--color-accent-dark)' }}
        title={t('Highlights aus der YouVersion-App werden beim Öffnen eines Kapitels automatisch übernommen')}
      >
        <BookMarked size={12} /> YouVersion ✓
      </span>
    )
  }
  return (
    <button
      onClick={yv.connect}
      disabled={yv.connecting}
      className="flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium"
      style={{ backgroundColor: 'var(--color-accent)', color: 'var(--color-on-accent)' }}
    >
      <BookMarked size={12} /> {yv.connecting ? '…' : t('Mit YouVersion verbinden')}
    </button>
  )
}
