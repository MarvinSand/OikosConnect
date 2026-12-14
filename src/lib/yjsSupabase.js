import * as Y from 'yjs'
import { supabase } from './supabase'

// Minimaler Yjs-Provider über Supabase-Realtime-Broadcast (privater Kanal `doc:<id>`,
// Rechte per RLS auf realtime.messages: lesen = Leser, senden = Bearbeiter; phase133).
// Ereignisse: 'u' = Yjs-Update, 'q' = „bitte Zustand senden“ (beim Beitritt).

export function b64enc(u8) {
  let s = ''
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000))
  return btoa(s)
}
export function b64dec(b64) {
  const s = atob(b64)
  const u8 = new Uint8Array(s.length)
  for (let i = 0; i < s.length; i++) u8[i] = s.charCodeAt(i)
  return u8
}

export function connectYSupabase({ docId, ydoc, canEdit, onStatus }) {
  const channel = supabase.channel(`doc:${docId}`, { config: { private: true, broadcast: { self: false } } })

  channel.on('broadcast', { event: 'u' }, ({ payload }) => {
    try { Y.applyUpdate(ydoc, b64dec(payload.d), 'remote') } catch { /* defekte Nachricht ignorieren */ }
  })
  channel.on('broadcast', { event: 'q' }, () => {
    if (canEdit) channel.send({ type: 'broadcast', event: 'u', payload: { d: b64enc(Y.encodeStateAsUpdate(ydoc)) } })
  })

  const onUpdate = (update, origin) => {
    if (origin === 'remote' || !canEdit) return
    channel.send({ type: 'broadcast', event: 'u', payload: { d: b64enc(update) } })
  }
  ydoc.on('update', onUpdate)

  channel.subscribe(status => {
    onStatus?.(status)
    if (status === 'SUBSCRIBED') channel.send({ type: 'broadcast', event: 'q', payload: {} })
  })

  return () => {
    ydoc.off('update', onUpdate)
    supabase.removeChannel(channel)
  }
}
