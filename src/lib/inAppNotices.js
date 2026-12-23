import { useSyncExternalStore } from 'react'

// Pop-ups bei geöffneter App (Anzeige: components/common/InAppNotices.jsx).
// Ein Eintrag je `key`: weitere Nachrichten desselben Chats ersetzen das
// vorhandene Pop-up und zählen hoch, statt den Bildschirm zu füllen.
const MAX_VISIBLE = 3

let notices = [] // { key, kind: 'notification'|'call-chat', count, rev, ... }
let rev = 0
const subs = new Set()
const subscribe = f => { subs.add(f); return () => subs.delete(f) }
function set(next) { notices = next; subs.forEach(f => f()) }

export const useInAppNotices = () => useSyncExternalStore(subscribe, () => notices)

export function showNotice(notice) {
  const prev = notices.find(n => n.key === notice.key)
  const next = { ...notice, count: (prev?.count || 0) + 1, rev: ++rev }
  set([next, ...notices.filter(n => n.key !== notice.key)].slice(0, MAX_VISIBLE))
}
export const dismissNotice = key => set(notices.filter(n => n.key !== key))
export const dismissNotices = test => { if (notices.some(test)) set(notices.filter(n => !test(n))) }

// ── Zeilen aus `notifications` ───────────────────────────────
// Kommen über Realtime und in der nativen App zusätzlich als Push an.
const seen = new Set()
let filter = () => true // setzt InAppNotices: abgeschaltete Typen, gerade offener Chat …
export const setNotificationNoticeFilter = f => { filter = f }

export function pushNotificationNotice(n) {
  if (!n?.id) return
  if (seen.has(n.id)) {
    // Kam der Push zuerst, fehlen ihm die Detaildaten (Karte, Person …) für das Tippziel.
    if (notices.some(x => x.id === n.id)) set(notices.map(x => x.id === n.id ? { ...x, data: { ...x.data, ...n.data } } : x))
    return
  }
  seen.add(n.id)
  if (!filter(n)) return
  const chat = n.type === 'message' && (n.data?.conversation_id || n.data?.url?.match(/^\/chat\/([^/?]+)/)?.[1])
  showNotice({
    key: chat ? `chat:${chat}` : `n:${n.id}`,
    kind: 'notification', id: n.id, type: n.type, title: n.title, body: n.body, data: n.data || {},
  })
}
