import { useSyncExternalStore } from 'react'

// Wen habe ich schon begrüßt oder ausgeblendet? Nur Komfort (Karte „Neu dabei“), daher auf dem Gerät.
const key = uid => `oikos_greeted:${uid}`
const cache = new Map()
const listeners = new Set()

function read(uid) {
  if (!uid) return []
  if (!cache.has(uid)) {
    let list = []
    try { list = JSON.parse(localStorage.getItem(key(uid)) || '[]') } catch { /* leer */ }
    cache.set(uid, Array.isArray(list) ? list : [])
  }
  return cache.get(uid)
}

export function markGreeted(uid, personId) {
  if (!uid || read(uid).includes(personId)) return
  const next = [...read(uid), personId].slice(-300)
  cache.set(uid, next)
  try { localStorage.setItem(key(uid), JSON.stringify(next)) } catch { /* egal */ }
  listeners.forEach(l => l())
}

export const useGreeted = uid => useSyncExternalStore(l => { listeners.add(l); return () => listeners.delete(l) }, () => read(uid))
