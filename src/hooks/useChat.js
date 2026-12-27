import { useState, useEffect, useCallback, useRef } from 'react'
import { supabase } from '../lib/supabase'
import { uploadMedia } from '../lib/media'
import { rememberPeaks } from '../lib/waveform'
import { compressImage } from '../lib/image'
import { useAuth } from './useAuth'

const PAGE_SIZE = 50
const MSG_SELECT = 'id, conversation_id, sender_id, type, text, bible_verse_reference, bible_verse_text, bible_id, bible_book, bible_chapter, bible_verse_start, bible_verse_end, personal_prayer_request_id, prayer_request_id, is_deleted, created_at, reply_to_id, forwarded_from_id, is_pinned, pinned_at, image_path, is_view_once, viewed_at, join_request_id, media_path, media_duration, file_path, file_name, file_size'

async function attachProfiles(messages) {
  if (!messages || messages.length === 0) return messages
  const ids = [...new Set(messages.map(m => m.sender_id).filter(Boolean))]
  if (ids.length === 0) return messages
  const { data: profiles } = await supabase
    .from('profiles')
    .select('id, username, full_name, is_christian, gender, avatar_url')
    .in('id', ids)
  const map = Object.fromEntries((profiles || []).map(p => [p.id, p]))
  return messages.map(m => ({ ...m, profiles: map[m.sender_id] || null }))
}

async function attachReactions(messages) {
  if (!messages || messages.length === 0) return messages
  const ids = messages.map(m => m.id)
  const { data: reactions } = await supabase
    .from('message_reactions')
    .select('id, message_id, user_id, emoji, created_at')
    .in('message_id', ids)
  const map = {}
  ;(reactions || []).forEach(r => {
    if (!map[r.message_id]) map[r.message_id] = []
    map[r.message_id].push(r)
  })
  return messages.map(m => ({ ...m, reactions: map[m.id] || [] }))
}

// Optimistische Nachricht durch die gespeicherte ersetzen – ohne Doppelte.
function replaceTemp(prev, tempId, data) {
  if (prev.some(m => m.id === data.id)) return prev.filter(m => m.id !== tempId)
  return prev.map(m => m.id === tempId ? { ...data, profiles: null, reactions: [] } : m)
}

// Frisch geladene neueste Seite in den angezeigten Verlauf einsetzen.
function mergeLatest(prev, fresh, fullPage) {
  const ids = new Set(fresh.map(m => m.id))
  const since = fresh[0].created_at
  const saved = prev.filter(m => !m._optimistic)
  // Volle Seite ohne Überschneidung = dazwischen fehlt etwas → nur die neue Seite behalten.
  const gap = fullPage && saved.length > 0 && !saved.some(m => ids.has(m.id))
  const older = gap ? [] : saved.filter(m => !ids.has(m.id) && new Date(m.created_at) < new Date(since))
  // Während des Ladens per Realtime eingetroffen
  const newer = saved.filter(m => !ids.has(m.id) && new Date(m.created_at) > new Date(fresh[fresh.length - 1].created_at))
  // Noch nicht bestätigte eigene Nachrichten behalten
  const pending = prev.filter(m => m._optimistic && !fresh.some(f =>
    !m._localUrl && f.sender_id === m.sender_id && f.type === m.type && (f.text ?? null) === (m.text ?? null)
    && new Date(f.created_at) >= new Date(m.created_at) - 5000))
  return [...older, ...fresh, ...newer, ...pending]
}

export function useChat(conversationId) {
  const { user } = useAuth()
  const [messages, setMessages] = useState([])
  const [loading, setLoading] = useState(true)
  const [hasMore, setHasMore] = useState(false)
  const activeRef = useRef(conversationId)

  const markAsRead = useCallback(async () => {
    if (!user || !conversationId || document.hidden) return
    await supabase
      .from('conversation_members')
      .upsert(
        { conversation_id: conversationId, user_id: user.id, last_read_at: new Date().toISOString() },
        { onConflict: 'conversation_id,user_id' }
      )
  }, [conversationId, user?.id])

  const load = useCallback(async () => {
    if (!conversationId || !user) return
    setLoading(true)
    const { data, error } = await supabase
      .from('messages')
      .select(MSG_SELECT)
      .eq('conversation_id', conversationId)
      .order('created_at', { ascending: false })
      .range(0, PAGE_SIZE - 1)

    if (!error && data) {
      const ordered = [...data].reverse()
      const withProfiles = await attachProfiles(ordered)
      const withReactions = await attachReactions(withProfiles)
      setMessages(withReactions)
      setHasMore(data.length === PAGE_SIZE)
    }
    setLoading(false)
    await markAsRead()
  }, [conversationId, user?.id, markAsRead])

  // Holt die neuesten Nachrichten still nach (App war im Hintergrund, Verbindung weg).
  const resync = useCallback(async () => {
    if (!conversationId || !user) return
    const { data, error } = await supabase
      .from('messages')
      .select(MSG_SELECT)
      .eq('conversation_id', conversationId)
      .order('created_at', { ascending: false })
      .range(0, PAGE_SIZE - 1)
    if (error || !data?.length) return
    const fresh = await attachReactions(await attachProfiles([...data].reverse()))
    if (activeRef.current !== conversationId) return
    setMessages(prev => mergeLatest(prev, fresh, data.length === PAGE_SIZE))
    await markAsRead()
  }, [conversationId, user?.id, markAsRead])

  useEffect(() => {
    if (!conversationId || !user) return
    const onVisible = () => { if (!document.hidden) resync() }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', onVisible)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', onVisible)
    }
  }, [conversationId, user?.id, resync])

  useEffect(() => {
    activeRef.current = conversationId
    if (!conversationId || !user) return
    setMessages([])
    load()
  }, [conversationId, user?.id])

  // Realtime subscription
  useEffect(() => {
    if (!conversationId || !user) return

    const channel = supabase
      .channel(`chat-${conversationId}-${Math.random().toString(36).slice(2)}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'messages',
          filter: `conversation_id=eq.${conversationId}`,
        },
        async (payload) => {
          const newMsg = payload.new
          const { data: profile } = await supabase
            .from('profiles')
            .select('id, username, full_name, is_christian, gender, avatar_url')
            .eq('id', newMsg.sender_id)
            .maybeSingle()
          const msgWithProfile = { ...newMsg, profiles: profile || null, reactions: [] }
          setMessages(prev => {
            const exists = prev.find(m => m.id === newMsg.id)
            if (exists) {
              return prev.map(m => m.id === newMsg.id ? { ...msgWithProfile, reactions: m.reactions || [] } : m)
            }
            const tempIdx = prev.findIndex(m =>
              m._optimistic &&
              m.sender_id === newMsg.sender_id &&
              (m.text ?? null) === (newMsg.text ?? null) &&
              m.type === newMsg.type &&
              (m.bible_verse_reference ?? null) === (newMsg.bible_verse_reference ?? null) &&
              !m._localUrl
            )
            if (tempIdx !== -1) {
              const next = [...prev]
              next[tempIdx] = msgWithProfile
              return next
            }
            return [...prev, msgWithProfile]
          })
          await markAsRead()
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'messages',
          filter: `conversation_id=eq.${conversationId}`,
        },
        (payload) => {
          const updated = payload.new
          setMessages(prev => prev.map(m => m.id === updated.id ? { ...m, ...updated } : m))
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'message_reactions',
        },
        (payload) => {
          const { eventType } = payload
          // Beim Löschen schickt der Server wegen RLS nur die id der Reaktion.
          const row = eventType === 'DELETE' ? payload.old : payload.new
          if (!row?.id) return
          setMessages(prev => {
            let changed = false
            const next = prev.map(m => {
              const current = m.reactions || []
              if (eventType === 'DELETE') {
                if (!current.some(r => r.id === row.id)) return m
                changed = true
                return { ...m, reactions: current.filter(r => r.id !== row.id) }
              }
              if (eventType !== 'INSERT' || m.id !== row.message_id || current.some(r => r.id === row.id)) return m
              changed = true
              const rest = current.filter(r => !(String(r.id).startsWith('opt_') && r.user_id === row.user_id && r.emoji === row.emoji))
              return { ...m, reactions: [...rest, row] }
            })
            return changed ? next : prev
          })
        }
      )
      // Auch nach einem Verbindungsabbruch: was in der Lücke kam, nachholen.
      .subscribe(status => { if (status === 'SUBSCRIBED') resync() })

    return () => { supabase.removeChannel(channel) }
  }, [conversationId, user?.id, markAsRead, resync])

  async function loadMore() {
    if (!hasMore || !conversationId) return
    const oldest = messages.find(m => !m._optimistic)
    if (!oldest) return
    const { data, error } = await supabase
      .from('messages')
      .select(MSG_SELECT)
      .eq('conversation_id', conversationId)
      .lt('created_at', oldest.created_at)
      .order('created_at', { ascending: false })
      .limit(PAGE_SIZE)

    if (!error && data) {
      const ordered = [...data].reverse()
      const withProfiles = await attachProfiles(ordered)
      const withReactions = await attachReactions(withProfiles)
      setMessages(prev => [...withReactions.filter(m => !prev.some(p => p.id === m.id)), ...prev])
      setHasMore(data.length === PAGE_SIZE)
    }
  }

  async function sendMessage(text, { replyToId = null } = {}) {
    if (!text.trim() || !user || !conversationId) return
    const tempId = `temp-${Date.now()}`
    const optimistic = {
      id: tempId,
      _optimistic: true,
      conversation_id: conversationId,
      sender_id: user.id,
      type: 'text',
      text: text.trim(),
      is_deleted: false,
      created_at: new Date().toISOString(),
      reply_to_id: replyToId,
      profiles: null,
      reactions: [],
    }
    setMessages(prev => [...prev, optimistic])

    const insertPayload = {
      conversation_id: conversationId,
      sender_id: user.id,
      type: 'text',
      text: text.trim(),
    }
    if (replyToId) insertPayload.reply_to_id = replyToId

    const { data, error } = await supabase
      .from('messages')
      .insert(insertPayload)
      .select(MSG_SELECT)
      .single()

    if (!error && data) {
      setMessages(prev => replaceTemp(prev, tempId, data))
    } else {
      setMessages(prev => prev.filter(m => m.id !== tempId))
    }
  }

  async function sendPrayerRequest(requestId, title, description, isPersonal) {
    if (!user || !conversationId) return
    const insertData = {
      conversation_id: conversationId,
      sender_id: user.id,
      type: 'prayer_request',
      text: title,
      bible_verse_text: description || null,
    }
    if (isPersonal) {
      insertData.personal_prayer_request_id = requestId
    } else {
      insertData.prayer_request_id = requestId
    }
    const { data } = await supabase.from('messages').insert(insertData).select(MSG_SELECT).single()
    if (data) setMessages(prev => prev.some(m => m.id === data.id) ? prev : [...prev, { ...data, profiles: null, reactions: [] }])
  }

  // att = VerseAttachment { bibleId, book, chapter, verseStart, verseEnd, referenceLabel, verseText }
  // caption = optionaler Begleittext (messages.text)
  async function sendBibleVerse(att, caption = '') {
    if (!user || !conversationId || !att) return
    const fields = {
      type: 'bible_verse',
      text: caption.trim() || null,
      bible_verse_reference: att.referenceLabel,
      bible_verse_text: att.verseText,
      bible_id: att.bibleId != null ? String(att.bibleId) : null,
      bible_book: att.book ?? null,
      bible_chapter: att.chapter ?? null,
      bible_verse_start: att.verseStart ?? null,
      bible_verse_end: att.verseEnd ?? null,
    }
    // Optimistisch anzeigen (wie Text-Nachrichten) – sonst erscheint der Vers erst,
    // wenn das Realtime-Event ankommt, und wirkt wie „nicht gesendet".
    const tempId = `temp-${Date.now()}`
    setMessages(prev => [...prev, {
      id: tempId, _optimistic: true, conversation_id: conversationId, sender_id: user.id,
      ...fields, is_deleted: false, created_at: new Date().toISOString(), profiles: null, reactions: [],
    }])
    const { data, error } = await supabase.from('messages')
      .insert({ conversation_id: conversationId, sender_id: user.id, ...fields })
      .select(MSG_SELECT).single()
    if (!error && data) {
      setMessages(prev => replaceTemp(prev, tempId, data))
    } else {
      setMessages(prev => prev.filter(m => m.id !== tempId))
      throw error || new Error('send failed')
    }
  }

  async function deleteMessage(id) {
    const msg = messages.find(m => m.id === id)
    setMessages(prev => prev.map(m => m.id === id ? { ...m, is_deleted: true } : m))
    const { error } = await supabase
      .from('messages')
      .update({ is_deleted: true })
      .eq('id', id)
      .eq('sender_id', user.id)
    if (error || !msg) return
    // Der Server leert die Nachricht, die Datei dazu muss hier weg. Wird sie noch gebraucht
    // (weitergeleitet oder gemeldet), verhindern das die Storage-Regeln.
    const [bucket, path] = msg.image_path ? ['chat-photos', msg.image_path]
      : msg.media_path ? ['media', msg.media_path]
        : msg.file_path ? ['chat-files', msg.file_path] : []
    if (path) { try { await supabase.storage.from(bucket).remove([path]) } catch {} }
  }

  async function updateMessage(id, { text, bible_verse_text }) {
    setMessages(prev => prev.map(m => m.id === id ? { ...m, text, bible_verse_text } : m))
    await supabase
      .from('messages')
      .update({ text, bible_verse_text })
      .eq('id', id)
      .eq('sender_id', user.id)
  }

  async function toggleReaction(messageId, emoji) {
    if (!user) return
    const target = messages.find(m => m.id === messageId)
    const existing = (target?.reactions || []).find(r => r.user_id === user.id && r.emoji === emoji)

    if (existing) {
      setMessages(prev => prev.map(m => m.id === messageId
        ? { ...m, reactions: (m.reactions || []).filter(r => r.id !== existing.id) }
        : m))
      await supabase.from('message_reactions').delete().eq('id', existing.id)
    } else {
      const optimistic = { id: `opt_${Date.now()}`, message_id: messageId, user_id: user.id, emoji, created_at: new Date().toISOString() }
      setMessages(prev => prev.map(m => m.id === messageId
        ? { ...m, reactions: [...(m.reactions || []), optimistic] }
        : m))
      const { data, error } = await supabase
        .from('message_reactions')
        .insert({ message_id: messageId, user_id: user.id, emoji })
        .select()
        .single()
      if (error) {
        setMessages(prev => prev.map(m => m.id === messageId
          ? { ...m, reactions: (m.reactions || []).filter(r => r.id !== optimistic.id) }
          : m))
      } else if (data) {
        setMessages(prev => prev.map(m => m.id === messageId
          ? { ...m, reactions: (m.reactions || []).map(r => r.id === optimistic.id ? data : r) }
          : m))
      }
    }
  }

  async function pinMessage(id) {
    setMessages(prev => prev.map(m => m.id === id ? { ...m, is_pinned: true, pinned_at: new Date().toISOString() } : m))
    await supabase
      .from('messages')
      .update({ is_pinned: true, pinned_at: new Date().toISOString(), pinned_by: user.id })
      .eq('id', id)
  }

  async function unpinMessage(id) {
    setMessages(prev => prev.map(m => m.id === id ? { ...m, is_pinned: false, pinned_at: null } : m))
    await supabase
      .from('messages')
      .update({ is_pinned: false, pinned_at: null, pinned_by: null })
      .eq('id', id)
  }

  // ── Foto senden (optional: einmal ansehen / view-once) ──────────
  async function sendPhoto(file, { viewOnce = true } = {}) {
    if (!file || !user || !conversationId) return { error: new Error('missing') }
    let blob = file
    let contentType = file.type || 'image/jpeg'
    let ext = (file.name?.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg'
    try {
      const compressed = await compressImage(file, 1080, 0.8)
      blob = compressed.blob
      contentType = compressed.contentType
      ext = compressed.ext
    } catch { /* Original hochladen, wenn Kompression scheitert */ }
    const path = `${conversationId}/${user.id}/${Date.now()}.${ext}`
    const { error: upErr } = await supabase.storage
      .from('chat-photos')
      .upload(path, blob, {
        upsert: false,
        contentType,
        // „Einmal ansehen“ nicht im Zwischenspeicher liegen lassen
        cacheControl: viewOnce ? '60' : '31536000',
      })
    if (upErr) return { error: upErr }

    const { data, error } = await supabase
      .from('messages')
      .insert({
        conversation_id: conversationId,
        sender_id: user.id,
        type: 'photo',
        image_path: path,
        is_view_once: !!viewOnce,
      })
      .select(MSG_SELECT)
      .single()

    if (!error && data) {
      setMessages(prev => prev.find(m => m.id === data.id) ? prev : [...prev, { ...data, profiles: null, reactions: [] }])
    }
    return { error }
  }

  // ── Audio-/Videonachricht senden (Audio ≤ 3 Min., Video ≤ 1 Min.) ──
  // Sprachnachrichten erscheinen sofort (Uhr = wird gesendet) und bleiben dabei abspielbar.
  async function sendMedia(blob, kind, duration, { peaks = null } = {}) {
    if (!blob || !user || !conversationId) return { error: new Error('missing') }
    const tempId = `temp-${Date.now()}`
    const localUrl = kind === 'audio' ? URL.createObjectURL(blob) : null
    const drop = () => {
      if (!localUrl) return
      setMessages(prev => prev.filter(m => m.id !== tempId))
      URL.revokeObjectURL(localUrl)
    }
    if (localUrl) {
      setMessages(prev => [...prev, {
        id: tempId, _optimistic: true, _localUrl: localUrl, _peaks: peaks, conversation_id: conversationId, sender_id: user.id,
        type: kind, media_duration: duration, is_deleted: false, created_at: new Date().toISOString(), profiles: null, reactions: [],
      }])
    }
    let up
    try { up = await uploadMedia(blob, user.id, conversationId, kind) } catch (e) { drop(); return { error: e } }
    if (peaks) rememberPeaks(up.url, peaks)
    const { data, error } = await supabase
      .from('messages')
      .insert({ conversation_id: conversationId, sender_id: user.id, type: kind, media_path: up.path, media_duration: duration })
      .select(MSG_SELECT)
      .single()
    if (!error && data) {
      const saved = { ...data, profiles: null, reactions: [] }
      setMessages(prev => prev.some(m => m.id === data.id)
        ? prev.filter(m => m.id !== tempId)
        : prev.some(m => m.id === tempId) ? prev.map(m => m.id === tempId ? saved : m) : [...prev, saved])
      if (localUrl) setTimeout(() => URL.revokeObjectURL(localUrl), 60000)
    } else {
      drop()
      try { await supabase.storage.from('media').remove([up.path]) } catch {}
    }
    return { error }
  }

  // ── Dokument senden (PDF, Office, Text …; max. 20 MB) ──────────
  async function sendFile(file) {
    if (!file || !user || !conversationId) return { error: new Error('missing') }
    if (file.size > 20 * 1024 * 1024) return { error: new Error('too_large') }
    const safe = (file.name || 'datei').replace(/[^\w.\-]+/g, '_').slice(-80)
    const path = `${conversationId}/${user.id}/${Date.now()}-${safe}`
    const { error: upErr } = await supabase.storage.from('chat-files').upload(path, file, { upsert: false, contentType: file.type || 'application/octet-stream', cacheControl: '31536000' })
    if (upErr) return { error: upErr }
    const { data, error } = await supabase
      .from('messages')
      .insert({ conversation_id: conversationId, sender_id: user.id, type: 'file', file_path: path, file_name: file.name || safe, file_size: file.size })
      .select(MSG_SELECT)
      .single()
    if (!error && data) {
      setMessages(prev => prev.find(m => m.id === data.id) ? prev : [...prev, { ...data, profiles: null, reactions: [] }])
    } else if (error) {
      try { await supabase.storage.from('chat-files').remove([path]) } catch {}
    }
    return { error }
  }

  // Öffentliche URL eines Chat-Fotos
  function photoUrl(path) {
    if (!path) return null
    return supabase.storage.from('chat-photos').getPublicUrl(path).data?.publicUrl || null
  }

  // Foto als angesehen markieren: aus Storage löschen + in DB entwerten.
  // Nur sinnvoll beim Empfänger eines view-once Fotos.
  async function markPhotoViewed(msg) {
    if (!msg || msg.viewed_at || !msg.is_view_once) return
    setMessages(prev => prev.map(m => m.id === msg.id
      ? { ...m, viewed_at: new Date().toISOString(), image_path: null }
      : m))
    if (msg.image_path) {
      try { await supabase.storage.from('chat-photos').remove([msg.image_path]) } catch {}
    }
    // SECURITY DEFINER RPC – umgeht die "nur Sender darf ändern"-Restriktion
    try { await supabase.rpc('mark_photo_viewed', { p_message_id: msg.id }) } catch {}
  }

  async function forwardMessage(sourceMsg, targetConversationIds) {
    if (!user || !sourceMsg || !targetConversationIds?.length) return
    const rows = targetConversationIds.map(convId => ({
      conversation_id: convId,
      sender_id: user.id,
      type: sourceMsg.type || 'text',
      text: sourceMsg.text || null,
      bible_verse_reference: sourceMsg.bible_verse_reference || null,
      bible_verse_text: sourceMsg.bible_verse_text || null,
      bible_id: sourceMsg.bible_id || null,
      bible_book: sourceMsg.bible_book || null,
      bible_chapter: sourceMsg.bible_chapter ?? null,
      bible_verse_start: sourceMsg.bible_verse_start ?? null,
      bible_verse_end: sourceMsg.bible_verse_end ?? null,
      media_path: sourceMsg.media_path || null,
      media_duration: sourceMsg.media_duration ?? null,
      file_path: sourceMsg.file_path || null,
      file_name: sourceMsg.file_name || null,
      file_size: sourceMsg.file_size ?? null,
      forwarded_from_id: sourceMsg.id,
    }))
    await supabase.from('messages').insert(rows)
  }

  return {
    messages,
    loading,
    hasMore,
    loadMore,
    sendMessage,
    sendPrayerRequest,
    sendBibleVerse,
    sendPhoto, sendMedia, sendFile,
    photoUrl,
    markPhotoViewed,
    deleteMessage,
    updateMessage,
    markAsRead,
    toggleReaction,
    pinMessage,
    unpinMessage,
    forwardMessage,
  }
}
