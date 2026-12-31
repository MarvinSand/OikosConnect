import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Mic, PenLine } from 'lucide-react'
import PageHeader from '../components/layout/PageHeader'
import ShareSheet from '../components/feed/ShareSheet'
import PostCard from '../components/feed/PostCard'
import { useFeed } from '../hooks/useFeed'
import { refreshHomeEngagement, useHomeEngagement } from '../hooks/useHomeEngagement'
import { useAuth } from '../hooks/useAuth'
import { questionDay, questionText } from '../lib/dailyQuestion'
import { openEngage } from '../lib/engage'
import { useT } from '../i18n'
import '../components/engage/engage.css'

// Frage des Tages mit allen Antworten (Beiträge mit question_day = heute)
export default function QuestionView() {
  const { t } = useT()
  const { user } = useAuth()
  const navigate = useNavigate()
  const home = useHomeEngagement()
  const q = home?.question
  const { posts, loading, deletePost, reactToPost, toggleRepost, removeBookmark, markBookmarked } = useFeed(`question:${q?.day || questionDay()}`)
  const [sharePost, setSharePost] = useState(null)

  async function remove(id) {
    if (!window.confirm(t('Post wirklich löschen?'))) return
    await deletePost(id)
    refreshHomeEngagement()
  }

  return (
    <div className="min-h-full bg-bg page-col no-q-chip">
      <PageHeader title={t('Frage des Tages')} />
      <div style={{ padding: '14px 16px 18px' }}>
        {q ? (
          <section className="eg-card q-card" style={{ cursor: 'default', padding: '22px 18px 18px' }}>
            <span className="q-emoji" aria-hidden="true">{q.emoji}</span>
            <p className="q-title" style={{ margin: 0, fontSize: 24, position: 'relative' }}>{questionText(q)}</p>
            <div className="q-foot">
              <button type="button" className={`eg-btn press-scale ${q.mine ? 'soft' : ''}`} onClick={() => openEngage('question', { question: q })}>
                <PenLine size={17} /> {q.mine ? t('Noch etwas ergänzen') : t('Antworten')}
              </button>
              <button type="button" className="eg-round press-scale" onClick={() => openEngage('question', { question: q, autoVoice: true })} aria-label={t('Mit Sprachnachricht antworten')}><Mic size={20} /></button>
            </div>
          </section>
        ) : home ? (
          <div style={{ padding: '34px 20px 20px', textAlign: 'center', fontFamily: 'var(--font-ui)' }}>
            <p className="eg-text" style={{ margin: '0 0 14px' }}>{t('Die Frage konnte nicht geladen werden.')}</p>
            <button type="button" className="eg-btn press-scale" onClick={refreshHomeEngagement}>{t('Erneut versuchen')}</button>
          </div>
        ) : <div style={{ height: 170, borderRadius: 22, backgroundColor: 'var(--color-bg-secondary)', animation: 'pulse 1.5s ease-in-out infinite' }} />}
      </div>

      {(q || posts.length > 0) && (
        <h2 className="eg-title" style={{ padding: '0 16px 10px', fontFamily: 'var(--font-ui)', color: 'var(--color-text)' }}>
          {posts.length === 1 ? t('1 Antwort') : t('{n} Antworten', { n: posts.length })}
        </h2>
      )}
      {loading && [0, 1].map(i => <div key={i} style={{ height: 120, margin: '0 16px 12px', borderRadius: 16, backgroundColor: 'var(--color-bg-secondary)', animation: 'pulse 1.5s ease-in-out infinite' }} />)}
      {!loading && q && posts.length === 0 && (
        <p className="eg-text" style={{ padding: '18px 24px 40px', textAlign: 'center', fontFamily: 'var(--font-ui)' }}>{t('Noch hat niemand geantwortet. Mach du den Anfang, dann trauen sich auch andere.')}</p>
      )}
      <div style={{ borderTop: posts.length ? '1px solid var(--color-border)' : 'none' }}>
        {posts.map(post => (
          <PostCard key={post.id} post={post} currentUserId={user?.id} onReact={reactToPost} onDelete={remove} onClick={p => navigate(`/feed/post/${p.id}`)}
            onRepost={toggleRepost} onBookmark={removeBookmark} onBookmarkSaved={markBookmarked} onShare={setSharePost} />
        ))}
      </div>
      {sharePost && <ShareSheet post={sharePost} onClose={() => setSharePost(null)} />}
    </div>
  )
}
