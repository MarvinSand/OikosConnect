import { useState, useEffect, useRef } from 'react'
import { supabase } from '../lib/supabase'
import { likeState, toggledLike, saveLike } from '../lib/postLikes'
import { useAuth } from './useAuth'
import { readCache, writeCache } from '../lib/swrCache'
import { isRefreshing, useRefresh } from '../lib/pullRefresh'

const POST_SELECT = `
  id, author_id, type, category, title, body, photo_url, media_url, media_type, media_duration,
  bible_reference, bible_verse, bible_id, bible_book, bible_chapter, bible_verse_start, bible_verse_end, bible_verses,
  is_public, visibility_mode,
  visibility_user_ids, excluded_user_ids, view_count, bookmark_count, created_at,
  question_id, question_day, question:question_id(id, emoji, de, en),
  moderation_hidden_at, shared_kind,
  profiles:author_id(id, full_name, username, avatar_url, is_christian)
`

async function attachReactions(rawPosts, currentUserId) {
  if (!rawPosts.length) return rawPosts
  const ids = rawPosts.map(p => p.id)
  const [{ data: reactions }, { data: comments }, { data: reposts }, { data: bookmarks }] = await Promise.all([
    supabase.from('feed_reactions').select('post_id, user_id, type').in('post_id', ids),
    supabase.from('feed_comments').select('post_id').in('post_id', ids),
    supabase.from('feed_reposts').select('post_id, user_id').in('post_id', ids),
    currentUserId ? supabase.from('feed_bookmarks').select('post_id').in('post_id', ids).eq('user_id', currentUserId) : Promise.resolve({ data: [] }),
  ])
  const reactMap = {}
  ;(reactions || []).forEach(r => {
    if (!reactMap[r.post_id]) reactMap[r.post_id] = []
    reactMap[r.post_id].push(r)
  })
  const commentCount = {}
  ;(comments || []).forEach(c => { commentCount[c.post_id] = (commentCount[c.post_id] || 0) + 1 })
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

/**
 * Loads the data shown in the 3 Profil-Tabs (Maps / Posts / Gebete) for any
 * user, applying the existing OIKOS visibility rules:
 *  - Eigenes Profil → alles
 *  - Fremdes Profil → nur was per Sichtbarkeitslogik freigegeben ist
 *
 * Also returns the number of mutual connections (accepted friendships) and
 * the public communities the user belongs to.
 */
export function useProfileTabs(profileUserId, { seed } = {}) {
  const { user } = useAuth()
  const cacheName = `profileTabs2:${profileUserId}`
  // Zuletzt geladener Stand als Startwert (siehe swrCache.js)
  const [initial] = useState(() => (profileUserId ? readCache(user?.id, cacheName) : undefined))
  const [maps, setMaps] = useState(initial?.maps ?? [])
  const [posts, setPosts] = useState(initial?.posts ?? [])
  const [reposts, setReposts] = useState(initial?.reposts ?? [])
  const [prayerRequests, setPrayerRequests] = useState(initial?.prayerRequests ?? [])
  const [connectionsCount, setConnectionsCount] = useState(initial?.connectionsCount ?? 0)
  const [publicCommunities, setPublicCommunities] = useState(initial?.publicCommunities ?? [])
  const [loading, setLoading] = useState(!initial)
  const [bootMeta, setBootMeta] = useState(null)
  // Zu welchem Profil die angezeigten Daten gehören – beim Wechsel von
  // /user/A zu /user/B (gleiche Komponente) darf weder A's Stand unter B
  // gecacht werden noch eine verspätete Antwort für A die Ansicht von B füllen.
  const [dataFor, setDataFor] = useState(initial ? profileUserId : null)
  const latestLoadRef = useRef(null)

  const isOwn = user?.id && profileUserId && user.id === profileUserId

  useEffect(() => {
    if (!user || !profileUserId) return
    if (seed && (seed.maps || seed.posts || seed.prayerRequests || seed.publicCommunities)) {
      applySnapshot({
        connectionsCount: seed.connectionsCount ?? 0,
        publicCommunities: seed.publicCommunities ?? [],
        maps: seed.maps ?? [],
        posts: seed.posts ?? [],
        reposts: seed.reposts ?? [],
        prayerRequests: seed.prayerRequests ?? [],
      }, profileUserId)
      setBootMeta(null)
      return
    }
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, profileUserId, seed])

  // Cache mit jedem Stand (auch nach Likes/Reposts/Löschen) synchron halten,
  // damit beim nächsten Öffnen nichts Veraltetes aufblitzt. Eigenes Profil
  // überlebt den App-Start, fremde Profile nur die Session.
  useEffect(() => {
    if (loading || !user || !profileUserId || dataFor !== profileUserId) return
    writeCache(user.id, cacheName, {
      maps, posts, reposts, prayerRequests: prayerRequests.filter(p => p.source !== 'person' || p.person_id), connectionsCount, publicCommunities,
    }, { persist: !!isOwn })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, dataFor, maps, posts, reposts, prayerRequests, connectionsCount, publicCommunities])

  // Oikos-Gebete brauchen Person/Map-Kontext (und RLS-Sichtbarkeit). Bootstrap-
  // RPCs, Seed und alter Cache liefern ihn nicht → hier einmal nachladen und
  // die 'person'-Einträge ersetzen. Bis dahin werden sie nicht angezeigt.
  useEffect(() => {
    if (!user || !profileUserId || dataFor !== profileUserId) return
    if (!prayerRequests.some(p => p.source === 'person' && !p.person_id)) return
    let alive = true
    supabase.rpc('get_profile_oikos_prayers', { p_target: profileUserId }).then(({ data, error }) => {
      if (!alive || error) return
      const oikos = (data || []).map(r => ({
        id: r.id, title: r.title, description: r.description, category: null,
        is_answered: r.is_answered, is_public: r.is_public, created_at: r.created_at, source: 'person',
        person_id: r.person_id, person_name: r.person_name, map_id: r.map_id, map_name: r.map_name,
      }))
      setPrayerRequests(prev => [...prev.filter(p => p.source !== 'person'), ...oikos]
        .sort((a, b) => new Date(b.created_at) - new Date(a.created_at)))
    })
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataFor, prayerRequests, profileUserId, user?.id])

  // Mit `seed` (eigenes Profil) lädt ProfileView neu und reicht den neuen Stand herein
  useRefresh(() => user && profileUserId && !seed && load())

  async function load() {
    const forId = profileUserId
    latestLoadRef.current = forId
    const cached = readCache(user.id, cacheName)
    if (cached) applySnapshot(cached, forId)
    else if (!isRefreshing()) setLoading(true)

    // 1) Ein Round-Trip über Bootstrap-RPC (weniger Pool-Druck auf Nano).
    //    Bei Fehler → bisheriger Parallel-Pfad als Fallback.
    try {
      if (isOwn) {
        const { data: boot, error: bootErr } = await supabase.rpc('get_my_profile_bootstrap', {
          p_with_stats: false,
        })
        if (!bootErr && boot?.profile) {
          if (latestLoadRef.current !== forId) return
          applySnapshot({
            connectionsCount: boot.connections_count ?? 0,
            publicCommunities: boot.public_communities ?? [],
            maps: boot.maps ?? [],
            posts: boot.posts ?? [],
            reposts: boot.reposts ?? [],
            prayerRequests: boot.prayer_requests ?? [],
          }, forId)
          setBootMeta(null)
          return
        }
      } else {
        const { data: boot, error: bootErr } = await supabase.rpc(
          'get_other_user_profile_bootstrap',
          { p_target: profileUserId },
        )
        if (!bootErr && boot?.profile) {
          if (latestLoadRef.current !== forId) return
          applySnapshot({
            connectionsCount: boot.connections_count ?? 0,
            publicCommunities: boot.public_communities ?? [],
            maps: boot.maps ?? [],
            posts: boot.posts ?? [],
            reposts: boot.reposts ?? [],
            prayerRequests: boot.prayer_requests ?? [],
          }, forId)
          setBootMeta({
            profile: boot.profile,
            friendship: boot.friendship,
            blocked_by_me: !!boot.blocked_by_me,
            blocked_me: !!boot.blocked_me,
            notif_prefs: boot.notif_prefs,
          })
          return
        }
      }
    } catch (err) {
      console.warn('[useProfileTabs] Bootstrap fehlgeschlagen, Fallback:', err)
    }

    // 2) Fallback: sechs Bereiche parallel
    let results
    try {
      results = await Promise.all([
        loadConnectionsCount(),
        loadPublicCommunities(),
        loadVisibleMaps(),
        loadPosts(),
        loadReposts(),
        loadPrayerRequests(),
      ])
    } catch (err) {
      console.error('[useProfileTabs] Laden fehlgeschlagen:', err)
      if (latestLoadRef.current !== forId) return
      if (cached) setLoading(false)
      else applySnapshot({ connectionsCount: 0, publicCommunities: [], maps: [], posts: [], reposts: [], prayerRequests: [] }, forId)
      return
    }
    if (latestLoadRef.current !== forId) return
    const [connectionsCountNext, publicCommunitiesNext, mapsNext, postsNext, repostsNext, prayersNext] = results
    applySnapshot({
      connectionsCount: connectionsCountNext,
      publicCommunities: publicCommunitiesNext,
      maps: mapsNext,
      posts: postsNext,
      reposts: repostsNext,
      prayerRequests: prayersNext,
    }, forId)
    setBootMeta(null)
  }

  function applySnapshot(snap, forId) {
    setDataFor(forId)
    setConnectionsCount(snap.connectionsCount)
    setPublicCommunities(snap.publicCommunities)
    setMaps(snap.maps)
    setPosts(snap.posts)
    setReposts(snap.reposts)
    // Schon bekannte Herkunft behalten, sonst verschwinden Oikos-Gebete beim Aktualisieren kurz
    setPrayerRequests(prev => snap.prayerRequests.map(p => {
      const known = p.source === 'person' && !p.person_id && prev.find(x => x.id === p.id && x.person_id)
      return known ? { ...p, person_id: known.person_id, person_name: known.person_name, map_id: known.map_id, map_name: known.map_name } : p
    }))
    setLoading(false)
  }

  // 1. Connections count (accepted friendships).
  // Use the SECURITY-DEFINER RPC so the count also works on other users'
  // profiles, where the friendships RLS would otherwise expose only the
  // single connection shared with the current user (phase34 migration).
  async function loadConnectionsCount() {
    const { data: conns, error: connError } = await supabase
      .rpc('get_user_connections', { target_id: profileUserId })
    if (!connError) return (conns || []).length
    const { data: fr } = await supabase
      .from('friendships')
      .select('id')
      .or(`requester_id.eq.${profileUserId},addressee_id.eq.${profileUserId}`)
      .eq('status', 'accepted')
    return (fr || []).length
  }

  // 1b. Public communities the user is a member of
  async function loadPublicCommunities() {
    const { data: memberships, error } = await supabase
      .from('community_members')
      .select('communities(id, name, is_public)')
      .eq('user_id', profileUserId)
    if (error) throw error
    return (memberships || [])
      .map(m => m.communities)
      .filter(c => c && c.is_public)
  }

  // 2. Maps for visibility filtering
  async function loadVisibleMaps() {
    const mapsQuery = isOwn
      ? supabase.from('oikos_maps').select('*').eq('user_id', profileUserId).order('created_at')
      : supabase.from('oikos_maps').select('*').eq('user_id', profileUserId).neq('visibility', 'private').order('created_at')
    const { data: mapsRaw, error: mapsError } = await mapsQuery
    if (mapsError) throw mapsError

    // Sichtbarkeit (Geschwister, Community, spezifische Personen) prüft die
    // RLS-Policy "Maps lesen" bereits serverseitig – identisch zum früheren
    // Client-Filter. Der zusätzliche Friendship/Community-Round-Trip entfällt.
    let visibleMaps = (mapsRaw || []).filter(m => isOwn || m.visibility !== 'private')

    if (visibleMaps.length > 0) {
      const mapIds = visibleMaps.map(m => m.id)
      const countMap = {}
      // Nur Zähler statt aller Personen-Zeilen (phase84); Fallback für ältere DB
      const { data: counts, error: countErr } = await supabase
        .rpc('get_map_person_counts', { p_map_ids: mapIds })
      if (!countErr) {
        ;(counts || []).forEach(c => { countMap[c.map_id] = c.person_count })
      } else {
        const { data: peopleCounts } = await supabase
          .from('oikos_people')
          .select('map_id')
          .in('map_id', mapIds)
        ;(peopleCounts || []).forEach(p => { countMap[p.map_id] = (countMap[p.map_id] || 0) + 1 })
      }
      visibleMaps = visibleMaps.map(m => ({ ...m, personCount: countMap[m.id] || 0 }))
    }
    return visibleMaps
  }

  // 3. Posts (RLS handles visibility for non-public posts)
  async function loadPosts() {
    let postsQuery = supabase
      .from('feed_posts')
      .select(POST_SELECT)
      .eq('author_id', profileUserId)
      .order('created_at', { ascending: false })
      .limit(50)
    if (!isOwn) postsQuery = postsQuery.eq('is_public', true)
    const { data: postsData, error } = await postsQuery
    if (error) throw error
    return attachReactions(postsData || [], user.id)
  }

  // 3b. Reposts (Beiträge, die dieser Nutzer geteilt/repostet hat)
  async function loadReposts() {
    // Ein Request statt zwei: die Posts werden direkt eingebettet (FK post_id)
    const { data: repostRows, error } = await supabase
      .from('feed_reposts')
      .select(`post_id, created_at, feed_posts(${POST_SELECT})`)
      .eq('user_id', profileUserId)
      .order('created_at', { ascending: false })
    if (error) throw error
    const repostPostIds = (repostRows || []).map(r => r.post_id)
    if (repostPostIds.length === 0) return []
    const repostedPosts = (repostRows || []).map(r => r.feed_posts).filter(Boolean)
    const withEngagement = await attachReactions(repostedPosts || [], user.id)
    const orderMap = new Map(repostPostIds.map((id, i) => [id, i]))
    withEngagement.sort((a, b) => orderMap.get(a.id) - orderMap.get(b.id))
    return withEngagement
  }

  // 4. Prayer requests (personal + per-person)
  async function loadPrayerRequests() {
    // Eigene Gebete brauchen die komplette Sichtbarkeit: Karte und Bearbeiten-Fenster
    // schreiben sie zurück, ohne sie gilt ein Gebet fälschlich als privat.
    const personalFields = `id, title, description, category, is_answered, visibility, created_at${isOwn ? ', visibility_user_ids, visibility_community_id' : ''}`
    const perPersonFields = `id, title, description, is_answered, is_public, visibility, person_id, created_at${isOwn ? ', visibility_user_ids, visibility_community_ids' : ''}`
    let personalQuery = supabase
      .from('personal_prayer_requests')
      .select(personalFields)
      .eq('owner_id', profileUserId)
    if (!isOwn) personalQuery = personalQuery.neq('visibility', 'private')
    const [personalQ, perPersonQ] = await Promise.all([
      personalQuery.order('created_at', { ascending: false }),
      supabase
        .from('prayer_requests')
        .select(perPersonFields)
        .eq('owner_id', profileUserId)
        .order('created_at', { ascending: false }),
    ])
    if (personalQ.error) throw personalQ.error

    // Oikos-Gebete gehören zu einer Person auf einer Map: Kontext (Person, Map)
    // über die SECURITY-INVOKER-RPC auflösen. Was die RLS dem Betrachter nicht
    // zeigt (Person/Map nicht sichtbar), kommt nicht zurück → Gebet ausblenden.
    const perPersonRows = perPersonQ.data || []
    const personIds = [...new Set(perPersonRows.map(r => r.person_id).filter(Boolean))]
    let personById = {}, mapById = {}
    if (personIds.length > 0) {
      const { data: ctx } = await supabase.rpc('get_prayer_context', {
        p_person_ids: personIds, p_community_ids: [], p_owner_ids: [],
      })
      personById = Object.fromEntries((ctx?.people || []).map(x => [x.id, x]))
      mapById = Object.fromEntries((ctx?.maps || []).map(x => [x.id, x]))
    }
    const perPerson = perPersonRows
      .filter(r => r.person_id && personById[r.person_id] && (isOwn || r.visibility === 'public' || r.is_public))
      .map(r => {
        const person = personById[r.person_id]
        const map = mapById[person.map_id]
        return {
          id: r.id, title: r.title, description: r.description, category: null,
          is_answered: r.is_answered, is_public: r.is_public, created_at: r.created_at, source: 'person',
          visibility: r.visibility, visibility_user_ids: r.visibility_user_ids, visibility_community_ids: r.visibility_community_ids,
          person_id: r.person_id, person_name: person.name, map_id: map?.id || person.map_id, map_name: map?.name || null,
        }
      })
    return [
      ...((personalQ.data || []).map(r => ({ id: r.id, title: r.title, description: r.description, category: r.category, is_answered: r.is_answered, is_public: r.visibility !== 'private', visibility: r.visibility, visibility_user_ids: r.visibility_user_ids, visibility_community_id: r.visibility_community_id, created_at: r.created_at, source: 'personal' }))),
      ...perPerson,
    ].sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
  }

  async function likePost(postId) {
    const before = (posts.find(p => p.id === postId) || reposts.find(p => p.id === postId))?.reactions || []
    const show = reactions => {
      const patch = list => list.map(p => (p.id === postId ? { ...p, reactions } : p))
      setPosts(patch)
      setReposts(patch)
    }
    show(toggledLike(before, postId, user.id))
    if (await saveLike(postId, user.id, !likeState(before, user.id).liked)) show(before)
  }

  async function deletePost(postId) {
    setPosts(prev => prev.filter(p => p.id !== postId))
    setReposts(prev => prev.filter(p => p.id !== postId))
    await supabase.from('feed_posts').delete().eq('id', postId)
  }

  function findPost(postId) {
    return posts.find(p => p.id === postId) || reposts.find(p => p.id === postId)
  }

  function patchPostEverywhere(postId, updater) {
    setPosts(prev => prev.map(p => p.id === postId ? updater(p) : p))
    setReposts(prev => prev.map(p => p.id === postId ? updater(p) : p))
  }

  async function toggleRepost(postId) {
    const post = findPost(postId)
    const mine = post?.reposts?.find(r => r.user_id === user.id)

    patchPostEverywhere(postId, p => ({
      ...p,
      reposts: mine
        ? p.reposts.filter(r => r.user_id !== user.id)
        : [...(p.reposts || []), { post_id: postId, user_id: user.id }],
    }))

    if (isOwn) {
      // Eigenes Profil: Repost-Tab live nachführen (entfernen/hinzufügen)
      if (mine) setReposts(prev => prev.filter(p => p.id !== postId))
      else if (post) setReposts(prev => [{ ...post }, ...prev])
    }

    if (mine) {
      await supabase.from('feed_reposts').delete().eq('post_id', postId).eq('user_id', user.id)
    } else {
      await supabase.from('feed_reposts').insert({ post_id: postId, user_id: user.id })
    }
  }

  async function removeBookmark(postId) {
    patchPostEverywhere(postId, p => ({ ...p, bookmarked: false, bookmark_count: Math.max((p.bookmark_count || 0) - 1, 0) }))
    await supabase.from('feed_bookmarks').delete().eq('post_id', postId).eq('user_id', user.id)
  }

  function markBookmarked(postId) {
    patchPostEverywhere(postId, p => ({ ...p, bookmarked: true, bookmark_count: (p.bookmark_count || 0) + 1 }))
  }

  return {
    maps, posts, reposts, prayerRequests: prayerRequests.filter(p => p.source !== 'person' || p.person_id), connectionsCount, publicCommunities,
    loading, bootMeta, isOwn, reload: load, likePost, deletePost, toggleRepost, removeBookmark, markBookmarked,
  }
}
