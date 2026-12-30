import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import { KIND_OIKOS } from './prayerModel'

// Geteilte Inhalte im Feed (phase159): Ein Beitrag verweist auf ein Gebetsanliegen oder einen
// anderen Beitrag (shared_kind + shared_*_id). Der Text wird nie kopiert, die RLS des Originals
// entscheidet, wer es sieht. Ohne Zugriff (oder gelöscht) ist `shared` null → Platzhalter.
//
// Form von `shared` (auch aus _shared_content in der Datenbank):
//   { kind: 'prayer'|'oikos_prayer'|'post', id, title, description|body, author, created_at, … }

const COLUMN = { prayer: 'shared_prayer_id', oikos_prayer: 'shared_oikos_prayer_id', post: 'shared_post_id' }
export const isPrayerKind = kind => kind === 'prayer' || kind === 'oikos_prayer'

// Beitrag ohne eigenen Text: body darf nicht leer sein und ältere App-Versionen kennen die Karte
// nicht. Deshalb steht dort ein fester Satz, den die Karte wieder ausblendet.
const AUTO_BODY = { prayer: '🙏 Gebetsanliegen geteilt', oikos_prayer: '🙏 Gebetsanliegen geteilt', post: '🔁 Beitrag geteilt' }
export const autoBody = kind => AUTO_BODY[kind] || ''
export const isAutoBody = body => Object.values(AUTO_BODY).includes((body || '').trim())

export const sharedColumns = shared => (shared ? { shared_kind: shared.kind, [COLUMN[shared.kind]]: shared.id } : {})
export const sharedPath = shared => (shared.kind === 'post' ? `/feed/post/${shared.id}` : `/prayer/${shared.id}`)

// Für alle sichtbar? Oikos-Anliegen nutzen is_public, Feed-Anliegen visibility.
export const isOpenPrayer = p => (p?.kind === KIND_OIKOS ? p.raw?.is_public === true : p?.visibility === 'public')

export function sharedFromPrayer(p) {
  return {
    kind: p.kind === KIND_OIKOS ? 'oikos_prayer' : 'prayer', id: p.id, title: p.title, description: p.description, category: p.category,
    visibility: isOpenPrayer(p) ? 'public' : p.visibility, is_answered: p.isAnswered, created_at: p.createdAt, author: p.author,
  }
}
export function sharedFromPost(p) {
  return {
    kind: 'post', id: p.id, title: p.title, body: p.body, category: p.category, photo_url: p.photo_url, media_type: p.media_type,
    bible_reference: p.bible_reference, created_at: p.created_at, author: p.profiles,
  }
}

// Nachladen für Listen, die den geteilten Inhalt nicht mitbringen: alle Karten eines Renders in einer Abfrage.
const cache = new Map() // Beitrag → { kind, shared } | null
let queue = new Map()
function load(postId) {
  if (cache.has(postId)) return Promise.resolve(cache.get(postId))
  if (!queue.has(postId)) {
    if (!queue.size) setTimeout(flush, 20)
    let done
    const promise = new Promise(resolve => { done = resolve })
    queue.set(postId, { promise, done })
  }
  return queue.get(postId).promise
}
async function flush() {
  const batch = queue
  queue = new Map()
  const ids = [...batch.keys()]
  for (let i = 0; i < ids.length; i += 100) {
    const part = ids.slice(i, i + 100)
    const { data, error } = await supabase.rpc('get_shared_content', { p_posts: part }).then(r => r, e => ({ error: e }))
    part.forEach(id => {
      const value = data?.[id] || null
      if (!error) cache.set(id, value)
      batch.get(id).done(value)
    })
  }
}

// → undefined (nichts geteilt / lädt noch), sonst { kind, shared }
export function useSharedContent(post) {
  // shared_kind fehlt nur bei Quellen, die das Feld nicht kennen (Profil, ältere Zwischenspeicher)
  const known = !!post && (post.shared_kind === null || 'shared' in post)
  const direct = known && post.shared_kind ? { kind: post.shared_kind, shared: post.shared } : undefined
  const id = post && !known ? post.id : null
  const [loaded, setLoaded] = useState(() => (id && cache.get(id)) || undefined)
  useEffect(() => {
    if (!id) return
    let off = false
    load(id).then(v => { if (!off) setLoaded(v || undefined) })
    return () => { off = true }
  }, [id])
  return direct || (id ? loaded : undefined)
}
