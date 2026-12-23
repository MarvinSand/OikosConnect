import { useSyncExternalStore } from 'react'

// Zustand des Raum-Chats (Anruf/Live-Bibelstudium) außerhalb von CallRoom, damit
// das Pop-up ihn von jeder Seite aus öffnen kann und weiß, ob er schon offen ist.
let state = { roomId: null, open: false, unread: 0 }
const subs = new Set()
const subscribe = f => { subs.add(f); return () => subs.delete(f) }
const get = () => state
function set(next) { state = next; subs.forEach(f => f()) }

export const useCallChat = () => useSyncExternalStore(subscribe, get)
export const getCallChat = get

export function setCallChatOpen(roomId, open) {
  set({ roomId, open, unread: open || state.roomId !== roomId ? 0 : state.unread })
}

export function addCallChatUnread(roomId) {
  if (state.roomId === roomId) set({ ...state, unread: state.unread + 1 })
  else set({ roomId, open: false, unread: 1 })
}

export function resetCallChat() {
  if (state.roomId) set({ roomId: null, open: false, unread: 0 })
}
