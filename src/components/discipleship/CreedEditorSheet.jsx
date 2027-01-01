import { useState } from 'react'
import { X, Plus, Trash2, Globe, Users, UserCheck, Lock, Pin, Eye, EyeOff, Home as HomeIcon } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../hooks/useAuth'
import { useCommunities } from '../../hooks/useCommunities'
import { useToast } from '../../context/ToastContext'
import { verseFieldsFromAttachment, verseAttachmentFromRow } from '../../lib/bibleLink'
import BibleReferenceChip from '../bible/BibleReferenceChip'
import VersePickerSheet from '../bible/VersePickerSheet'
import SiblingPicker from '../prayer/SiblingPicker'
import { useT, tr } from '../../i18n'
import SheetHandle from '../common/SheetHandle'
import CreedAudioField from './CreedAudioField'
import { uploadMedia } from '../../lib/media'
import { pinCreed, unpinCreed, setShowConfession } from '../../lib/creedConfessions'

// Sichtbarkeit wie beim Feed-Post-Composer (FeedPostSheet.jsx): öffentlich /
// privat / Community / meine Geschwister / ausgewählte Geschwister.
const VISIBILITY_OPTIONS = [
  { key: 'private',           get label() { return tr('Privat') },                  icon: Lock },
  { key: 'public',            get label() { return tr('Öffentlich') },              icon: Globe },
  { key: 'community',         get label() { return tr('Community') },               icon: HomeIcon },
  { key: 'siblings',          get label() { return tr('Meine Geschwister') },       icon: UserCheck },
  { key: 'specific_include',  get label() { return tr('Ausgewählte Geschwister') }, icon: Users },
]

const field = { width: '100%', padding: '10px 12px', borderRadius: 10, fontSize: 14, border: '1px solid var(--color-border)', backgroundColor: 'var(--color-bg)', color: 'var(--color-text)', outline: 'none', boxSizing: 'border-box', display: 'block' }

// Inhalt eines Bekenntnisses als Text, um beim Übernehmen Änderungen zu erkennen.
const fingerprint = (title, lines) => JSON.stringify([title.trim(), lines.filter(l => l.body.trim()).map(l => [l.body.trim(), verseFieldsFromAttachment(l.verse)])])
const toLines = rows => rows?.length
  ? rows.map(l => ({ body: l.body, verse: verseAttachmentFromRow(l) }))
  : [{ body: '', verse: null }]

// Erstellen/Bearbeiten eines eigenen Bekenntnisses (Titel + Zeilen, pro Zeile
// optional eine exakte, per VersePickerSheet ausgewählte Bibelstelle,
// Sichtbarkeit wie beim Feed-Post-Composer).
// `initial` gesetzt = Bearbeiten (auch für die per "Übernehmen" erzeugte
// Kopie eines fremden Bekenntnisses, die sofort danach bearbeitbar sein soll).
// `initial.sourceCreedId` = Übernehmen: ohne Änderung wird das Original nur angepinnt.
export default function CreedEditorSheet({ initial, onClose, onSaved }) {
  const { t } = useT()
  const { user } = useAuth()
  const { myCommunities } = useCommunities()
  const { showToast } = useToast()
  const [title, setTitle] = useState(initial?.title || '')
  const [visibility, setVisibility] = useState(initial?.visibility || 'private')
  const [selectedCommunity, setSelectedCommunity] = useState(initial?.visibility_community_id || null)
  const [selectedSiblings, setSelectedSiblings] = useState(initial?.visibility_user_ids || [])
  const [lines, setLines] = useState(() => toLines(initial?.lines))
  const [versePickerFor, setVersePickerFor] = useState(null) // Index der Zeile, für die gerade eine Bibelstelle gewählt wird
  const [saving, setSaving] = useState(false)
  // Vorlese-Audio: { path, duration } (gespeichert) oder { blob, url, duration } (neu)
  const [audio, setAudio] = useState(initial?.audio_path ? { path: initial.audio_path, duration: initial.audio_duration } : null)
  const [audioChanged, setAudioChanged] = useState(false)
  const [recording, setRecording] = useState(false)
  const adopting = !initial?.id && !!initial?.sourceCreedId
  const [showMe, setShowMe] = useState(!!initial?.shown)
  const unchanged = adopting && !audioChanged && fingerprint(title, lines) === fingerprint(initial.title, toLines(initial.lines))

  const visOk =
    (visibility !== 'community' || selectedCommunity) &&
    (visibility !== 'specific_include' || selectedSiblings.length > 0)
  const valid = title.trim() && lines.some(l => l.body.trim()) && (unchanged || visOk) && !recording

  function updateLine(i, patch) {
    setLines(prev => prev.map((l, idx) => idx === i ? { ...l, ...patch } : l))
  }
  function addLine() {
    setLines(prev => [...prev, { body: '', verse: null }])
  }
  function removeLine(i) {
    setLines(prev => prev.filter((_, idx) => idx !== i))
  }

  async function save() {
    if (!valid) return
    setSaving(true)
    try {
      if (adopting && showMe !== !!initial.shown) {
        const { error } = await setShowConfession(user.id, initial.sourceCreedId, showMe)
        if (error) throw error
      }
      if (unchanged) {
        const { error } = await pinCreed(user.id, initial.sourceCreedId)
        if (error) throw error
        showToast(t('Oben angepinnt ✓'))
        onSaved?.()
        onClose()
        return
      }
      const cleanLines = lines.filter(l => l.body.trim())
      let creedId = initial?.id
      // Eine geänderte Kopie soll sich vom Original unterscheiden.
      const name = adopting && title.trim() === initial.title.trim() ? t('{title} (Kopie)', { title: title.trim() }) : title.trim()
      const visibilityPayload = {
        visibility,
        visibility_community_id: visibility === 'community' ? selectedCommunity : null,
        visibility_user_ids: visibility === 'specific_include' ? selectedSiblings : [],
      }

      // Audio zuerst hochladen: schlägt das fehl, bleibt am Bekenntnis alles wie es war.
      // Die Spalten werden nur bei einem neuen Bekenntnis oder einer Änderung geschrieben.
      let audioPayload = {}
      if (audioChanged || (!creedId && audio)) {
        const path = audio?.blob ? (await uploadMedia(audio.blob, user.id, 'creeds', 'audio')).path : audio?.path || null
        audioPayload = { audio_path: path, audio_duration: path && audio.duration ? Math.round(audio.duration) : null }
      }

      if (creedId) {
        const { error } = await supabase.from('creeds').update({ title: name, ...visibilityPayload, ...audioPayload, updated_at: new Date().toISOString() }).eq('id', creedId)
        if (error) throw error
        await supabase.from('creed_lines').delete().eq('creed_id', creedId)
      } else {
        const { data, error } = await supabase.from('creeds').insert({
          user_id: user.id, title: name, ...visibilityPayload, ...audioPayload,
          source_creed_id: initial?.sourceCreedId || null,
        }).select('id').single()
        if (error) throw error
        creedId = data.id
      }

      await supabase.from('creed_lines').insert(
        cleanLines.map((l, i) => ({
          creed_id: creedId, order_index: (i + 1) * 10,
          body: l.body.trim(),
          ...verseFieldsFromAttachment(l.verse),
        }))
      )

      // Aus dem angepinnten Original wird die eigene Fassung.
      if (adopting) await unpinCreed(user.id, initial.sourceCreedId)

      showToast(t('Bekenntnis gespeichert ✓'))
      onSaved?.()
      onClose()
    } catch {
      showToast(t('Fehler beim Speichern'), 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <div onClick={onClose} style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.35)', zIndex: 40 }} />
      <div
        style={{
          position: 'fixed', bottom: 0, left: '50%', transform: 'translateX(-50%)', width: '100%', maxWidth: 480,
          backgroundColor: 'var(--color-bg)', borderRadius: '20px 20px 0 0', zIndex: 50,
          padding: '0 20px calc(28px + env(safe-area-inset-bottom, 0px))', maxHeight: '90vh', overflowY: 'auto',
        }}
      >
        {/* Kopf bleibt beim Scrollen stehen: Speichern ist immer erreichbar. */}
        <div style={{ position: 'sticky', top: 0, zIndex: 2, margin: '0 -20px 12px', padding: '12px 20px 10px', backgroundColor: 'var(--color-bg)', borderBottom: '1px solid var(--color-border)', borderRadius: '20px 20px 0 0' }}>
          <SheetHandle onClose={onClose} margin="0 auto 10px" />
          <div className="flex items-center gap-3">
            <button onClick={onClose} aria-label={t('Schließen')} className="p-1 -ml-1 flex-shrink-0"><X size={20} style={{ color: 'var(--color-text-tertiary)' }} /></button>
            <p className="font-bold text-sm flex-1 min-w-0 truncate" style={{ color: 'var(--color-text)' }}>{initial?.id ? t('Bekenntnis bearbeiten') : adopting ? t('Übernehmen') : t('Neues Bekenntnis')}</p>
            <button onClick={save} disabled={!valid || saving} className="px-4 rounded-full font-semibold text-sm flex-shrink-0"
              style={{ height: 36, backgroundColor: 'var(--color-accent)', color: 'var(--color-on-accent)', opacity: valid ? 1 : 0.5 }}>
              {saving ? t('Speichert…') : unchanged ? t('Anpinnen') : t('Speichern')}
            </button>
          </div>
        </div>

        <input
          value={title}
          onChange={e => setTitle(e.target.value)}
          placeholder={t('Titel')}
          className="w-full px-3 py-2.5 rounded-xl text-sm mb-3"
          style={{ backgroundColor: 'var(--color-bg-secondary)', color: 'var(--color-text)', border: '1px solid var(--color-border)' }}
        />

        {adopting && (
          <div className="rounded-xl p-3 mb-3" style={{ backgroundColor: 'var(--color-bg-secondary)' }}>
            <p className="flex items-start gap-2" style={{ fontSize: 12.5, lineHeight: 1.5, color: 'var(--color-text-secondary)' }}>
              <Pin size={15} className="flex-shrink-0" style={{ color: 'var(--color-accent-dark)', marginTop: 2 }} />
              <span>
                {unchanged
                  ? t('Ohne Änderung wird das Original oben angepinnt, es entsteht keine Kopie.')
                  : t('Du hast etwas geändert. Es wird als deine eigene Kopie gespeichert.')}
                {!unchanged && initial.sourceHasRecording && ' ' + t('Die Aufnahme bleibt beim Original.')}
              </span>
            </p>
            <button onClick={() => setShowMe(v => !v)} aria-pressed={showMe} className="flex items-center gap-2 mt-2 text-left" style={{ fontSize: 12.5, fontWeight: 600, color: showMe ? 'var(--color-accent-dark)' : 'var(--color-text-tertiary)', minHeight: 30 }}>
              {showMe ? <Eye size={15} className="flex-shrink-0" /> : <EyeOff size={15} className="flex-shrink-0" />}
              {showMe ? t('Andere sehen, dass du mitbekennst, wie oft und wann zuletzt') : t('Niemand sieht, dass du das bekennst')}
            </button>
          </div>
        )}

        {!unchanged && (<>
          <p className="text-xs font-bold uppercase mb-2" style={{ color: 'var(--color-text-tertiary)', letterSpacing: '0.4px' }}>{t('Wer soll es sehen?')}</p>
          <div className="flex flex-wrap gap-2 mb-3">
            {VISIBILITY_OPTIONS.map(o => {
              const Icon = o.icon
              const active = visibility === o.key
              return (
                <button key={o.key} onClick={() => setVisibility(o.key)} aria-pressed={active} className="flex items-center gap-1.5 rounded-full px-3"
                  style={{ height: 34, fontSize: 12.5, fontWeight: 600, border: `1.5px solid ${active ? 'var(--color-accent)' : 'var(--color-border)'}`, backgroundColor: active ? 'var(--color-accent-light)' : 'transparent', color: active ? 'var(--color-accent-dark)' : 'var(--color-text-secondary)' }}>
                  <Icon size={14} /> {o.label}
                </button>
              )
            })}
          </div>
          {visibility === 'community' && (
            myCommunities.length === 0 ? (
              <p className="text-xs mb-3" style={{ color: 'var(--color-text-tertiary)' }}>{t('Du bist noch in keiner Community.')}</p>
            ) : (
              <select value={selectedCommunity || ''} onChange={e => setSelectedCommunity(e.target.value || null)} style={{ ...field, marginBottom: 12, appearance: 'none' }}>
                <option value="">{t('— Community auswählen —')}</option>
                {myCommunities.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            )
          )}
          {visibility === 'specific_include' && (
            <div className="mb-3">
              <SiblingPicker selected={selectedSiblings} onChange={setSelectedSiblings} />
            </div>
          )}
        </>)}

        <CreedAudioField
          audio={audio}
          onChange={next => { setAudio(next); setAudioChanged(true) }}
          onRecordingChange={setRecording}
        />

        <p className="text-xs font-bold uppercase mt-4 mb-2" style={{ color: 'var(--color-text-tertiary)', letterSpacing: '0.4px' }}>{t('Bekenntnis anpassen')}</p>
        <div className="space-y-2.5 mb-3">
          {lines.map((line, i) => (
            <div key={i} className="rounded-xl p-3" style={{ backgroundColor: 'var(--color-bg-secondary)' }}>
              <div className="flex items-start gap-2">
                <textarea
                  value={line.body}
                  onChange={e => updateLine(i, { body: e.target.value })}
                  placeholder={t('Zeile {v1}', { v1: i + 1 })}
                  rows={Math.min(8, Math.max(2, Math.ceil(line.body.length / 32)))}
                  className="flex-1 px-2.5 py-1.5 rounded-lg text-sm"
                  style={{ backgroundColor: 'var(--color-bg)', color: 'var(--color-text)', border: 'none', resize: 'vertical' }}
                />
                {lines.length > 1 && (
                  <button onClick={() => removeLine(i)} className="p-1 flex-shrink-0">
                    <Trash2 size={15} style={{ color: 'var(--color-text-tertiary)' }} />
                  </button>
                )}
              </div>
              {line.verse ? (
                <div style={{ marginTop: 8 }}>
                  <BibleReferenceChip attachment={line.verse} variant="block" showVerse={false} onRemove={() => updateLine(i, { verse: null })} />
                </div>
              ) : (
                <button onClick={() => setVersePickerFor(i)}
                  style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '7px 10px', borderRadius: 8, border: '1px dashed var(--color-border)', background: 'var(--color-bg)', cursor: 'pointer', marginTop: 8, width: '100%' }}
                >
                  <span style={{ fontSize: 13 }}>📖</span>
                  <span style={{ fontSize: 12, color: 'var(--color-text-secondary)', fontWeight: 500 }}>{t('Bibelstelle auswählen')}</span>
                </button>
              )}
            </div>
          ))}
        </div>

        <button onClick={addLine} className="flex items-center gap-1.5 text-sm font-medium" style={{ color: 'var(--color-accent-dark)' }}>
          <Plus size={15} />{' '}{t('Zeile hinzufügen')}</button>
      </div>

      {versePickerFor !== null && (
        // Eigener Stacking-Kontext mit höherem z-index als das Editor-Sheet
        // (z-50 oben) - VersePickerSheet selbst ist fest auf z-40 gesetzt und
        // würde sonst hinter dem Editor-Sheet verschwinden.
        <div style={{ position: 'fixed', inset: 0, zIndex: 60 }}>
          <VersePickerSheet
            onClose={() => setVersePickerFor(null)}
            onSelect={(att) => { updateLine(versePickerFor, { verse: att }); setVersePickerFor(null) }}
          />
        </div>
      )}
    </>
  )
}
