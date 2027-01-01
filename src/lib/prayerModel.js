// ════════════════════════════════════════════════════════════════════════
// Gemeinsames Gebets-Modell
// ════════════════════════════════════════════════════════════════════════
// Gebete liegen in zwei Tabellen:
//   'oikos'    → prayer_requests          (an eine Oikos-Person gebunden)
//   'personal' → personal_prayer_requests (Feed, Community, geteilte Gebete)
// Alles darüber (Karte, Aktionen, Feeds) arbeitet nur noch mit dem hier
// normalisierten Objekt – so sehen Gebete überall gleich aus, egal woher sie
// kommen.

import { daysAgo } from './dateFilter'
import { verseAttachmentFromRow, versesFromRow } from './bibleLink'
import { topicInfo } from './feedKinds'
import { tr, getLang, getLocale } from '../i18n'

export const KIND_OIKOS = 'oikos'
export const KIND_PERSONAL = 'personal'

// Tabelle/Spalte je Gebets-Art. Ersetzt die früher an vier Stellen
// duplizierten `request.person_id ? … : …`-Abfragen.
export function requestTable(kind) {
  return kind === KIND_OIKOS ? 'prayer_requests' : 'personal_prayer_requests'
}
export function logTable(kind) {
  return kind === KIND_OIKOS ? 'prayer_logs' : 'personal_prayer_logs'
}
export function logColumn(kind) {
  return kind === KIND_OIKOS ? 'prayer_request_id' : 'request_id'
}
// Emoji einer Kategorie (dieselben wie in der Gebets-Karte); null ohne Kategorie
export const categoryEmoji = key => topicInfo(key)?.emoji || null
export function listColumn(kind) {
  return kind === KIND_OIKOS ? 'prayer_request_id' : 'personal_prayer_request_id'
}
// Spalte in prayer_notes (Kommentare), die auf das Gebet zeigt.
export function noteColumn(kind) {
  return kind === KIND_OIKOS ? 'prayer_request_id' : 'request_id'
}
// Spalte in `messages`, über die eine Chat-Nachricht auf das Gebet zeigt.
export function messageColumn(kind) {
  return kind === KIND_OIKOS ? 'prayer_request_id' : 'personal_prayer_request_id'
}

// Art einer rohen DB-Zeile bestimmen (prayer_requests hat person_id).
export function kindOf(row) {
  return row?.person_id ? KIND_OIKOS : KIND_PERSONAL
}

// Rohe DB-Zeile → einheitliches Gebets-Objekt.
//   source: woher das Gebet im aktuellen Feed stammt ('personal' | 'sibling' |
//           'oikos' | 'community' | 'shared') – rein informativ für Badges.
export function normalizePrayer(row, { kind = null, source = null } = {}) {
  if (!row) return null
  const k = kind || kindOf(row)
  const isOikos = k === KIND_OIKOS
  return {
    key: `${k}:${row.id}`,
    id: row.id,
    kind: k,
    title: row.title || '',
    description: row.description || '',
    author: row.profiles || null,
    ownerId: row.owner_id,
    createdAt: row.created_at,
    isAnswered: !!row.is_answered,
    isPinned: !!row.is_pinned,
    // Oikos-Anliegen kennen is_public, Feed-Anliegen visibility.
    isPublic: isOikos ? row.is_public !== false : row.visibility !== 'private',
    visibility: isOikos ? (row.visibility || (row.is_public === false ? 'private' : 'public')) : (row.visibility || 'private'),
    visibilityCommunityIds: row.visibility_community_ids || [],
    visibilityUserIds: row.visibility_user_ids || [],
    category: row.category || null,
    // ── Herkunft ──────────────────────────────────────────────────────────
    // Oikos-Anliegen: für welche Person, aus welcher Map, wem gehört die Map.
    // Community-Anliegen: aus welcher Community.
    // Die Namen werden nachträglich von attachPrayerContext() eingesetzt
    // (usePrayerFeed) – ohne sie bleibt nur die ID, die Karte lässt die
    // Kontext-Zeile dann weg.
    communityId: row.visibility_community_id || null,
    communityName: null,
    personId: row.person_id || null,
    personName: row.oikos_people?.name || null,
    mapId: row.oikos_people?.map_id || null,
    mapName: null,
    mapOwnerId: null,
    mapOwnerName: null,
    isOwnMap: false,
    source: source || (isOikos ? 'oikos' : 'personal'),
    sources: [source || (isOikos ? 'oikos' : 'personal')], // alle Wege, siehe dedupePrayers
    // Nur personal_prayer_requests hat Bibel-Spalten; für prayer_requests
    // liefert verseAttachmentFromRow() zuverlässig null.
    bibleVerse: verseAttachmentFromRow(row),
    bibleVerses: versesFromRow(row),
    raw: row,
  }
}

// Herkunfts-Zeile für die Gebets-Karte: Text + Ziel-Route.
// Gibt null zurück, wenn die Herkunft nicht auflösbar ist (z.B. private Map
// eines Geschwisters) – dann zeigt die Karte einfach keine Zeile.
export function prayerContext(prayer) {
  if (!prayer) return null

  if (prayer.kind === KIND_OIKOS) {
    if (!prayer.personName && !prayer.mapName) return null
    const parts = []
    if (prayer.personName) parts.push(tr('Für {name}', { name: prayer.personName }))
    if (prayer.mapName) parts.push(prayer.mapName)
    parts.push(prayer.isOwnMap ? tr('von dir') : (prayer.mapOwnerName ? tr('von {name}', { name: prayer.mapOwnerName }) : tr('von Geschwistern')))
    return {
      icon: '🗺️',
      text: parts.join(' · '),
      // Eigene Map direkt öffnen, fremde über das Profil des Besitzers.
      // ?openPerson= öffnet auf der Map direkt die jeweilige Person.
      to: prayer.mapId
        ? (prayer.isOwnMap ? `/map/${prayer.mapId}` : (prayer.mapOwnerId ? `/user/${prayer.mapOwnerId}/map/${prayer.mapId}` : null))
          ?.concat(prayer.personId ? `?openPerson=${prayer.personId}` : '') || null
        : null,
    }
  }

  if (prayer.communityId && prayer.communityName) {
    return { icon: '🏠', text: prayer.communityName, to: `/community/${prayer.communityId}` }
  }

  return null
}

// Liste normalisieren und Dubletten entfernen (dasselbe Gebet kann über
// mehrere Quellen hereinkommen, z.B. Community + geteilt im Chat).
export function dedupePrayers(prayers) {
  const byKey = new Map()
  for (const p of prayers) {
    if (!p) continue
    const known = byKey.get(p.key)
    if (!known) byKey.set(p.key, p)
    else byKey.set(p.key, { ...known, sources: [...new Set([...known.sources, ...p.sources])] })
  }
  return [...byKey.values()]
}

export function sortByCreatedDesc(prayers) {
  return [...prayers].sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))
}

// Felder für eine Chat-Nachricht, die dieses Gebet weiterleitet.
export function forwardMessageFields(prayer) {
  return {
    type: 'prayer_request',
    text: prayer.title,
    bible_verse_text: prayer.description || null,
    [messageColumn(prayer.kind)]: prayer.id,
  }
}

// ── Formatierung (aus PrayerRequestsSection übernommen) ──────────────────
export function timeAgo(dateStr) {
  if (!dateStr) return ''
  const diff = Date.now() - new Date(dateStr).getTime()
  const mins = Math.floor(diff / 60000)
  if (mins < 1) return tr('gerade eben')
  if (mins < 60) return tr('vor {n} Min.', { n: mins })
  const hours = Math.floor(mins / 60)
  if (hours < 24) return tr('vor {n} Std.', { n: hours })
  const days = daysAgo(dateStr)
  if (days === 1) return tr('gestern')
  if (days < 7) return tr('vor {n} Tagen', { n: days })
  return new Date(dateStr).toLocaleDateString(getLocale(), { day: 'numeric', month: 'long' })
}

export function formatLastPrayed(iso) {
  if (!iso) return tr('noch nie')
  const d = new Date(iso)
  const now = new Date()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const yesterday = new Date(today.getTime() - 86400000)
  const dDay = new Date(d.getFullYear(), d.getMonth(), d.getDate())
  if (dDay.getTime() === today.getTime())
    return tr('heute um {time} Uhr', { time: d.toLocaleTimeString(getLocale(), { hour: '2-digit', minute: '2-digit' }) })
  if (dDay.getTime() === yesterday.getTime()) return tr('gestern')
  const diffDays = Math.round((today - dDay) / 86400000)
  if (diffDays < 30) return tr('vor {n} Tagen', { n: diffDays })
  return d.toLocaleDateString(getLocale(), { day: 'numeric', month: 'long' })
}

export function getInitials(name) {
  return (name || '?').trim().split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase()
}

// Anzeigename eines Gebets-Autors (tr('Du') für eigene Anliegen).
export function authorName(prayer, currentUserId) {
  if (prayer.ownerId && prayer.ownerId === currentUserId) return tr('Du')
  return prayer.author?.full_name || prayer.author?.username || prayer.personName || tr('Unbekannt')
}
