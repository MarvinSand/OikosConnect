import { useState, useEffect, useCallback, useRef } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from './useAuth'
import { KIND_OIKOS, KIND_PERSONAL } from '../lib/prayerModel'
import { withoutThread } from '../lib/commentTree'
import { readCache, writeCache } from '../lib/swrCache'
import { groupEngagements, hasEngaged, withEngagement, saveEngagement, prayerTarget } from '../lib/prayerEngagement'
import { useRefresh } from '../lib/pullRefresh'

// ════════════════════════════════════════════════════════════════════════
// Gebets-Logs + Kommentare für eine Liste normalisierter Gebete
// ════════════════════════════════════════════════════════════════════════
// Lädt beide Log-Tabellen (prayer_logs / personal_prayer_logs) und die
// Kommentare (prayer_notes) sowie Herz/Repost/Gemerkt in wenigen Sammel-Queries statt einer Query pro
// Karte. Rückgabe ist nach `prayer.key` ('oikos:<id>' / 'personal:<id>')
// indiziert, damit die Karte nichts über Tabellen wissen muss.

const EMPTY = {}

export function usePrayerEngagement(prayers) {
  const { user } = useAuth()
  // Letzter Stand aus dem Cache (Gebets-Zähler/Kommentare), damit die Karten
  // nicht erst nach dem Nachladen ihre Zahlen bekommen. Nach Nutzer getrennt.
  const [cached] = useState(() => readCache(user?.id, 'prayerEngagement'))
  const [logsMap, setLogsMap] = useState(cached?.logs ?? EMPTY)
  const [notesMap, setNotesMap] = useState(cached?.notes ?? EMPTY)
  const [engagementsMap, setEngagementsMap] = useState(cached?.engagements ?? EMPTY)
  const [loading, setLoading] = useState(false)
  // Für welche ID-Liste liegt schon eine Server-Antwort vor? Solange das nicht
  // die aktuelle ist, sind Karten ohne (gecachte) Zahlen „noch unbekannt" –
  // nicht „noch keine Gebete".
  const [loadedSignature, setLoadedSignature] = useState(null)

  // Nur die IDs als Abhängigkeit – sonst lädt der Effekt bei jedem Render neu.
  // Optimistische 'temp-…'-IDs auslassen: die RPC erwartet uuid[] und würde
  // sonst komplett mit 400 scheitern (Zähler aller Karten blieben leer).
  const isSaved = p => !String(p.id).startsWith('temp-')
  const oikosIds = prayers.filter(p => p.kind === KIND_OIKOS && isSaved(p)).map(p => p.id)
  const personalIds = prayers.filter(p => p.kind === KIND_PERSONAL && isSaved(p)).map(p => p.id)
  const signature = `${oikosIds.join(',')}|${personalIds.join(',')}`
  const signatureRef = useRef(signature)
  signatureRef.current = signature

  const load = useCallback(async () => {
    const oIds = oikosIds
    const pIds = personalIds
    if (oIds.length === 0 && pIds.length === 0) {
      setLogsMap(EMPTY)
      setNotesMap(EMPTY)
      setEngagementsMap(EMPTY)
      setLoading(false)
      setLoadedSignature(`${oIds.join(',')}|${pIds.join(',')}`)
      return
    }
    // Logs + Kommentare + Profile in EINER RPC (phase77, SECURITY INVOKER) statt
    // 4 parallelen Queries und einer davon abhängigen Profil-Query.
    const { data, error } = await supabase.rpc('get_prayer_engagement', { p_oikos_ids: oIds, p_personal_ids: pIds })
    if (error || !data) { setLoading(false); setLoadedSignature(`${oIds.join(',')}|${pIds.join(',')}`); return }
    const oikosLogsWithProfile = data.oikosLogs || []
    const personalLogsWithProfile = data.personalLogs || []
    const oikosNotesWithProfile = data.oikosNotes || []
    const personalNotesWithProfile = data.personalNotes || []

    const nextLogs = {}
    for (const l of oikosLogsWithProfile) {
      const key = `${KIND_OIKOS}:${l.prayer_request_id}`
      ;(nextLogs[key] ||= []).push(l)
    }
    for (const l of personalLogsWithProfile) {
      const key = `${KIND_PERSONAL}:${l.request_id}`
      ;(nextLogs[key] ||= []).push(l)
    }
    const nextNotes = {}
    for (const n of oikosNotesWithProfile) {
      const key = `${KIND_OIKOS}:${n.prayer_request_id}`
      ;(nextNotes[key] ||= []).push(n)
    }
    for (const n of personalNotesWithProfile) {
      const key = `${KIND_PERSONAL}:${n.request_id}`
      ;(nextNotes[key] ||= []).push(n)
    }

    const nextEngagements = groupEngagements(data.engagements,
      r => (r.prayer_request_id ? `${KIND_OIKOS}:${r.prayer_request_id}` : `${KIND_PERSONAL}:${r.request_id}`))

    // Zwischenzeitlich hat sich die Liste geändert → Ergebnis verwerfen,
    // der nächste Lauf setzt den Zustand.
    if (signatureRef.current !== `${oIds.join(',')}|${pIds.join(',')}`) return
    setLogsMap(nextLogs)
    setNotesMap(nextNotes)
    setEngagementsMap(nextEngagements)
    setLoadedSignature(signatureRef.current)
    // Ein einzelnes Gebet (eigene Seite) soll den Stand des Feeds nicht verdrängen
    if (oIds.length + pIds.length > 1) writeCache(user?.id, 'prayerEngagement', { logs: nextLogs, notes: nextNotes, engagements: nextEngagements })
    setLoading(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature])

  useEffect(() => {
    if (!user) return
    load()
  }, [load, user?.id])
  useRefresh(load)

  // Optimistisch einen Log-Eintrag ergänzen (nach erfolgreichem Insert).
  function pushLog(prayerKey, log) {
    setLogsMap(prev => ({ ...prev, [prayerKey]: [log, ...(prev[prayerKey] || [])] }))
  }
  function pushNote(prayerKey, note) {
    setNotesMap(prev => ({ ...prev, [prayerKey]: [note, ...(prev[prayerKey] || [])] }))
  }
  function updateNote(prayerKey, noteId, patch) {
    setNotesMap(prev => ({ ...prev, [prayerKey]: (prev[prayerKey] || []).map(n => n.id === noteId ? { ...n, ...patch } : n) }))
  }
  function removeNote(prayerKey, noteId) {
    setNotesMap(prev => ({ ...prev, [prayerKey]: withoutThread(prev[prayerKey] || [], noteId, 'reply_to_id') }))
  }

  function setEngagement(prayer, action, on) {
    setEngagementsMap(prev => ({ ...prev, [prayer.key]: withEngagement(prev[prayer.key], action, user.id, on) }))
  }
  // Herz, Repost oder Merken umschalten; nicht gespeichert = Anzeige zurücknehmen
  async function toggleEngagement(prayer, action) {
    const on = !hasEngaged(engagementsMap[prayer.key], action, user.id)
    setEngagement(prayer, action, on)
    if (await saveEngagement(prayerTarget(prayer), action, user.id, on)) setEngagement(prayer, action, !on)
  }

  return { engagementsMap, setEngagement, toggleEngagement, logsMap, notesMap, loading, pending: loadedSignature !== signature, reload: load, pushLog, pushNote, updateNote, removeNote }
}

// Aus den Logs eines Gebets die Anzeigewerte der Karte ableiten:
// wer hat gebetet (dedupliziert, mit Anzahl), Gesamtzahl, letztes eigenes und
// letztes fremdes Gebet.
export function summarizeLogs(logs, currentUserId) {
  const list = logs || []
  const prayersByUser = []
  const byId = new Map()
  for (const log of list) {
    const existing = byId.get(log.user_id)
    if (existing) {
      existing.count++
    } else {
      const entry = { userId: log.user_id, profile: log.profiles || null, count: 1 }
      byId.set(log.user_id, entry)
      prayersByUser.push(entry)
    }
  }
  return {
    prayersByUser,
    totalCount: list.length,
    myLastPrayedAt: list.find(l => l.user_id === currentUserId)?.created_at ?? null,
    othersLastPrayedAt: list.find(l => l.user_id !== currentUserId)?.created_at ?? null,
  }
}
