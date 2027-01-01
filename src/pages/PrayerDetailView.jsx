import { useState, useEffect, useRef, useMemo, useCallback } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { useGoBack } from '../hooks/useGoBack'
import PageHeader from '../components/layout/PageHeader'
import NotFoundState from '../components/common/NotFoundState'
import { supabase } from '../lib/supabase'
import { loadPrayers } from '../lib/loadPrayers'
import { isOpenPrayer } from '../lib/sharedContent'
import { ancestorsOf, repliesBelow } from '../lib/commentTree'
import { useAuth } from '../hooks/useAuth'
import { usePrayerThread } from '../hooks/usePrayerThread'
import { usePrayerCards } from '../components/prayer/PrayerCardList'
import PrayerNoteRow from '../components/prayer/PrayerNoteRow'
import CommentInput from '../components/prayer/CommentInput'
import CommentCard from '../components/feed/CommentCard'
import CommentThreads from '../components/feed/CommentThreads'
import { useT } from '../i18n'
import { useRefresh } from '../lib/pullRefresh'

const NONE = []

// Ein Gebet mit seinem Gespräch, aufgebaut wie ein Beitrag (FeedPostView):
//   /prayer/:id                 das Gebet, darunter alle Kommentare als Thread
//   /prayer/comment/:commentId  ein Kommentar im Mittelpunkt: darüber das Gebet und
//                               worauf er antwortet, darunter die Antworten auf ihn
export default function PrayerDetailView() {
  const { t } = useT()
  const { id, commentId } = useParams()
  const navigate = useNavigate()
  const goBack = useGoBack('/prayers')
  const { user } = useAuth()
  const [prayer, setPrayer] = useState(null)
  const [loading, setLoading] = useState(true)
  const inputRef = useRef(null)
  const bottomRef = useRef(null)
  const focusRef = useRef(null)

  const load = useCallback(async () => {
    let rows = [{ request_id: id }, { prayer_request_id: id }] // der Link nennt die Tabelle nicht
    if (commentId) {
      const { data, error } = await supabase.from('prayer_notes').select('request_id, prayer_request_id').eq('id', commentId).maybeSingle()
      if (error) { setLoading(false); return }
      rows = data ? [data] : NONE
    }
    try {
      const [found] = await loadPrayers(rows, user?.id)
      setPrayer(found || null)
    } catch { /* nicht erreichbar: bisherigen Stand behalten */ }
    setLoading(false)
  }, [id, commentId, user?.id])

  useEffect(() => { setLoading(true); load() }, [load])
  useRefresh(load)

  const prayers = useMemo(() => (prayer ? [prayer] : NONE), [prayer])
  const cards = usePrayerCards(prayers, { onChanged: load, onDeleted: goBack })
  const notes = prayer ? cards.notesMap[prayer.key] : undefined
  const { comments, toggle, markBookmarked } = usePrayerThread(notes)

  const focus = commentId ? comments.find(c => c.id === commentId) : null
  const above = ancestorsOf(comments, focus)
  const below = commentId ? (focus ? repliesBelow(comments, commentId) : NONE) : comments
  const count = below.length

  // Kommentar-Seite: gleich zum Kommentar springen, der Zusammenhang steht darüber
  const focusId = focus?.id
  useEffect(() => { if (focusId) focusRef.current?.scrollIntoView({ block: 'start' }) }, [focusId])

  if (loading) {
    return (
      <div className="min-h-full bg-bg page-col">
        <PageHeader title={commentId ? t('Kommentar') : t('Gebet')} onBack={goBack} />
        <div className="animate-pulse" style={{ padding: 16 }}>
          <div className="h-32 bg-surface rounded-2xl" />
          <div className="h-16 bg-surface rounded-2xl mt-3" />
        </div>
      </div>
    )
  }
  if (!prayer) {
    return <NotFoundState title={commentId ? t('Kommentar') : t('Gebet')} text={commentId ? t('Kommentar nicht gefunden') : t('Gebet nicht gefunden')} />
  }

  async function send({ text, isPublic, ...extras }) {
    await cards.comment(prayer, text, isPublic, commentId || null, extras)
    setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }), 100)
  }

  async function remove(comment) {
    if (await cards.deleteComment(prayer, comment.note) && comment.id === commentId) goBack()
  }

  const card = (comment, props) => {
    const visible = comment.note.is_public !== false
    return (
      <CommentCard
        comment={comment}
        currentUserId={user?.id}
        onLike={cid => toggle(cid, 'like')}
        onRepost={visible && prayer.isPublic ? cid => toggle(cid, 'repost') : undefined}
        onBookmark={cid => toggle(cid, 'bookmark')}
        onBookmarkSaved={markBookmarked}
        onDelete={() => remove(comment)}
        onUpdate={(c, { text, isPublic, ...extras }) => cards.updateComment(prayer, c.note, text, isPublic, extras)}
        onPrivateReply={c => cards.privateReply(prayer, c.note)}
        onClick={c => navigate(`/prayer/comment/${c.id}`)}
        canShare={visible && isOpenPrayer(prayer)}
        {...props}
      />
    )
  }
  const focusInput = () => inputRef.current?.focus()

  return (
    <div className="min-h-full bg-bg page-col" style={{ paddingBottom: 150 }}>
      <PageHeader title={commentId ? t('Kommentar') : t('Gebet')} onBack={goBack} />

      {cards.render(prayer, commentId ? { threadLineAfter: !!focus } : { focused: true, showLast: true, onComment: focusInput })}
      {!commentId && <div className="feed-card-frame" style={{ padding: '0 16px 14px' }}><PrayerNoteRow prayer={prayer} /></div>}
      {above.map(c => <div key={c.id}>{card(c, { threadLineBefore: true, threadLineAfter: true })}</div>)}
      {focus && <div ref={focusRef} style={{ scrollMarginTop: 64 }}>{card(focus, { focused: true, threadLineBefore: true, onClick: focusInput })}</div>}

      {(!commentId || focus) && (
        <div className="feed-card-frame" style={{ padding: '12px 16px', fontFamily: 'var(--font-ui)', fontSize: 13, fontWeight: 700, color: 'var(--color-text-secondary)' }}>
          {count} {count === 1 ? t('Antwort') : t('Antworten')}
        </div>
      )}
      {count === 0 && (
        <p className="feed-card-frame" style={{ textAlign: 'center', padding: '26px 16px', margin: 0, fontFamily: 'var(--font-ui)', fontSize: 14, color: 'var(--color-text-secondary)' }}>
          {t('Noch keine Antworten. Schreib die erste!')}
        </p>
      )}
      <CommentThreads comments={below} render={card} />
      <div ref={bottomRef} style={{ height: 8, scrollMarginBottom: 150 }} />

      {/* .chat-input-bar: über der Bottom-Nav und der Tastatur */}
      <div className="chat-input-bar" style={{ backgroundColor: 'var(--color-bg)', borderTop: '1px solid var(--color-warm-3)', padding: '10px 16px' }}>
        <CommentInput
          key={commentId || id}
          compact
          inputRef={inputRef}
          hideVisibility={!!commentId || prayer.ownerId === user?.id}
          placeholder={t('Schreib eine Antwort…')}
          onSubmit={send}
        />
      </div>
      {cards.sheets}
    </div>
  )
}
