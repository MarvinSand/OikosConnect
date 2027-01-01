import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import PrayerCard from './PrayerCard'
import AddToListSheet from './AddToListSheet'
import ShareSheet from '../common/ShareSheet'
import { publicOrigin } from '../../lib/platform'
import { isOpenPrayer, sharedFromPrayer } from '../../lib/sharedContent'
import { prayerDesign } from '../../lib/shareDesigns'
import { usePrayerEngagement } from '../../hooks/usePrayerEngagement'
import { usePrayerActions } from '../../hooks/usePrayerActions'
import { useAuth } from '../../hooks/useAuth'
import { useToast } from '../../context/ToastContext'
import { forwardMessageFields } from '../../lib/prayerModel'
import { supabase } from '../../lib/supabase'
import { offerTestimony } from '../../lib/testimony'
import { useT, tr } from '../../i18n'

// ════════════════════════════════════════════════════════════════════════
// Gebets-Karten mit allen Aktionen
// ════════════════════════════════════════════════════════════════════════
// usePrayerCards lädt Logs, Kommentare, Herzen usw. gesammelt, verdrahtet alle Aktionen
// und liefert:
//   render(prayer, props) – die fertige Karte (Props siehe PrayerCard, z. B. { focused: true })
//   notesMap, comment …   – Kommentare für die Seite des Gebets (hooks/usePrayerThread)
//   sheets                – „Zu Liste hinzufügen" und „Weiterleiten", einmal je Seite einsetzen
//
// prayers   – normalisierte Gebete (lib/prayerModel). Im Feed alle geladenen übergeben,
//             nicht nur die gefilterten: sonst lädt jeder Filterwechsel die Zahlen neu.
// goalByKey – optional: Gebetsziel je prayer.key
export function usePrayerCards(prayers, { goalByKey = null, onOpenGoal, onChanged, onDeleted = onChanged, onPrayed } = {}) {
  const { t } = useT()
  const { user } = useAuth()
  const { showToast } = useToast()
  const navigate = useNavigate()
  const { engagementsMap, setEngagement, toggleEngagement, logsMap, notesMap, pending, reload, pushLog, pushNote, updateNote, removeNote } = usePrayerEngagement(prayers)
  const actions = usePrayerActions()
  const [listPrayer, setListPrayer] = useState(null)
  const [forwardPrayer, setForwardPrayer] = useState(null)

  async function handlePray(prayer) {
    const log = await actions.pray(prayer)
    pushLog(prayer.key, log)
    onPrayed?.(prayer)
    // Ist ein (nicht-individuelles) Gebetsziel verknüpft, zählt das Gebet auch
    // dorthin – wie bisher im For-You-Feed.
    const goal = goalByKey?.get(prayer.key)
    if (goal && goal.goal_type !== 'custom') {
      try {
        await supabase.rpc('contribute_to_prayer_goal', { p_goal_id: goal.id, p_minutes: 0 })
        onChanged?.()
      } catch {
        // Ziel-Fortschritt ist nicht kritisch – das Gebet ist protokolliert.
      }
    }
  }

  async function handleComment(prayer, text, isPublic, replyToId = null, extras = {}) {
    const note = await actions.comment(prayer, text, isPublic, replyToId, extras)
    pushNote(prayer.key, note)
    reload() // holt das eigene Profil (Bild, Name) und neue Antworten dazu
    return note
  }

  async function handleUpdateComment(prayer, note, text, isPublic, extras = {}) {
    const updated = await actions.updateComment(note.id, text, isPublic, extras)
    updateNote(prayer.key, note.id, updated)
  }

  async function handleDeleteComment(prayer, note) {
    if (!window.confirm(t('Diesen Kommentar wirklich löschen?'))) return false
    try {
      await actions.deleteComment(note.id)
      removeNote(prayer.key, note.id)
      return true
    } catch {
      showToast(t('Fehler beim Löschen'), 'error')
      return false
    }
  }

  // Privat antworten: Chat mit dem Kommentar-Autor öffnen und den Kommentar
  // als Zitat vorausfüllen – im Chat wird dann einfach weitergeschrieben.
  async function handlePrivateReply(prayer, note) {
    if (!note.author_id || note.author_id === user?.id) return
    try {
      const { data: convId, error } = await supabase.rpc('start_direct_chat', { other_user_id: note.author_id })
      if (error) throw error
      const quoteText = tr('Zu deinem Kommentar „{text}": ', { text: note.text })
      navigate(`/chat/${convId}`, { state: { quoteText } })
    } catch {
      showToast(t('Chat konnte nicht geöffnet werden'), 'error')
    }
  }

  async function handleUpdate(prayer, updates) {
    try {
      await actions.updatePrayer(prayer, updates)
      onChanged?.()
    } catch {
      showToast(t('Fehler beim Speichern'), 'error')
    }
  }

  async function handleToggleAnswered(prayer) {
    try {
      await actions.toggleAnswered(prayer)
      if (!prayer.isAnswered) offerTestimony({ title: prayer.title, isPublic: prayer.kind === 'personal' && prayer.visibility === 'public' })
      onChanged?.()
    } catch {
      showToast(t('Fehler beim Speichern'), 'error')
    }
  }

  async function handleDelete(prayer) {
    if (!window.confirm(t('Dieses Gebet wirklich löschen?'))) return
    try {
      await actions.remove(prayer)
      showToast(t('Gebet gelöscht'))
      onDeleted?.()
    } catch {
      showToast(t('Fehler beim Löschen'), 'error')
    }
  }

  async function handleLaterPray(prayer) {
    try {
      await actions.laterPray(prayer)
    } catch {
      showToast(t('Fehler beim Hinzufügen'), 'error')
    }
  }

  const render = (prayer, props) => (
    <PrayerCard
      prayer={prayer}
      logs={logsMap[prayer.key]}
      engagementPending={pending && !logsMap[prayer.key]}
      commentCount={notesMap[prayer.key]?.length}
      engagement={engagementsMap[prayer.key]}
      currentUserId={user?.id}
      goal={goalByKey?.get(prayer.key) || null}
      onPray={handlePray}
      onToggle={toggleEngagement}
      onBookmarkSaved={p => setEngagement(p, 'bookmark', true)}
      onUpdate={handleUpdate}
      onToggleAnswered={handleToggleAnswered}
      onDelete={handleDelete}
      onAddToList={setListPrayer}
      onLaterPray={handleLaterPray}
      onForward={setForwardPrayer}
      onOpenGoal={onOpenGoal}
      {...props}
    />
  )

  const sheets = (
    <>
      {listPrayer && (
        <AddToListSheet prayer={listPrayer} onClose={() => setListPrayer(null)} />
      )}
      {forwardPrayer && <PrayerShareSheet prayer={forwardPrayer} onClose={() => setForwardPrayer(null)} />}
    </>
  )

  return {
    render, sheets, notesMap,
    comment: handleComment, updateComment: handleUpdateComment, deleteComment: handleDeleteComment, privateReply: handlePrivateReply,
  }
}

// Einfache Liste, z. B. für Oikos-Person, Community und Gebetslisten
export default function PrayerCardList({
  prayers,
  goalByKey = null,
  showContext = true,
  // Zusatz-Einträge im ⋯-Menü bzw. Badge je Gebet – z.B. „Aus Liste
  // entfernen" in einer Gebetsliste oder die Ampel-Markierung.
  extraMenuItems = null,
  extraBadge = null,
  onOpenGoal,
  onChanged,
  // Nach jedem protokollierten Gebet (z. B. um eine Statistik neu zu laden)
  onPrayed,
  renderBetween,
}) {
  const { render, sheets } = usePrayerCards(prayers, { goalByKey, onOpenGoal, onChanged, onPrayed })
  return (
    <>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {prayers.map((prayer, index) => (
          <div key={prayer.key}>
            {render(prayer, {
              showContext, showLast: true,
              extraMenuItems: extraMenuItems?.(prayer) || [],
              extraBadge: extraBadge?.(prayer) || null,
            })}
            {renderBetween?.(prayer, index)}
          </div>
        ))}
      </div>
      {sheets}
    </>
  )
}

// Feed und Bild nur für offene und eigene Anliegen: Was jemand nur Geschwistern oder einer
// Community anvertraut hat, verlässt diesen Kreis nicht.
function PrayerShareSheet({ prayer, onClose }) {
  const { t } = useT()
  const { user } = useAuth()
  const open = isOpenPrayer(prayer)
  const mine = !!user && prayer.ownerId === user.id
  const url = open ? `${publicOrigin()}/prayer/${prayer.id}` : undefined // sonst liefe der Link ins Leere
  return (
    <ShareSheet
      heading={t('Gebet teilen')}
      preview={{ title: prayer.title, subtitle: prayer.description || undefined, emoji: '🙏' }}
      url={url}
      text={[`🙏 ${prayer.title}`, prayer.description].filter(Boolean).join('\n\n')}
      message={() => forwardMessageFields(prayer)}
      feed={open || mine ? { shared: sharedFromPrayer(prayer) } : false}
      design={open || mine ? prayerDesign(prayer, mine, url) : undefined}
      external={open || mine}
      onClose={onClose}
    />
  )
}
