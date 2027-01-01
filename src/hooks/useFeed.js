import { useState, useEffect, useCallback, useRef } from 'react'
import { supabase } from '../lib/supabase'
import { likeState, toggledLike, saveLike } from '../lib/postLikes'
import { useAuth } from './useAuth'
import { uploadMedia } from '../lib/media'
import { compressImage } from '../lib/image'
import { verseFieldsFromAttachment, verseFieldsFromAttachments } from '../lib/bibleLink'
import { readCache, writeCache } from '../lib/swrCache'
import { sharedColumns } from '../lib/sharedContent'
import { isRefreshing, useRefresh } from '../lib/pullRefresh'

const PAGE_SIZE = 20

export const POST_SELECT = `
  id, author_id, type, category, title, body, photo_url, media_url, media_type, media_duration,
  bible_reference, bible_verse, bible_id, bible_book, bible_chapter, bible_verse_start, bible_verse_end, bible_verses,
  is_public, visibility_mode,
  visibility_user_ids, excluded_user_ids, view_count, bookmark_count, created_at, updated_at, moderation_hidden_at, shared_kind,
  question_id, question_day, question:question_id(id, emoji, de, en),
  profiles:author_id(id, full_name, username, avatar_url, is_christian)
`

// Beiträge, die außerhalb des Feeds entstehen (Frage des Tages, Zeugnis, Verskarte):
// createFeedPost meldet sie, ein offener Feed stellt sie sofort oben ein.
export const POST_CREATED_EVENT = 'oikos:post-created'


// Kategorie-Filter → category-Wert (null = alle)
const FILTER_CATEGORY = { bibelstelle: 'bibelstelle', zeugnis: 'zeugnis', frage: 'frage', meilenstein: 'meilenstein', ermutigung: 'ermutigung', gebet: 'gebet', sonstiges: 'sonstiges' }

// Eine Feed-Seite in EINEM Request (get_feed_page, phase88) – bei Last kostet
// jeder zusätzliche Round-Trip mehrere Sekunden. Fehlt die Funktion (Migration
// noch nicht eingespielt) oder schlägt sie fehl, greift der alte Weg.
async function fetchFeedPageViaRpc(filter, from) {
  if (filter.startsWith('question:')) return null // Antworten auf eine Tagesfrage: direkter Weg
  const { data, error } = await supabase.rpc('get_feed_page', {
    p_category: FILTER_CATEGORY[filter] ?? null,
    p_offset: from,
    p_limit: PAGE_SIZE,
  })
  if (error || !Array.isArray(data)) return null
  return data
}

// Erste Feed-Seite im Hintergrund vorladen, damit der Feed-Tab beim ersten
// Öffnen nicht erst Skelette zeigt (siehe App.jsx).
export async function prefetchFeed(userId, filter = 'all') {
  const cacheName = `feed:${filter}`
  if (!userId || readCache(userId, cacheName) !== undefined) return
  try {
    const rows = await fetchFeedPageViaRpc(filter, 0)
    if (rows) writeCache(userId, cacheName, rows)
  } catch { /* nur Optimierung */ }
}

export function useFeed(filter = 'all') {
  const { user } = useAuth()
  // Letzte erste Seite je Filter sofort zeigen (siehe swrCache.js), still aktualisieren
  const cacheName = `feed:${filter}`
  const [posts, setPosts] = useState(() => readCache(user?.id, cacheName) ?? [])
  const [loading, setLoading] = useState(() => readCache(user?.id, cacheName) === undefined)
  const [hasMore, setHasMore] = useState(true)
  const [offset, setOffset] = useState(0)
  // Eine späte Antwort für den alten Filter darf die neue Liste nicht überschreiben
  const filterRef = useRef(filter)
  filterRef.current = filter
  const loadingMoreRef = useRef(false)
  const runRef = useRef(0) // neue erste Seite = alles, was vorher angefragt wurde, verfällt

  const buildQuery = useCallback((from = 0) => {
    let q = supabase
      .from('feed_posts')
      .select(POST_SELECT)
      .order('created_at', { ascending: false })
      .range(from, from + PAGE_SIZE - 1)

    if (FILTER_CATEGORY[filter]) q = q.eq('category', FILTER_CATEGORY[filter])
    else if (filter.startsWith('question:')) q = q.eq('question_day', filter.slice(9))

    return q
  }, [filter])

  const loadPosts = useCallback(async () => {
    if (!user) return
    const run = ++runRef.current
    // Zum Aktualisieren gezogen: Die Liste bleibt stehen, bis die neue da ist
    if (!isRefreshing()) {
      const cached = readCache(user.id, cacheName)
      if (cached !== undefined) {
        setPosts(cached)
        setLoading(false)
      } else {
        setPosts([])
        setLoading(true)
      }
      setOffset(0)
      setHasMore(true)
    }
    let done = false
    const stale = () => filterRef.current !== filter || runRef.current !== run
    try {
      const viaRpc = await fetchFeedPageViaRpc(filter, 0)
      if (stale()) return
      if (viaRpc) {
        done = true; runRef.current++
        setPosts(viaRpc)
        setOffset(0)
        setHasMore(viaRpc.length === PAGE_SIZE)
        writeCache(user.id, cacheName, viaRpc)
      } else {
        const { data, error } = await buildQuery(0)
        // Fehler: gecachten Stand behalten statt ihn zu leeren
        if (!error) {
          const withReactions = await attachReactions(data || [])
          if (stale()) return
          done = true; runRef.current++
          setPosts(withReactions)
          setOffset(0)
          setHasMore((data || []).length === PAGE_SIZE)
          writeCache(user.id, cacheName, withReactions)
        }
      }
    } catch {
      /* Netzwerkfehler: bisherigen Stand behalten */
    } finally {
      if (done || !stale()) setLoading(false)
    }
  }, [user?.id, buildQuery, cacheName, filter])

  useEffect(() => { loadPosts() }, [loadPosts])
  useRefresh(loadPosts)

  useEffect(() => {
    const fits = p => filter === 'all' || (filter.startsWith('question:') ? p.question_day === filter.slice(9) : p.category === filter)
    const add = e => { if (fits(e.detail)) setPosts(prev => (prev.some(p => p.id === e.detail.id) ? prev : [e.detail, ...prev])) }
    window.addEventListener(POST_CREATED_EVENT, add)
    return () => window.removeEventListener(POST_CREATED_EVENT, add)
  }, [filter])

  async function attachReactions(rawPosts) {
    if (!rawPosts.length) return rawPosts
    const ids = rawPosts.map(p => p.id)
    const [{ data: reactions }, { data: comments }, { data: reposts }, { data: bookmarks }] = await Promise.all([
      supabase.from('feed_reactions').select('post_id, user_id, type').in('post_id', ids),
      supabase.from('feed_comments').select('post_id').in('post_id', ids),
      supabase.from('feed_reposts').select('post_id, user_id').in('post_id', ids),
      user ? supabase.from('feed_bookmarks').select('post_id').in('post_id', ids).eq('user_id', user.id) : Promise.resolve({ data: [] }),
    ])

    const reactMap = {}
    ;(reactions || []).forEach(r => {
      if (!reactMap[r.post_id]) reactMap[r.post_id] = []
      reactMap[r.post_id].push(r)
    })
    const commentCount = {}
    ;(comments || []).forEach(c => {
      commentCount[c.post_id] = (commentCount[c.post_id] || 0) + 1
    })
    const repostMap = {}
    ;(reposts || []).forEach(r => {
      if (!repostMap[r.post_id]) repostMap[r.post_id] = []
      repostMap[r.post_id].push(r)
    })
    const bookmarkedSet = new Set((bookmarks || []).map(b => b.post_id))

    return rawPosts.map(p => ({
      ...p,
      reactions: reactMap[p.id] || [],
      commentCount: commentCount[p.id] || 0,
      reposts: repostMap[p.id] || [],
      bookmarked: bookmarkedSet.has(p.id),
    }))
  }

  async function loadMore() {
    if (!hasMore || loading || loadingMoreRef.current) return
    loadingMoreRef.current = true
    const run = runRef.current
    const nextOffset = offset + PAGE_SIZE
    try {
      let page = await fetchFeedPageViaRpc(filter, nextOffset)
      if (!page) {
        const { data } = await buildQuery(nextOffset)
        page = data && await attachReactions(data)
      }
      if (filterRef.current !== filter || runRef.current !== run) return
      if (!page) { setHasMore(false); return } // Fehler: nicht endlos neu versuchen
      // Kam inzwischen ein Beitrag dazu, rutscht die Seite um eins: schon Bekanntes auslassen
      setPosts(prev => { const known = new Set(prev.map(p => p.id)); return [...prev, ...page.filter(p => !known.has(p.id))] })
      setHasMore(page.length === PAGE_SIZE)
      setOffset(nextOffset)
    } catch {
      if (filterRef.current === filter) setHasMore(false)
    } finally {
      loadingMoreRef.current = false
    }
  }

  /**
   * createPost - dünner Wrapper um die eigenständige createFeedPost() (siehe
   * unten), damit auch Seiten ohne den vollen useFeed('all')-Hook (z.B. "Als
   * Beitrag teilen" aus der Bibel) einen Post anlegen können, ohne dessen
   * Neben-Queries (Reaktionen/Kommentare/Reposts/Bookmarks) mitzuladen.
   */
  async function createPost(args) {
    return createFeedPost(user.id, args) // erscheint über POST_CREATED_EVENT
  }

  async function deletePost(postId) {
    setPosts(prev => prev.filter(p => p.id !== postId))
    await supabase.from('feed_posts').delete().eq('id', postId)
  }

  async function likePost(postId) {
    const before = posts.find(p => p.id === postId)?.reactions || []
    const show = reactions => setPosts(prev => prev.map(p => (p.id === postId ? { ...p, reactions } : p)))
    show(toggledLike(before, postId, user.id))
    // Nicht gespeichert: Anzeige zurücknehmen
    if (await saveLike(postId, user.id, !likeState(before, user.id).liked)) show(before)
  }

  async function toggleRepost(postId) {
    const post = posts.find(p => p.id === postId)
    const mine = post?.reposts?.find(r => r.user_id === user.id)

    setPosts(prev => prev.map(p => {
      if (p.id !== postId) return p
      const reposts = mine
        ? p.reposts.filter(r => r.user_id !== user.id)
        : [...(p.reposts || []), { post_id: postId, user_id: user.id }]
      return { ...p, reposts }
    }))

    if (mine) {
      await supabase.from('feed_reposts').delete().eq('post_id', postId).eq('user_id', user.id)
    } else {
      await supabase.from('feed_reposts').insert({ post_id: postId, user_id: user.id })
    }
  }

  // Entfernt einen Bookmark (das Speichern selbst läuft über SavePostSheet,
  // das eine Kategorie abfragt und danach markBookmarked lokal aktualisiert).
  async function removeBookmark(postId) {
    setPosts(prev => prev.map(p => p.id === postId ? { ...p, bookmarked: false, bookmark_count: Math.max((p.bookmark_count || 0) - 1, 0) } : p))
    await supabase.from('feed_bookmarks').delete().eq('post_id', postId).eq('user_id', user.id)
  }

  function markBookmarked(postId) {
    setPosts(prev => prev.map(p => p.id === postId ? { ...p, bookmarked: true, bookmark_count: (p.bookmark_count || 0) + 1 } : p))
  }

  async function incrementView(postId) {
    await supabase.rpc('increment_feed_post_view', { p_post_id: postId })
  }

  async function commentOnPost(postId, body, parentId = null) {
    const { data, error } = await supabase
      .from('feed_comments')
      .insert({ post_id: postId, author_id: user.id, body, parent_id: parentId || null })
      .select('id, post_id, parent_id, author_id, body, created_at, moderation_hidden_at, profiles:author_id(id, full_name, username, avatar_url)')
      .single()
    if (!error) {
      setPosts(prev => prev.map(p =>
        p.id === postId ? { ...p, commentCount: (p.commentCount || 0) + 1 } : p
      ))
    }
    return error ? null : data
  }

  return {
    posts,
    loading,
    loadMore,
    hasMore,
    createPost,
    deletePost,
    likePost,
    toggleRepost,
    removeBookmark,
    markBookmarked,
    incrementView,
    commentOnPost,
    reload: loadPosts,
  }
}

/**
 * createFeedPost - eigenständig (kein Hook), damit sie auch außerhalb von
 * useFeed() aufgerufen werden kann (z.B. "Als Beitrag teilen" aus der Bibel).
 *   userId: auth user id
 *   body, category (required)
 *   visibilityMode: 'public' | 'siblings' | 'communities' | 'specific_include'
 *   communityIds: array (used when visibilityMode = 'communities')
 *   visibilityUserIds: array (used when visibilityMode = 'specific_include')
 *   excludedUserIds: array (always applied for filtering)
 *   photoFile: optional File object → uploaded to feed-photos bucket
 *   bibleVerses: optional VerseAttachment[] (mehrere Stellen, Vorrang vor bibleVerseRef)
 *   bibleVerseRef: optional VerseAttachment (aus src/lib/bibleLink.js) - hat
 *     Vorrang vor den alten bibleReference/bibleVerse-Freitextparametern.
 */
export async function createFeedPost(userId, {
  body,
  title = null,
  category,
  visibilityMode = 'public',
  communityIds = [],
  visibilityUserIds = [],
  excludedUserIds = [],
  photoFile = null,
  mediaDraft = null, // { blob, kind: 'audio'|'video', duration }
  bibleReference = null,
  bibleVerse = null,
  bibleVerseRef = null,
  bibleVerses = null,
  question = null, // Frage des Tages: { id, day }
  shared = null, // geteiltes Gebet / geteilter Beitrag (lib/sharedContent), nur als Verweis
}) {
  // Step 1: optional photo upload to Supabase Storage
  let photo_url = null
  if (photoFile) {
    try {
      photo_url = await uploadPhoto(photoFile, userId)
    } catch (err) {
      // Nicht still ohne Foto posten – der Aufrufer zeigt „Fehler beim
      // Posten", der Entwurf bleibt erhalten und kann erneut gesendet werden.
      console.error('Photo upload failed', err)
      return null
    }
  }

  let mediaFields = {}
  if (mediaDraft) {
    try {
      const up = await uploadMedia(mediaDraft.blob, userId, 'feed', mediaDraft.kind)
      mediaFields = { media_url: up.url, media_type: mediaDraft.kind, media_duration: mediaDraft.duration }
    } catch (err) {
      console.error('Media upload failed', err)
      return null
    }
  }

  // Map category → legacy `type` for backwards compatibility with PostCard rendering
  const legacyType = ({
    bibelstelle: 'bible',
    zeugnis:     'testimony',
    frage:       'question',
    meilenstein: 'text',
    ermutigung:  'text',
    sonstiges:   'text',
  })[category] || 'text'

  const verseFields = bibleVerses?.length
    ? verseFieldsFromAttachments(bibleVerses)
    : bibleVerseRef
    ? verseFieldsFromAttachment(bibleVerseRef)
    : { bible_reference: bibleReference, bible_verse: bibleVerse }

  const insertPayload = {
    author_id: userId,
    type: photo_url ? 'photo' : legacyType,
    category,
    title: title || null,
    body,
    photo_url,
    ...mediaFields,
    ...verseFields,
    is_public: visibilityMode === 'public', // for legacy RLS fallback
    visibility_mode: visibilityMode,
    visibility_user_ids: visibilityMode === 'specific_include' ? visibilityUserIds : [],
    excluded_user_ids: excludedUserIds,
    ...(question ? { question_id: question.id, question_day: question.day } : {}),
    ...sharedColumns(shared),
  }

  const { data, error } = await supabase
    .from('feed_posts')
    .insert(insertPayload)
    .select(POST_SELECT)
    .single()

  if (error) {
    console.error('Post insert failed', error)
    return null
  }

  if (visibilityMode === 'communities' && communityIds.length > 0) {
    await supabase
      .from('feed_post_communities')
      .insert(communityIds.map(cid => ({ post_id: data.id, community_id: cid })))
  }

  const post = { ...data, reactions: [], reposts: [], commentCount: 0, ...(shared ? { shared } : {}) }
  window.dispatchEvent(new CustomEvent(POST_CREATED_EVENT, { detail: post }))
  return post
}

// ─── Photo upload helper ──────────────────────────────────────
async function uploadPhoto(file, userId) {
  const { blob, contentType, ext } = await compressImage(file, 1080, 0.8)
  const path = `${userId}/${Date.now()}.${ext}`
  const { error } = await supabase.storage
    .from('feed-photos')
    .upload(path, blob, {
      contentType,
      upsert: false,
      cacheControl: '31536000',
    })
  if (error) throw error
  const { data } = supabase.storage.from('feed-photos').getPublicUrl(path)
  return data.publicUrl
}
