import { useState, useRef, useEffect } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { Send } from 'lucide-react'
import PageHeader from '../components/layout/PageHeader'
import NotFoundState from '../components/common/NotFoundState'
import { supabase } from '../lib/supabase'
import { useAuth } from '../hooks/useAuth'
import { useToast } from '../context/ToastContext'
import { useCommentThread } from '../hooks/useCommentThread'
import PostCard from '../components/feed/PostCard'
import CommentCard from '../components/feed/CommentCard'
import ShareSheet from '../components/feed/ShareSheet'
import { useT } from '../i18n'
import { useRefresh } from '../lib/pullRefresh'

// Zeigt einen Kommentar als Fokus, wie ein Tweet-Detail bei Twitter:
// scrollt man hoch, sieht man den Ursprungs-Post und die ganze Eltern-Kette
// von Kommentaren darüber. Unter dem fokussierten Kommentar stehen nur
// dessen direkte Antworten, die selbst wieder anklickbar sind.
export default function CommentDetailView() {
  const { t } = useT()
  const { id: commentId } = useParams()
  const navigate = useNavigate()
  const { user } = useAuth()
  const { showToast } = useToast()
  const {
    comment, replies, ancestorPost, ancestorComments, loading, reload,
    toggleLike, toggleRepost, removeBookmark, markBookmarked,
    addReply, deleteReply,
    togglePostLike, togglePostRepost, removePostBookmark, markPostBookmarked, deletePost,
  } = useCommentThread(commentId)

  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [ancestorSharePost, setAncestorSharePost] = useState(null)
  const bottomRef = useRef(null)
  const draftRef = useRef(null)

  useEffect(() => { reload() }, [reload])
  useRefresh(reload)

  async function handleSend() {
    const text = draft.trim()
    if (!text || sending) return
    setSending(true)
    const res = await addReply(text)
    setSending(false)
    if (res) {
      setDraft('')
      setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 100)
    } else {
      showToast(t('Fehler beim Antworten'), 'error')
    }
  }

  async function handleDeleteRoot() {
    if (!comment || !window.confirm(t('Kommentar wirklich löschen?'))) return
    await supabase.from('feed_comments').delete().eq('id', comment.id)
    if (comment.parent_id) navigate(`/feed/comment/${comment.parent_id}`, { replace: true })
    else navigate(`/feed/post/${comment.post_id}`, { replace: true })
  }

  async function handleDeleteReply(replyId) {
    await deleteReply(replyId)
  }

  async function handleDeleteAncestorComment(id) {
    if (!window.confirm(t('Kommentar wirklich löschen?'))) return
    await supabase.from('feed_comments').delete().eq('id', id)
    await reload()
  }

  async function handleDeleteAncestorPost() {
    if (!window.confirm(t('Post wirklich löschen?'))) return
    await deletePost()
    navigate('/friends?tab=feed', { replace: true })
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-bg">
        <div className="px-4 pt-12 space-y-3">
          <div className="h-8 bg-warm-3 rounded w-1/3 mb-6" />
          <div className="h-32 bg-surface rounded-2xl" />
          <div className="h-16 bg-surface rounded-2xl" />
        </div>
      </div>
    )
  }

  if (!comment) {
    return <NotFoundState title={t('Kommentar')} text={t('Kommentar nicht gefunden')} />
  }

  return (
    <div className="min-h-full bg-bg pb-32 page-col">
      <PageHeader title={t('Kommentar')} />

      <div>
        {/* ── Kontext oberhalb: Ursprungs-Post + Eltern-Kommentare (wie bei Twitter beim Hochscrollen) ── */}
        {ancestorPost && (
          <PostCard
            post={ancestorPost}
            currentUserId={user?.id}
            onLike={togglePostLike}
            onDelete={handleDeleteAncestorPost}
            onClick={p => navigate(`/feed/post/${p.id}`)}
            onRepost={togglePostRepost}
            onBookmark={removePostBookmark}
            onBookmarkSaved={markPostBookmarked}
            onShare={setAncestorSharePost}
            threadLineAfter
          />
        )}

        {ancestorComments.map(ancestor => (
          <CommentCard
            key={ancestor.id}
            comment={ancestor}
            currentUserId={user?.id}
            onLike={toggleLike}
            onRepost={toggleRepost}
            onBookmark={removeBookmark}
            onBookmarkSaved={markBookmarked}
            onDelete={handleDeleteAncestorComment}
            onClick={c => navigate(`/feed/comment/${c.id}`)}
            threadLineBefore
            threadLineAfter
          />
        ))}

        {/* ── Fokussierter Kommentar – volle Breite, Linie läuft von oben hinein ── */}
        <CommentCard
          comment={comment}
          currentUserId={user?.id}
          onLike={toggleLike}
          onRepost={toggleRepost}
          onBookmark={removeBookmark}
          onBookmarkSaved={markBookmarked}
          onDelete={handleDeleteRoot}
          onClick={() => draftRef.current?.focus()}
          focused
          threadLineBefore={!!ancestorPost}
        />

        {/* ── Abschnittsüberschrift für die Antworten ── */}
        <div className="feed-card-frame" style={{
          padding: '12px 16px',
          borderBottom: '1px solid var(--color-warm-3)',
        }}>
          <span style={{ fontFamily: 'var(--font-ui)', fontSize: 12, color: 'var(--color-text-muted)', fontWeight: 700, letterSpacing: 0.2 }}>
            {replies.length} {replies.length === 1 ? t('Antwort') : t('Antworten')}
          </span>
        </div>

        {/* ── Antworten ── */}
        {replies.length === 0 && (
          <div className="feed-card-frame" style={{
            textAlign: 'center', padding: '24px 16px',
            borderBottom: '1px solid var(--color-warm-3)',
          }}>
            <p style={{ fontFamily: 'var(--font-ui)', fontSize: 13, color: 'var(--color-text-light)', margin: 0 }}>{t('Noch keine Antworten. Schreib die erste!')}</p>
          </div>
        )}

        {replies.map(reply => (
          <CommentCard
            key={reply.id}
            comment={reply}
            currentUserId={user?.id}
            onLike={toggleLike}
            onRepost={toggleRepost}
            onBookmark={removeBookmark}
            onBookmarkSaved={markBookmarked}
            onDelete={handleDeleteReply}
            onClick={c => navigate(`/feed/comment/${c.id}`)}
          />
        ))}

        <div ref={bottomRef} style={{ height: 8 }} />
      </div>

      {/* ── Sticky Antwort-Eingabe ── */}
      {/* .chat-input-bar: sitzt über der Bottom-Nav (lag sonst dahinter) und über der Tastatur */}
      <div className="chat-input-bar" style={{ backgroundColor: 'var(--color-bg)', borderTop: '1px solid var(--color-warm-3)', padding: '10px 16px' }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
          <textarea
            ref={draftRef}
            value={draft}
            onChange={e => setDraft(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend() } }}
            placeholder={t('Antworten…')}
            rows={1}
            style={{ flex: 1, padding: '10px 14px', borderRadius: 20, border: '1.5px solid transparent', backgroundColor: 'var(--color-bg-secondary)', fontFamily: 'var(--font-ui)', fontSize: 15, color: 'var(--color-text)', resize: 'none', outline: 'none', lineHeight: 1.4 }}
          />
          <button
            onClick={handleSend}
            disabled={!draft.trim() || sending}
            style={{ width: 40, height: 40, borderRadius: '50%', border: 'none', backgroundColor: draft.trim() ? 'var(--color-accent)' : 'var(--color-bg-secondary)', color: draft.trim() ? 'var(--color-on-accent)' : 'var(--color-text-tertiary)', cursor: draft.trim() ? 'pointer' : 'not-allowed', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, transition: 'background-color 0.2s' }}
          >
            <Send size={16} />
          </button>
        </div>
      </div>

      {ancestorSharePost && (
        <ShareSheet post={ancestorSharePost} onClose={() => setAncestorSharePost(null)} />
      )}
    </div>
  )
}
