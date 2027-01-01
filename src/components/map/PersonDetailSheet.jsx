import { useState, lazy, Suspense } from 'react'
import { X, Pencil, Trash2, Palette, Wand2 } from 'lucide-react'
import { useAuth } from '../../hooks/useAuth'
import { useFriendships } from '../../hooks/useFriendships'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { useToast } from '../../context/ToastContext'
const AddressAutocomplete = lazy(() => import('../common/AddressAutocomplete'))
import PrayerRequestsSection from '../person/PrayerRequestsSection'
import ImpactMapSection from '../person/ImpactMapSection'
import StoryLineSection from '../person/StoryLineSection'
import VoicePrayersSection from '../person/VoicePrayersSection'
import LinkedProfilePreview from './LinkedProfilePreview'
import { useT, tr } from '../../i18n'
import SheetHandle from '../common/SheetHandle'

const RELATIONSHIP_TYPES = ['Freund/in', 'Kollege/in', 'Familie', 'Nachbar/in', 'Bekannte/r', 'Sonstige/r']

const LOCATION_VISIBILITY_OPTIONS = [
  { value: 'private',          icon: '🔒', label: 'Nur ich' },
  { value: 'all_siblings',     icon: '👥', label: 'Alle verbundenen Geschwister' },
  { value: 'specific_include', icon: '✅', label: 'Nur ausgewählte Geschwister' },
  { value: 'map_visibility',   icon: '🗺', label: 'Alle, für die die Map sichtbar ist' },
]

const CIRCLE_COLORS = [
  { label: 'Standard', hex: '#E8E4DC' },
  { label: 'Grün', hex: '#66BB6A' },
  { label: 'Rot', hex: '#EF5350' },
  { label: 'Blau', hex: '#42A5F5' },
  { label: 'Orange', hex: '#FFA726' },
  { label: 'Gelb', hex: '#FFEE58' },
  { label: 'Lila', hex: '#AB47BC' },
  { label: 'Pink', hex: '#EC407A' },
]

const NAME_COLORS = [
  { label: 'Schwarz', hex: '#1A1A1A' },
  { label: 'Weiß', hex: '#FFFFFF' },
]

const CONN_COLORS = [
  { label: 'Standard', hex: '#C8BFB0' },
  { label: 'Grün', hex: '#66BB6A' },
  { label: 'Rot', hex: '#EF5350' },
  { label: 'Blau', hex: '#42A5F5' },
  { label: 'Orange', hex: '#FFA726' },
  { label: 'Gelb', hex: '#FFEE58' },
  { label: 'Lila', hex: '#AB47BC' },
  { label: 'Pink', hex: '#EC407A' },
]

function ColorSwatches({ colors, selected, onSelect }) {
  const { t } = useT()
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
      {colors.map(c => (
        <button
          key={c.hex}
          title={t(c.label)}
          onClick={() => onSelect(c.hex)}
          style={{
            width: 32, height: 32, borderRadius: '50%', backgroundColor: c.hex,
            border: selected === c.hex ? '3px solid var(--color-text)' : '2px solid rgba(0,0,0,0.12)',
            cursor: 'pointer', padding: 0, flexShrink: 0,
            boxShadow: selected === c.hex ? '0 0 0 2px white inset' : 'none',
            transition: 'transform 0.1s',
          }}
        />
      ))}
    </div>
  )
}

const BADGE_COLORS = {
  'Freund/in':    { bg: '#E8F4E8', color: 'var(--color-warm-1)' },
  'Kollege/in':   { bg: '#EAF0F8', color: '#3A5F8A' },
  'Familie':      { bg: '#FBF0E8', color: '#A0694A' },
  'Nachbar/in':   { bg: '#F5F0E0', color: '#8A7040' },
  'Bekannte/r':   { bg: 'var(--color-warm-4)', color: 'var(--color-text-muted)' },
  'Sonstige/r':   { bg: 'var(--color-warm-4)', color: 'var(--color-text-muted)' },
}

function getInitials(name) {
  return (name || '?').split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase()
}

function EditPersonForm({ person, onSave, onCancel }) {
  const { t } = useT()
  const [name, setName] = useState(person.name)
  const [relType, setRelType] = useState(person.relationship_type || '')
  const [isChristian, setIsChristian] = useState(person.is_christian || false)
  const [notes, setNotes] = useState(person.notes || '')
  const [saving, setSaving] = useState(false)

  async function handleSave() {
    if (!name.trim()) return
    setSaving(true)
    await onSave({ name: name.trim(), relationship_type: relType || null, is_christian: isChristian, notes: notes.trim() })
    setSaving(false)
  }

  return (
    <div style={{ backgroundColor: 'var(--color-warm-4)', borderRadius: 16, padding: 16, marginBottom: 20 }}>
      <label style={lbl}>{t('Name')}</label>
      <input type="text" value={name} onChange={e => setName(e.target.value)} style={inp} />

      <label style={{ ...lbl, marginTop: 12 }}>{t('Beziehung')}</label>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 4 }}>
        {RELATIONSHIP_TYPES.map(rt => (
          <button
            key={rt} onClick={() => setRelType(relType === rt ? '' : rt)}
            style={{ padding: '5px 10px', borderRadius: 8, border: 'none', cursor: 'pointer', fontFamily: 'var(--font-ui)', fontSize: 12, backgroundColor: relType === rt ? 'var(--color-accent)' : 'var(--color-white)', color: relType === rt ? 'var(--color-on-accent)' : 'var(--color-text-muted)' }}
          >
            {t(rt)}
          </button>
        ))}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 14 }}>
        <span style={lbl}>{t('Ist Christ/in')}</span>
        <button onClick={() => setIsChristian(!isChristian)} style={toggleTrack(isChristian)}>
          <div style={toggleThumb(isChristian)} />
        </button>
      </div>

      <label style={{ ...lbl, marginTop: 14 }}>{t('Notiz / Beschreibung')}</label>
      <textarea value={notes} onChange={e => setNotes(e.target.value)} rows={3} style={{ ...inp, resize: 'vertical' }} placeholder={t('Wer ist diese Person?')} />

      <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
        <button onClick={onCancel} style={{ flex: 1, padding: '10px 0', borderRadius: 10, border: '1px solid var(--color-warm-3)', background: 'none', fontFamily: 'var(--font-ui)', fontSize: 13, cursor: 'pointer' }}>
          {t('Abbrechen')}
        </button>
        <button onClick={handleSave} disabled={!name.trim() || saving} style={{ flex: 2, padding: '10px 0', borderRadius: 10, border: 'none', backgroundColor: name.trim() ? 'var(--color-accent)' : 'var(--color-fill)', color: name.trim() ? 'var(--color-on-accent)' : 'var(--color-text-tertiary)', fontFamily: 'var(--font-ui)', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
          {saving ? t('Gespeichert ✓') : t('Speichern')}
        </button>
      </div>
    </div>
  )
}

// --- Connections Section ---
function ConnectionsSection({ person, people, overlayData = [], connections, onDeleteConnection, onCreateConnection, onUpdateConnectionColor, onAddConnectedPerson, mapOwnerName, ownerDisconnected, onOwnerDisconnect, onDeletePerson, placeConnections = [], places = [], onDisconnectFromPlace, isOwner = true }) {
  const { t } = useT()
  const [showAddSearch, setShowAddSearch] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [labelModal, setLabelModal] = useState(null) // { targetId }
  const [labelInput, setLabelInput] = useState('')
  const [colorPickerConnId, setColorPickerConnId] = useState(null)
  const [colorDraft, setColorDraft] = useState('#C8BFB0')
  const [colorSaving, setColorSaving] = useState(false)
  const [showNewPersonForm, setShowNewPersonForm] = useState(false)
  const [newPersonName, setNewPersonName] = useState('')
  const [addingNewPerson, setAddingNewPerson] = useState(false)
  const [ownerColor, setOwnerColor] = useState('#C8BFB0')
  const [ownerPickerOpen, setOwnerPickerOpen] = useState(false)
  const [ownerColorDraft, setOwnerColorDraft] = useState('#C8BFB0')
  const [showOwnerDisconnectConfirm, setShowOwnerDisconnectConfirm] = useState(false)

  const myConnections = connections.filter(
    c => c.source_person_id === person.id || c.target_person_id === person.id
  )
  const myPlaceConnections = placeConnections.filter(c => c.person_id === person.id)

  const connectedIds = new Set(myConnections.map(c =>
    c.source_person_id === person.id ? c.target_person_id : c.source_person_id
  ))

  const availablePeople = people.filter(p => p.id !== person.id && !connectedIds.has(p.id))
  const filteredPeople = searchQuery.trim()
    ? availablePeople.filter(p => p.name.toLowerCase().includes(searchQuery.toLowerCase()))
    : availablePeople

  function getOtherPerson(conn) {
    const otherId = conn.source_person_id === person.id ? conn.target_person_id : conn.source_person_id
    const main = people.find(p => p.id === otherId)
    if (main) return main
    for (const od of overlayData) {
      const found = od.persons.find(op => op.id === otherId)
      if (found) return found
    }
    return undefined
  }

  function handleAddPerson(targetPerson) {
    setLabelModal({ targetId: targetPerson.id })
    setLabelInput('')
    setShowAddSearch(false)
    setSearchQuery('')
  }

  async function handleAddNewPerson() {
    if (!newPersonName.trim() || addingNewPerson) return
    setAddingNewPerson(true)
    try {
      await onAddConnectedPerson?.(newPersonName.trim(), person.id)
      setShowNewPersonForm(false)
      setNewPersonName('')
    } catch {
      // ignore
    }
    setAddingNewPerson(false)
  }

  async function handleCreateWithLabel(label) {
    if (!labelModal) return
    try {
      await onCreateConnection?.(person.id, labelModal.targetId, label || null)
    } catch (err) {
      // ignore
    }
    setLabelModal(null)
    setLabelInput('')
  }

  return (
    <div style={{ marginBottom: 8 }}>
      <h4 style={{ fontFamily: 'var(--font-ui)', fontSize: 13, fontWeight: 700, color: 'var(--color-text-muted)', marginBottom: 12, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
        {t('Verbindungen')}
      </h4>

      {/* Map-Besitzer immer anzeigen */}
      {mapOwnerName && !ownerDisconnected && (
        <div style={{ borderBottom: '1px solid var(--color-warm-3)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 0' }}>
            <div style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
              <div style={{ width: 10, height: 10, borderRadius: '50%', backgroundColor: ownerColor, flexShrink: 0, border: '1px solid rgba(0,0,0,0.1)' }} />
              <span style={{ fontFamily: 'var(--font-ui)', fontSize: 14, color: 'var(--color-text)' }}>
                ↔ {mapOwnerName}
              </span>
              <span style={{ fontFamily: 'var(--font-ui)', fontSize: 11, color: 'var(--color-text-muted)' }}>
                {t('(Map-Besitzer)')}
              </span>
            </div>
            {isOwner && (
            <div style={{ display: 'flex', gap: 2, flexShrink: 0 }}>
              <button
                onClick={() => {
                  if (ownerPickerOpen) { setOwnerPickerOpen(false) }
                  else { setOwnerColorDraft(ownerColor); setOwnerPickerOpen(true) }
                }}
                style={{ border: 'none', background: ownerPickerOpen ? 'var(--color-warm-4)' : 'none', cursor: 'pointer', padding: 6, borderRadius: 6, color: ownerPickerOpen ? 'var(--color-warm-1)' : 'var(--color-text-muted)', flexShrink: 0, display: 'flex' }}
                title={t('Verbindungsfarbe ändern')}
              >
                <Palette size={14} />
              </button>
              <button
                onClick={() => {
                  if (myConnections.length > 0 || myPlaceConnections.length > 0) {
                    onOwnerDisconnect?.()
                  } else {
                    setShowOwnerDisconnectConfirm(true)
                  }
                }}
                style={{ border: 'none', background: 'none', cursor: 'pointer', padding: 6, borderRadius: 6, color: '#C0392B', flexShrink: 0, display: 'flex' }}
              >
                <Trash2 size={14} />
              </button>
            </div>
            )}
          </div>
          {isOwner && ownerPickerOpen && (
            <div style={{ backgroundColor: 'var(--color-warm-4)', borderRadius: 12, padding: 14, marginBottom: 8 }}>
              <ColorSwatches colors={CONN_COLORS} selected={ownerColorDraft} onSelect={hex => setOwnerColorDraft(hex)} />
              <button
                onClick={() => { setOwnerColor(ownerColorDraft); setOwnerPickerOpen(false) }}
                style={{ marginTop: 12, width: '100%', padding: '10px 0', borderRadius: 10, border: 'none', backgroundColor: 'var(--color-accent)', color: 'var(--color-on-accent)', fontFamily: 'var(--font-ui)', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}
              >
                {t('Speichern')}
              </button>
            </div>
          )}
        </div>
      )}

      {myConnections.length === 0 && (!mapOwnerName || ownerDisconnected) && (
        <p style={{ fontFamily: 'var(--font-ui)', fontSize: 13, color: 'var(--color-text-light)', marginBottom: 12 }}>
          {t('Keine Verbindungen.')}
        </p>
      )}

      {/* Bestätigung: Person von Map entfernen */}
      {isOwner && showOwnerDisconnectConfirm && (
        <>
          <div
            onClick={() => setShowOwnerDisconnectConfirm(false)}
            style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.5)', zIndex: 60 }}
          />
          <div style={{
            position: 'fixed', top: '50%', left: '50%',
            transform: 'translate(-50%, -50%)',
            backgroundColor: 'var(--color-white)',
            borderRadius: 16, padding: 24, width: 300, maxWidth: '90vw',
            zIndex: 70, boxShadow: '0 8px 32px rgba(0,0,0,0.18)',
          }}>
            <h3 style={{ fontFamily: 'var(--font-ui)', fontSize: 16, fontWeight: 700, color: 'var(--color-text)', marginBottom: 10 }}>
              {t('Einzige Verbindung')}
            </h3>
            <p style={{ fontFamily: 'var(--font-ui)', fontSize: 13, color: 'var(--color-text-muted)', marginBottom: 20, lineHeight: 1.6 }}>
              {t('Du bist die einzige Verbindung von')} <strong>{person.name}</strong>{t('. Möchtest du diese Person von der Map entfernen?')}
            </p>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                onClick={() => setShowOwnerDisconnectConfirm(false)}
                style={{ flex: 1, padding: '10px 0', borderRadius: 10, border: '1px solid var(--color-warm-3)', background: 'none', fontFamily: 'var(--font-ui)', fontSize: 13, cursor: 'pointer', color: 'var(--color-text-muted)' }}
              >
                {t('Abbrechen')}
              </button>
              <button
                onClick={() => { setShowOwnerDisconnectConfirm(false); onDeletePerson?.() }}
                style={{ flex: 2, padding: '10px 0', borderRadius: 10, border: 'none', backgroundColor: '#C0392B', color: 'white', fontFamily: 'var(--font-ui)', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}
              >
                {t('Von Map entfernen')}
              </button>
            </div>
          </div>
        </>
      )}

      {myConnections.map(conn => {
        const other = getOtherPerson(conn)
        if (!other) return null
        const isPickerOpen = colorPickerConnId === conn.id
        const connColor = conn.color || '#C8BFB0'
        return (
          <div key={conn.id} style={{ borderBottom: '1px solid var(--color-warm-3)' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 0' }}>
              <div style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
                {/* Color dot */}
                <div style={{ width: 10, height: 10, borderRadius: '50%', backgroundColor: connColor, flexShrink: 0, border: '1px solid rgba(0,0,0,0.1)' }} />
                <span style={{ fontFamily: 'var(--font-ui)', fontSize: 14, color: 'var(--color-text)' }}>
                  ↔ {other.name}
                </span>
                {conn.label && (
                  <span style={{ fontFamily: 'var(--font-ui)', fontSize: 12, color: 'var(--color-text-muted)' }}>
                    {conn.label}
                  </span>
                )}
              </div>
              {isOwner && (
              <div style={{ display: 'flex', gap: 2, flexShrink: 0 }}>
                <button
                  onClick={() => {
                    if (isPickerOpen) {
                      setColorPickerConnId(null)
                    } else {
                      setColorDraft(connColor)
                      setColorPickerConnId(conn.id)
                    }
                  }}
                  style={{ border: 'none', background: isPickerOpen ? 'var(--color-warm-4)' : 'none', cursor: 'pointer', padding: 6, borderRadius: 6, color: isPickerOpen ? 'var(--color-warm-1)' : 'var(--color-text-muted)', flexShrink: 0, display: 'flex' }}
                  title={t('Verbindungsfarbe ändern')}
                >
                  <Palette size={14} />
                </button>
                <button
                  onClick={() => onDeleteConnection?.(conn.id)}
                  style={{ border: 'none', background: 'none', cursor: 'pointer', padding: 6, borderRadius: 6, color: '#C0392B', flexShrink: 0, display: 'flex' }}
                >
                  <Trash2 size={14} />
                </button>
              </div>
              )}
            </div>

            {/* Inline color picker */}
            {isOwner && isPickerOpen && (
              <div style={{ backgroundColor: 'var(--color-warm-4)', borderRadius: 12, padding: 14, marginBottom: 8 }}>
                <ColorSwatches colors={CONN_COLORS} selected={colorDraft} onSelect={hex => setColorDraft(hex)} />
                <button
                  onClick={async () => {
                    setColorSaving(true)
                    await onUpdateConnectionColor?.(conn.id, colorDraft)
                    setColorSaving(false)
                    setColorPickerConnId(null)
                  }}
                  disabled={colorSaving}
                  style={{
                    marginTop: 12, width: '100%',
                    padding: '10px 0', borderRadius: 10,
                    border: 'none', backgroundColor: colorSaving ? 'var(--color-fill)' : 'var(--color-accent)',
                    color: colorSaving ? 'var(--color-text-tertiary)' : 'var(--color-on-accent)', fontFamily: 'var(--font-ui)', fontSize: 13,
                    fontWeight: 600, cursor: colorSaving ? 'default' : 'pointer',
                  }}
                >
                  {colorSaving ? t('Wird gespeichert…') : t('Speichern')}
                </button>
              </div>
            )}
          </div>
        )
      })}

      {/* Connected places */}
      {myPlaceConnections.length > 0 && (
        <div style={{ marginTop: 8 }}>
          <h5 style={{ fontFamily: 'var(--font-ui)', fontSize: 11, fontWeight: 700, color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 8, marginTop: 4 }}>
            {t('Orte')}
          </h5>
          {myPlaceConnections.map(c => {
            const pl = places.find(p => p.id === c.place_id)
            if (!pl) return null
            const TYPE_EMOJIS = { sport: '🏋️', work: '💼', school: '🏫', church: '⛪', place: '📍', other: '🗺️' }
            return (
              <div key={c.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid var(--color-warm-3)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <div style={{ width: 24, height: 24, borderRadius: 6, backgroundColor: pl.color || '#8A7060', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, flexShrink: 0 }}>
                    {TYPE_EMOJIS[pl.type] || '📍'}
                  </div>
                  <span style={{ fontFamily: 'var(--font-ui)', fontSize: 14, color: 'var(--color-text)' }}>
                    {pl.name}
                  </span>
                  {c.context && (
                    <span style={{ fontFamily: 'var(--font-ui)', fontSize: 12, color: 'var(--color-text-muted)' }}>
                      {c.context}
                    </span>
                  )}
                </div>
                {isOwner && (
                <button
                  onClick={() => onDisconnectFromPlace?.(pl.id, person.id)}
                  style={{ border: 'none', background: 'none', cursor: 'pointer', padding: 6, borderRadius: 6, color: '#C0392B', flexShrink: 0, display: 'flex' }}
                  title={t('Verbindung zum Ort entfernen')}
                >
                  <Trash2 size={14} />
                </button>
                )}
              </div>
            )
          })}
        </div>
      )}

      {/* Add buttons */}
      {isOwner && !showAddSearch && !showNewPersonForm && (
        <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
          <button
            onClick={() => setShowAddSearch(true)}
            style={{ padding: '8px 14px', borderRadius: 10, border: '1.5px solid var(--color-warm-3)', background: 'none', fontFamily: 'var(--font-ui)', fontSize: 13, color: 'var(--color-warm-1)', cursor: 'pointer', fontWeight: 600 }}
          >
            {t('+ Verbindung')}
          </button>
          <button
            onClick={() => { setShowNewPersonForm(true); setNewPersonName('') }}
            style={{ padding: '8px 14px', borderRadius: 10, border: '1.5px solid transparent', background: 'var(--color-accent)', fontFamily: 'var(--font-ui)', fontSize: 13, color: 'var(--color-on-accent)', cursor: 'pointer', fontWeight: 600 }}
          >
            {t('+ Person hinzufügen')}
          </button>
        </div>
      )}

      {/* New person inline form */}
      {isOwner && showNewPersonForm && (
        <div style={{ marginTop: 10, backgroundColor: 'var(--color-warm-4)', borderRadius: 12, padding: 12 }}>
          <p style={{ fontFamily: 'var(--font-ui)', fontSize: 12, color: 'var(--color-text-muted)', marginBottom: 8, lineHeight: 1.5 }}>
            {t('Neue Person wird direkt mit')} <strong>{person.name}</strong>{t(' verbunden.')}
          </p>
          <input
            type="text"
            value={newPersonName}
            onChange={e => setNewPersonName(e.target.value)}
            placeholder={t('Name der Person…')}
            autoFocus
            style={{ ...inp, marginBottom: 10 }}
            onKeyDown={e => { if (e.key === 'Enter' && newPersonName.trim()) handleAddNewPerson() }}
          />
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              onClick={() => { setShowNewPersonForm(false); setNewPersonName('') }}
              style={{ flex: 1, padding: '9px 0', borderRadius: 10, border: '1px solid var(--color-warm-3)', background: 'none', fontFamily: 'var(--font-ui)', fontSize: 13, cursor: 'pointer', color: 'var(--color-text-muted)' }}
            >
              {t('Abbrechen')}
            </button>
            <button
              onClick={handleAddNewPerson}
              disabled={!newPersonName.trim() || addingNewPerson}
              style={{ flex: 2, padding: '9px 0', borderRadius: 10, border: 'none', backgroundColor: newPersonName.trim() && !addingNewPerson ? 'var(--color-accent)' : 'var(--color-fill)', color: newPersonName.trim() && !addingNewPerson ? 'var(--color-on-accent)' : 'var(--color-text-tertiary)', fontFamily: 'var(--font-ui)', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}
            >
              {addingNewPerson ? t('Wird hinzugefügt…') : t('Hinzufügen')}
            </button>
          </div>
        </div>
      )}

      {/* Inline search */}
      {isOwner && showAddSearch && (
        <div style={{ marginTop: 10, backgroundColor: 'var(--color-warm-4)', borderRadius: 12, padding: 12 }}>
          <input
            type="text"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder={t('Person suchen…')}
            autoFocus
            style={{ ...inp, marginBottom: 8 }}
          />
          {filteredPeople.length === 0 ? (
            <p style={{ fontFamily: 'var(--font-ui)', fontSize: 13, color: 'var(--color-text-light)' }}>
              {t('Keine weiteren Personen.')}
            </p>
          ) : (
            filteredPeople.map(p => (
              <button
                key={p.id}
                onClick={() => handleAddPerson(p)}
                style={{ display: 'block', width: '100%', textAlign: 'left', padding: '8px 10px', borderRadius: 8, border: 'none', backgroundColor: 'var(--color-white)', marginBottom: 4, fontFamily: 'var(--font-ui)', fontSize: 14, color: 'var(--color-text)', cursor: 'pointer' }}
              >
                {p.name}
              </button>
            ))
          )}
          <button
            onClick={() => { setShowAddSearch(false); setSearchQuery('') }}
            style={{ marginTop: 4, padding: '6px 12px', borderRadius: 8, border: 'none', background: 'none', fontFamily: 'var(--font-ui)', fontSize: 12, color: 'var(--color-text-muted)', cursor: 'pointer' }}
          >
            {t('Abbrechen')}
          </button>
        </div>
      )}

      {/* Inline label modal */}
      {isOwner && labelModal && (
        <>
          <div
            onClick={() => { setLabelModal(null); setLabelInput('') }}
            style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.5)', zIndex: 60 }}
          />
          <div style={{
            position: 'fixed', top: '50%', left: '50%',
            transform: 'translate(-50%, -50%)',
            backgroundColor: 'var(--color-white)',
            borderRadius: 16, padding: 24, width: 300, maxWidth: '90vw',
            zIndex: 70, boxShadow: '0 8px 32px rgba(0,0,0,0.18)',
          }}>
            <h3 style={{ fontFamily: 'var(--font-ui)', fontSize: 16, fontWeight: 700, color: 'var(--color-text)', marginBottom: 6 }}>
              {t('Verbindung hinzufügen')}
            </h3>
            <p style={{ fontFamily: 'var(--font-ui)', fontSize: 12, color: 'var(--color-text-muted)', marginBottom: 16, lineHeight: 1.5 }}>
              {person.name} ↔ {people.find(p => p.id === labelModal.targetId)?.name}
            </p>
            <input
              type="text"
              value={labelInput}
              onChange={e => setLabelInput(e.target.value)}
              placeholder={t('Wie sind sie verbunden? (optional)')}
              autoFocus
              style={{ ...inp, marginBottom: 14 }}
            />
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                onClick={() => handleCreateWithLabel(null)}
                style={{ flex: 1, padding: '10px 0', borderRadius: 10, border: '1px solid var(--color-warm-3)', background: 'none', fontFamily: 'var(--font-ui)', fontSize: 13, cursor: 'pointer', color: 'var(--color-text-muted)' }}
              >
                {t('Überspringen')}
              </button>
              <button
                onClick={() => handleCreateWithLabel(labelInput.trim())}
                style={{ flex: 2, padding: '10px 0', borderRadius: 10, border: 'none', backgroundColor: 'var(--color-accent)', color: 'var(--color-on-accent)', fontFamily: 'var(--font-ui)', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}
              >
                {t('Verbinden')}
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  )
}

// --- Location Section ---
// Standort + granulare Sichtbarkeit für "Oikos Verbindungen auf der Weltkarte".
// Speichert ausschließlich über onUpdate (→ useOikosMaps' updatePerson), NICHT
// direkt per supabase.update() wie handleSaveEdit — sonst bleibt der people-State
// des Hooks (der die Canvas-Darstellung treibt) nicht synchron.
function LocationSection({ person, onUpdate }) {
  const { t } = useT()
  const { friends } = useFriendships()
  const [savingAddr, setSavingAddr] = useState(false)
  const [visibility, setVisibility] = useState(person.location_visibility || 'private')
  const [selectedIds, setSelectedIds] = useState(person.location_visibility_user_ids || [])
  const [connectEnabled, setConnectEnabled] = useState(person.oikos_connect_enabled || false)

  const addrValue = person.location_lat != null && person.location_lng != null
    ? { shortName: person.location_address || person.name, lat: person.location_lat, lng: person.location_lng }
    : null

  async function handleSelectAddress(loc) {
    if (!loc?.lat || !loc?.lng) return
    setSavingAddr(true)
    try {
      await onUpdate?.({
        location_lat: loc.lat,
        location_lng: loc.lng,
        location_address: loc.address || null,
        location_street: loc.street || null,
        location_district: loc.district || null,
        location_city: loc.city || loc.shortName || null,
        location_country: loc.country || null,
      })
    } finally {
      setSavingAddr(false)
    }
  }

  function handleVisibilityChange(value) {
    setVisibility(value)
    onUpdate?.({ location_visibility: value })
  }

  function toggleFriendId(id) {
    const next = selectedIds.includes(id) ? selectedIds.filter(x => x !== id) : [...selectedIds, id]
    setSelectedIds(next)
    onUpdate?.({ location_visibility_user_ids: next })
  }

  function handleToggleConnect() {
    const next = !connectEnabled
    setConnectEnabled(next)
    onUpdate?.({ oikos_connect_enabled: next })
  }

  return (
    <div style={{ marginBottom: 8 }}>
      <h4 style={{ fontFamily: 'var(--font-ui)', fontSize: 13, fontWeight: 700, color: 'var(--color-text-muted)', marginBottom: 12, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
        {t('Standort')}
      </h4>

      <LazyAddressAutocomplete value={addrValue} onChange={handleSelectAddress} placeholder={t('Adresse eingeben…')} />
      <p style={{ fontFamily: 'var(--font-ui)', fontSize: 11, color: 'var(--color-text-muted)', margin: '6px 2px 14px' }}>
        {savingAddr ? t('Wird gespeichert…') : t('Wird per Google-Suche automatisch erkannt und gespeichert.')}
      </p>

      <div style={{ backgroundColor: 'var(--color-warm-4)', borderRadius: 12, padding: '10px 14px', marginBottom: 14, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <div>
          <p style={{ fontFamily: 'var(--font-ui)', fontSize: 13, fontWeight: 600, color: 'var(--color-text)', margin: 0 }}>
            {t('Oikos Verbinden')}
          </p>
          <p style={{ fontFamily: 'var(--font-ui)', fontSize: 11, color: 'var(--color-text-muted)', margin: '2px 0 0', lineHeight: 1.4 }}>
            {t('Schaltet den Standort für „Oikos Verbindungen anzeigen" auf der Weltkarte frei.')}
          </p>
        </div>
        <button onClick={handleToggleConnect} style={toggleTrack(connectEnabled)}>
          <div style={toggleThumb(connectEnabled)} />
        </button>
      </div>

      <p style={{ fontFamily: 'var(--font-ui)', fontSize: 11, fontWeight: 600, color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: '0.4px', margin: '0 0 8px' }}>
        {t('Wer darf den Standort sehen?')}
      </p>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {LOCATION_VISIBILITY_OPTIONS.map(opt => {
          const active = visibility === opt.value
          return (
            <button
              key={opt.value}
              onClick={() => handleVisibilityChange(opt.value)}
              style={{
                display: 'flex', alignItems: 'center', gap: 10,
                padding: '9px 12px', borderRadius: 10, cursor: 'pointer',
                border: `1.5px solid ${active ? 'var(--color-accent)' : 'var(--color-warm-3)'}`,
                backgroundColor: active ? 'var(--color-warm-4)' : 'var(--color-white)',
                fontFamily: 'var(--font-ui)', fontSize: 13, textAlign: 'left',
                color: active ? 'var(--color-warm-1)' : 'var(--color-text)',
                fontWeight: active ? 600 : 400,
              }}
            >
              <span>{opt.icon}</span>
              <span style={{ flex: 1 }}>{t(opt.label)}</span>
              {active && <span style={{ fontSize: 12 }}>●</span>}
            </button>
          )
        })}
      </div>

      {visibility === 'specific_include' && (
        <div style={{ marginTop: 10 }}>
          {friends.length === 0 ? (
            <p style={{ fontFamily: 'var(--font-ui)', fontSize: 12, color: 'var(--color-text-muted)' }}>
              {t('Noch keine verbundenen Geschwister.')}
            </p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {friends.map(f => {
                const uid = f.otherUser?.id
                const checked = selectedIds.includes(uid)
                return (
                  <label key={f.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '6px 0', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleFriendId(uid)}
                      style={{ width: 16, height: 16, accentColor: 'var(--color-warm-1)', cursor: 'pointer' }}
                    />
                    <span style={{ fontFamily: 'var(--font-ui)', fontSize: 13, color: 'var(--color-text)' }}>
                      {f.otherUser?.full_name || f.otherUser?.username}
                    </span>
                  </label>
                )
              })}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

// --- Account Linking Section ---
function AccountLinkingSection({ person, linkedProfile, onLinkAccount, onUnlinkAccount, onUpdateOverlay, onOverlayPreview, overlayData = [], isOwner = true }) {
  const { t } = useT()
  const navigate = useNavigate()
  const [showSearch, setShowSearch] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [searchResults, setSearchResults] = useState([])
  const [searching, setSearching] = useState(false)
  const [confirmUnlink, setConfirmUnlink] = useState(false)

  // Overlay state (initialized from person props)
  const [overlayEnabled, setOverlayEnabled] = useState((person.overlay_map_ids?.length ?? 0) > 0)
  const [jimMaps, setJimMaps] = useState([])
  const [loadingMaps, setLoadingMaps] = useState(false)
  const [selectedMapIds, setSelectedMapIds] = useState(person.overlay_map_ids || [])
  const [showChristian, setShowChristian] = useState(person.overlay_show_christian !== false)
  const [showNonChristian, setShowNonChristian] = useState(person.overlay_show_non_christian !== false)

  async function handleSearch(query) {
    setSearchQuery(query)
    if (!query.trim()) { setSearchResults([]); return }
    setSearching(true)
    // Komma, Klammern & Co. sind Steuerzeichen im PostgREST-or()-Filter
    const safe = query.trim().replace(/[,()%*\\"]/g, ' ')
    const { data } = await supabase
      .from('profiles')
      .select('id, full_name, username, avatar_url')
      .or(`username.ilike.%${safe}%,full_name.ilike.%${safe}%`)
      .limit(8)
    setSearchResults(data || [])
    setSearching(false)
  }

  function handleSelectProfile(profile) {
    onLinkAccount?.(person.id, profile.id)
    setShowSearch(false)
    setSearchQuery('')
    setSearchResults([])
  }

  async function loadJimMaps() {
    if (!person.linked_user_id) return
    setLoadingMaps(true)
    const { data } = await supabase
      .from('oikos_maps')
      .select('id, name, visibility')
      .eq('user_id', person.linked_user_id)
      .neq('visibility', 'private')
    setJimMaps(data || [])
    setLoadingMaps(false)
  }

  function handleToggleOverlay(val) {
    setOverlayEnabled(val)
    if (!val) {
      setSelectedMapIds([])
      onUpdateOverlay?.(person.id, { overlay_map_ids: [], overlay_show_christian: true, overlay_show_non_christian: true })
    } else {
      loadJimMaps()
    }
  }

  function handleToggleMap(mapId) {
    const next = selectedMapIds.includes(mapId)
      ? selectedMapIds.filter(id => id !== mapId)
      : [...selectedMapIds, mapId]
    setSelectedMapIds(next)
    onUpdateOverlay?.(person.id, { overlay_map_ids: next, overlay_show_christian: showChristian, overlay_show_non_christian: showNonChristian })
  }

  function handleToggleChristian(val) {
    setShowChristian(val)
    if (selectedMapIds.length > 0) {
      onUpdateOverlay?.(person.id, { overlay_map_ids: selectedMapIds, overlay_show_christian: val, overlay_show_non_christian: showNonChristian })
    }
  }

  function handleToggleNonChristian(val) {
    setShowNonChristian(val)
    if (selectedMapIds.length > 0) {
      onUpdateOverlay?.(person.id, { overlay_map_ids: selectedMapIds, overlay_show_christian: showChristian, overlay_show_non_christian: val })
    }
  }

  if (person.linked_user_id && linkedProfile) {
    return (
      <div style={{ marginBottom: 8 }}>
        <h4 style={{ fontFamily: 'var(--font-ui)', fontSize: 13, fontWeight: 700, color: 'var(--color-text-muted)', marginBottom: 12, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
          {t('Oikos Connect Account')}
        </h4>

        {/* Profile row */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
          <div style={{ width: 32, height: 32, borderRadius: '50%', backgroundColor: 'var(--color-warm-1)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--color-bg)', fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: 700, flexShrink: 0, overflow: 'hidden' }}>
            {linkedProfile.avatar_url
              ? <img src={linkedProfile.avatar_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              : getInitials(linkedProfile.full_name || linkedProfile.username || '?')
            }
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontFamily: 'var(--font-ui)', fontSize: 14, color: 'var(--color-text)', fontWeight: 600 }}>
              {linkedProfile.full_name || linkedProfile.username}
            </div>
            {linkedProfile.username && (
              <div style={{ fontFamily: 'var(--font-ui)', fontSize: 12, color: 'var(--color-text-muted)' }}>@{linkedProfile.username}</div>
            )}
          </div>
          <button
            onClick={() => navigate(`/user/${person.linked_user_id}`)}
            style={{ padding: '7px 12px', borderRadius: 10, border: '1.5px solid var(--color-warm-3)', background: 'none', fontFamily: 'var(--font-ui)', fontSize: 12, color: 'var(--color-warm-1)', cursor: 'pointer', fontWeight: 600, whiteSpace: 'nowrap' }}
          >
            {t('Profil →')}
          </button>
        </div>

        <LinkedProfilePreview
          person={person}
          linkedProfile={linkedProfile}
          isOwner={isOwner}
          overlayData={overlayData}
          onOverlayPreview={onOverlayPreview}
        />

        {/* OIKOS einblenden toggle — nur für den Besitzer konfigurierbar */}
        {isOwner && (
        <div style={{ backgroundColor: 'var(--color-warm-4)', borderRadius: 12, padding: '10px 14px', marginBottom: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: overlayEnabled ? 10 : 0 }}>
            <span style={{ fontFamily: 'var(--font-ui)', fontSize: 13, fontWeight: 600, color: 'var(--color-text)' }}>
              {t('Oikos Connect einblenden')}
            </span>
            <button onClick={() => handleToggleOverlay(!overlayEnabled)} style={toggleTrack(overlayEnabled)}>
              <div style={toggleThumb(overlayEnabled)} />
            </button>
          </div>

          {/* Map picker */}
          {overlayEnabled && (
            <div>
              {loadingMaps && (
                <p style={{ fontFamily: 'var(--font-ui)', fontSize: 12, color: 'var(--color-text-muted)', margin: '0 0 8px' }}>
                  {t('Lade Maps…')}
                </p>
              )}
              {!loadingMaps && jimMaps.length === 0 && (
                <p style={{ fontFamily: 'var(--font-ui)', fontSize: 12, color: 'var(--color-text-muted)', margin: '0 0 8px' }}>
                  {t('Keine öffentlichen Maps verfügbar.')}
                </p>
              )}
              {!loadingMaps && jimMaps.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: selectedMapIds.length > 0 ? 10 : 0 }}>
                  <p style={{ fontFamily: 'var(--font-ui)', fontSize: 11, fontWeight: 600, color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: '0.4px', margin: '0 0 4px' }}>
                    {t('Maps auswählen')}
                  </p>
                  {jimMaps.map(m => {
                    const isSelected = selectedMapIds.includes(m.id)
                    return (
                      <button
                        key={m.id}
                        onClick={() => handleToggleMap(m.id)}
                        style={{
                          display: 'flex', alignItems: 'center', gap: 8,
                          padding: '8px 12px', borderRadius: 10,
                          border: `1.5px solid ${isSelected ? 'var(--color-accent)' : 'var(--color-warm-3)'}`,
                          backgroundColor: isSelected ? 'var(--color-accent)' : 'var(--color-white)',
                          color: isSelected ? 'var(--color-on-accent)' : 'var(--color-text)',
                          fontFamily: 'var(--font-ui)', fontSize: 13,
                          fontWeight: isSelected ? 600 : 400,
                          cursor: 'pointer', textAlign: 'left',
                        }}
                      >
                        <span style={{ fontSize: 13 }}>{isSelected ? '✓' : '○'}</span>
                        <span style={{ fontSize: 14 }}>🗺</span>
                        {m.name}
                      </button>
                    )
                  })}
                </div>
              )}

              {/* Christ / Nicht Christ filter */}
              {selectedMapIds.length > 0 && (
                <div>
                  <p style={{ fontFamily: 'var(--font-ui)', fontSize: 11, fontWeight: 600, color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: '0.4px', margin: '0 0 8px' }}>
                    {t('Anzeigen')}
                  </p>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      onClick={() => handleToggleChristian(!showChristian)}
                      style={{
                        display: 'flex', alignItems: 'center', gap: 6, flex: 1,
                        padding: '8px 10px', borderRadius: 10, cursor: 'pointer',
                        border: `1.5px solid ${showChristian ? 'var(--color-accent)' : 'var(--color-warm-3)'}`,
                        backgroundColor: showChristian ? 'var(--color-accent-light)' : 'var(--color-white)',
                        color: showChristian ? 'var(--color-accent-dark)' : 'var(--color-text-muted)',
                        fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: showChristian ? 600 : 400,
                      }}
                    >
                      <span style={{ fontSize: 16 }}>{showChristian ? '✓' : '○'}</span>
                      {t('Christ 🌿')}
                    </button>
                    <button
                      onClick={() => handleToggleNonChristian(!showNonChristian)}
                      style={{
                        display: 'flex', alignItems: 'center', gap: 6, flex: 1,
                        padding: '8px 10px', borderRadius: 10, cursor: 'pointer',
                        border: `1.5px solid ${showNonChristian ? 'var(--color-gold)' : 'var(--color-warm-3)'}`,
                        backgroundColor: showNonChristian ? 'var(--color-gold-light)' : 'var(--color-white)',
                        color: showNonChristian ? 'var(--color-gold-text)' : 'var(--color-text-muted)',
                        fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: showNonChristian ? 600 : 400,
                      }}
                    >
                      <span style={{ fontSize: 16 }}>{showNonChristian ? '✓' : '○'}</span>
                      {t('Noch nicht 🌱')}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
        )}

        {/* Unlink — nur der Besitzer darf die Verknüpfung lösen */}
        {isOwner && (!confirmUnlink ? (
          <button
            onClick={() => setConfirmUnlink(true)}
            style={{ padding: '5px 10px', borderRadius: 8, border: 'none', background: 'none', fontFamily: 'var(--font-ui)', fontSize: 12, color: '#C0392B', cursor: 'pointer' }}
          >
            {t('Verknüpfung aufheben')}
          </button>
        ) : (
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <span style={{ fontFamily: 'var(--font-ui)', fontSize: 12, color: 'var(--color-text-muted)' }}>{t('Wirklich aufheben?')}</span>
            <button
              onClick={() => { onUnlinkAccount?.(person.id); setConfirmUnlink(false); setOverlayEnabled(false); setSelectedMapIds([]) }}
              style={{ padding: '5px 10px', borderRadius: 8, border: 'none', backgroundColor: '#C0392B', color: 'white', fontFamily: 'var(--font-ui)', fontSize: 12, cursor: 'pointer' }}
            >
              {t('Ja')}
            </button>
            <button
              onClick={() => setConfirmUnlink(false)}
              style={{ padding: '5px 10px', borderRadius: 8, border: '1px solid var(--color-warm-3)', background: 'none', fontFamily: 'var(--font-ui)', fontSize: 12, cursor: 'pointer' }}
            >
              {t('Nein')}
            </button>
          </div>
        ))}
      </div>
    )
  }

  // Nicht verknüpft: Verknüpfen-UI ist eine reine Besitzer-Aktion
  if (!isOwner) return null

  return (
    <div style={{ marginBottom: 8 }}>
      <h4 style={{ fontFamily: 'var(--font-ui)', fontSize: 13, fontWeight: 700, color: 'var(--color-text-muted)', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
        {t('Oikos Connect Account')}
      </h4>
      <p style={{ fontFamily: 'var(--font-ui)', fontSize: 14, color: 'var(--color-text-muted)', marginBottom: 10 }}>
        {t('Hat {name} einen Oikos-Connect-Account?', { name: person.name })}
      </p>
      {!showSearch ? (
        <button
          onClick={() => setShowSearch(true)}
          style={{ padding: '8px 16px', borderRadius: 10, border: '1.5px solid var(--color-warm-1)', background: 'none', fontFamily: 'var(--font-ui)', fontSize: 13, color: 'var(--color-warm-1)', cursor: 'pointer', fontWeight: 600 }}
        >
          {t('Account verknüpfen')}
        </button>
      ) : (
        <div style={{ backgroundColor: 'var(--color-warm-4)', borderRadius: 12, padding: 12 }}>
          <input
            type="text"
            value={searchQuery}
            onChange={e => handleSearch(e.target.value)}
            placeholder={t('Benutzername oder Name suchen…')}
            autoFocus
            style={{ ...inp, marginBottom: 8 }}
          />
          {searching && (
            <p style={{ fontFamily: 'var(--font-ui)', fontSize: 12, color: 'var(--color-text-muted)' }}>{t('Suche…')}</p>
          )}
          {!searching && searchResults.map(profile => (
            <button
              key={profile.id}
              onClick={() => handleSelectProfile(profile)}
              style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', padding: '8px 10px', borderRadius: 8, border: 'none', backgroundColor: 'var(--color-white)', marginBottom: 4, cursor: 'pointer', textAlign: 'left' }}
            >
              <div style={{ width: 28, height: 28, borderRadius: '50%', backgroundColor: 'var(--color-warm-1)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--color-bg)', fontFamily: 'var(--font-ui)', fontSize: 11, fontWeight: 700, flexShrink: 0, overflow: 'hidden' }}>
                {profile.avatar_url
                  ? <img src={profile.avatar_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  : getInitials(profile.full_name || profile.username || '?')
                }
              </div>
              <div>
                <div style={{ fontFamily: 'var(--font-ui)', fontSize: 13, color: 'var(--color-text)', fontWeight: 600 }}>
                  {profile.full_name || profile.username}
                </div>
                {profile.username && (
                  <div style={{ fontFamily: 'var(--font-ui)', fontSize: 11, color: 'var(--color-text-muted)' }}>
                    @{profile.username}
                  </div>
                )}
              </div>
            </button>
          ))}
          <button
            onClick={() => { setShowSearch(false); setSearchQuery(''); setSearchResults([]) }}
            style={{ marginTop: 4, padding: '6px 12px', borderRadius: 8, border: 'none', background: 'none', fontFamily: 'var(--font-ui)', fontSize: 12, color: 'var(--color-text-muted)', cursor: 'pointer' }}
          >
            {t('Abbrechen')}
          </button>
        </div>
      )}
    </div>
  )
}

function LazyAddressAutocomplete(props) {
  return (
    <Suspense fallback={<div style={{ height: 44, borderRadius: 10, background: 'var(--color-bg-secondary)' }} />}>
      <AddressAutocomplete {...props} />
    </Suspense>
  )
}

export default function PersonDetailSheet({
  person: initialPerson,
  onClose,
  onDelete,
  onUpdate,
  connections = [],
  people = [],
  overlayData = [],
  mapOwnerName,
  ownerDisconnected = false,
  onOwnerDisconnect,
  onDeleteConnection,
  onCreateConnection,
  onUpdateConnectionColor,
  onAddConnectedPerson,
  linkedProfile,
  onLinkAccount,
  onUnlinkAccount,
  onUpdateOverlay,
  onOverlayPreview,
  placeConnections = [],
  places = [],
  onDisconnectFromPlace,
  onCleanup,
}) {
  const { t } = useT()
  const { user } = useAuth()
  const { showToast } = useToast()
  const [person, setPerson] = useState(initialPerson)
  const [editMode, setEditMode] = useState(false)
  const [showColorPanel, setShowColorPanel] = useState(false)
  const [circleColorDraft, setCircleColorDraft] = useState(initialPerson.circle_color || '#E8E4DC')
  const [nameColorDraft, setNameColorDraft] = useState(initialPerson.name_color || '#3A2E24')
  const [colorSaving, setColorSaving] = useState(false)
  const [cleaningUp, setCleaningUp] = useState(false)

  async function handleCleanup() {
    if (cleaningUp) return
    setCleaningUp(true)
    try {
      await onCleanup?.(person.id)
      showToast(t('Verbindungen im Kreis angeordnet'))
    } finally {
      setCleaningUp(false)
    }
  }

  const isOwner = user?.id === person.user_id
  const connectedCount = connections.filter(c => c.source_person_id === person.id || c.target_person_id === person.id).length
  const relBadge = BADGE_COLORS[person.relationship_type] || null
  const currentStageNum = person.impact_stage || 1
  const stageName = tr(['Freisetzung', 'Meine Rolle', 'Empathie', 'Perspektive', 'Wortkraft', 'Kontinuität'][currentStageNum - 1])

  async function handleDelete() {
    if (!window.confirm(t('„{name}" wirklich löschen?', { name: person.name }))) return
    onDelete()
  }

  async function handleSaveEdit(updates) {
    try {
      const { data, error } = await supabase
        .from('oikos_people')
        .update(updates)
        .eq('id', person.id)
        .select().single()
      if (error) throw error
      setPerson(p => ({ ...p, ...data }))
      setEditMode(false)
      showToast(t('Änderungen gespeichert'))
    } catch {
      showToast(t('Fehler beim Speichern'), 'error')
    }
  }

  async function handleSaveColors() {
    setColorSaving(true)
    const updates = { circle_color: circleColorDraft, name_color: nameColorDraft }
    setPerson(p => ({ ...p, ...updates }))
    // Optimistic update to map — DB error silently ignored if columns don't exist yet
    onUpdate?.(updates).catch(() => {})
    showToast(t('Farben gespeichert'))
    setColorSaving(false)
  }

  return (
    <>
      <div onClick={onClose} style={backdrop} />
      <div style={sheet}>
        {/* Handle */}
        <SheetHandle onClose={onClose} margin="0 auto 18px" />

        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: editMode ? 16 : 20 }}>
          <div style={{ display: 'flex', gap: 14, alignItems: 'flex-start', flex: 1 }}>
            {/* Avatar */}
            <div style={{
              width: 52, height: 52, borderRadius: '50%', flexShrink: 0,
              backgroundColor: person.is_christian ? 'var(--color-accent)' : 'var(--color-warm-1)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              color: 'var(--color-bg)', fontFamily: 'var(--font-ui)', fontSize: 16, fontWeight: 700,
            }}>
              {getInitials(person.name)}
            </div>

            <div style={{ flex: 1, minWidth: 0 }}>
              <h3 style={{ fontFamily: 'var(--font-ui)', fontSize: 20, fontWeight: 700, color: 'var(--color-text)', marginBottom: 6, lineHeight: 1.2 }}>
                {person.name}
              </h3>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {person.relationship_type && (
                  <span style={{ fontFamily: 'var(--font-ui)', fontSize: 11, fontWeight: 600, padding: '3px 8px', borderRadius: 20, backgroundColor: relBadge?.bg || 'var(--color-warm-4)', color: relBadge?.color || 'var(--color-text-muted)' }}>
                    {t(person.relationship_type)}
                  </span>
                )}
                <span style={{ fontFamily: 'var(--font-ui)', fontSize: 11, fontWeight: 600, padding: '3px 8px', borderRadius: 20, backgroundColor: person.is_christian ? 'var(--color-accent-light)' : 'var(--color-warm-4)', color: person.is_christian ? 'var(--color-accent-dark)' : 'var(--color-text-muted)' }}>
                  {person.is_christian ? t('Christ 🌿') : t('Noch nicht 🌱')}
                </span>
                <span style={{ fontFamily: 'var(--font-ui)', fontSize: 11, fontWeight: 600, padding: '3px 8px', borderRadius: 20, backgroundColor: 'var(--color-gold-light)', color: 'var(--color-gold-text)' }}>
                  {t('Stufe {n}', { n: currentStageNum })} – {stageName}
                </span>
              </div>
            </div>
          </div>

          {/* Buttons */}
          <div style={{ display: 'flex', gap: 4, marginLeft: 8 }}>
            {isOwner && !editMode && (
              <button
                onClick={() => setShowColorPanel(v => !v)}
                style={{ ...iconBtn, backgroundColor: showColorPanel ? 'var(--color-warm-4)' : 'transparent' }}
                title={t('Farben anpassen')}
              >
                <Palette size={16} color={showColorPanel ? 'var(--color-warm-1)' : 'var(--color-text-muted)'} />
              </button>
            )}
            {isOwner && !editMode && (
              <button onClick={() => setEditMode(true)} style={iconBtn} title={t('Bearbeiten')}>
                <Pencil size={16} color="var(--color-text-muted)" />
              </button>
            )}
            {isOwner && !editMode && connectedCount > 1 && (
              <button onClick={handleCleanup} disabled={cleaningUp} style={{ ...iconBtn, opacity: cleaningUp ? 0.6 : 1 }} title={t('Verbundene Personen im Kreis anordnen')}>
                <Wand2 size={16} color="var(--color-text-muted)" />
              </button>
            )}
            <button onClick={onClose} style={iconBtn}>
              <X size={18} color="var(--color-text-muted)" />
            </button>
          </div>
        </div>

        {/* Color Panel */}
        {showColorPanel && !editMode && (
          <div style={{ backgroundColor: 'var(--color-warm-4)', borderRadius: 16, padding: 16, marginBottom: 16 }}>
            {/* Kreisfarbe */}
            <div style={{ marginBottom: 16 }}>
              <p style={{ fontFamily: 'var(--font-ui)', fontSize: 11, fontWeight: 700, color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em', margin: '0 0 10px' }}>
                {t('Kreisfarbe')}
              </p>
              <ColorSwatches
                colors={CIRCLE_COLORS}
                selected={circleColorDraft}
                onSelect={hex => {
                  setCircleColorDraft(hex)
                  setPerson(p => ({ ...p, circle_color: hex }))
                }}
              />
            </div>
            {/* Namensfarbe */}
            <div style={{ marginBottom: 16 }}>
              <p style={{ fontFamily: 'var(--font-ui)', fontSize: 11, fontWeight: 700, color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em', margin: '0 0 10px' }}>
                {t('Namensfarbe')}
              </p>
              <ColorSwatches
                colors={NAME_COLORS}
                selected={nameColorDraft}
                onSelect={hex => {
                  setNameColorDraft(hex)
                  setPerson(p => ({ ...p, name_color: hex }))
                }}
              />
            </div>
            <button
              onClick={handleSaveColors}
              disabled={colorSaving}
              style={{
                width: '100%', padding: '11px 0', borderRadius: 10,
                border: 'none', backgroundColor: colorSaving ? 'var(--color-fill)' : 'var(--color-accent)',
                color: colorSaving ? 'var(--color-text-tertiary)' : 'var(--color-on-accent)', fontFamily: 'var(--font-ui)', fontSize: 13,
                fontWeight: 600, cursor: colorSaving ? 'default' : 'pointer',
              }}
            >
              {colorSaving ? t('Wird gespeichert…') : t('Speichern')}
            </button>
          </div>
        )}

        {/* Edit Form */}
        {editMode && (
          <EditPersonForm person={person} onSave={handleSaveEdit} onCancel={() => setEditMode(false)} />
        )}

        {/* Beschreibung */}
        {!editMode && person.notes && (
          <p style={{ fontFamily: 'var(--font-ui)', fontStyle: 'italic', fontSize: 14, color: 'var(--color-text-muted)', lineHeight: 1.6, marginBottom: 20, padding: '10px 14px', backgroundColor: 'var(--color-warm-4)', borderRadius: 12 }}>
            {person.notes}
          </p>
        )}

        {/* OIKOS Account Verknüpfung */}
        <div>
          <AccountLinkingSection
            person={person}
            linkedProfile={linkedProfile}
            onLinkAccount={(personId, profileId) => {
              onLinkAccount?.(personId, profileId)
              setPerson(p => ({ ...p, linked_user_id: profileId }))
            }}
            onUnlinkAccount={(personId) => {
              onUnlinkAccount?.(personId)
              setPerson(p => ({ ...p, linked_user_id: null, overlay_map_id: null }))
            }}
            onUpdateOverlay={onUpdateOverlay}
            onOverlayPreview={onOverlayPreview}
            overlayData={overlayData}
            isOwner={isOwner}
          />
        </div>

        <div style={{ height: 1, backgroundColor: 'var(--color-warm-3)', marginBottom: 20 }} />

        {/* Gebetsanliegen */}
        <div>
          <PrayerRequestsSection personId={person.id} isOwner={isOwner} />
        </div>

        <div style={{ height: 1, backgroundColor: 'var(--color-warm-3)', marginBottom: 20 }} />

        {/* Eingesprochene Gebete (nur für einen selbst) */}
        {isOwner && (
          <>
            <VoicePrayersSection personId={person.id} personName={person.name} />
            <div style={{ height: 1, backgroundColor: 'var(--color-warm-3)', marginBottom: 20 }} />
          </>
        )}

        {/* Story-Line */}
        <div>
          <StoryLineSection personId={person.id} isOwner={isOwner} />
        </div>

        <div style={{ height: 1, backgroundColor: 'var(--color-warm-3)', marginBottom: 20 }} />

        {/* Impact Map */}
        <div>
          <ImpactMapSection
            personId={person.id} isOwner={isOwner} personName={person.name}
            impactStage={person.impact_stage}
            onStageCompleted={(nextStage) => {
              setPerson(p => ({ ...p, impact_stage: nextStage }))
              onUpdate?.({ impact_stage: nextStage })
            }}
          />
        </div>

        <div style={{ height: 1, backgroundColor: 'var(--color-warm-3)', marginBottom: 20 }} />

        {/* Verbindungen */}
        <ConnectionsSection
          person={person}
          people={people}
          overlayData={overlayData}
          connections={connections}
          mapOwnerName={mapOwnerName}
          ownerDisconnected={ownerDisconnected}
          onOwnerDisconnect={onOwnerDisconnect}
          onDeleteConnection={onDeleteConnection}
          onCreateConnection={onCreateConnection}
          onUpdateConnectionColor={onUpdateConnectionColor}
          onAddConnectedPerson={onAddConnectedPerson}
          onDeletePerson={onDelete}
          placeConnections={placeConnections}
          places={places}
          onDisconnectFromPlace={onDisconnectFromPlace}
          isOwner={isOwner}
        />

        {/* Standort (für "Oikos Verbindungen anzeigen" auf der Weltkarte) */}
        {isOwner && (
          <>
            <div style={{ height: 1, backgroundColor: 'var(--color-warm-3)', marginBottom: 20 }} />
            <div>
              <LocationSection
                person={person}
                onUpdate={(updates) => {
                  setPerson(p => ({ ...p, ...updates }))
                  return onUpdate?.(updates)
                }}
              />
            </div>
          </>
        )}

        {/* Person löschen */}
        {isOwner && (
          <button onClick={handleDelete} style={{ width: '100%', padding: '12px 0', borderRadius: 12, border: '1px solid #E8C0B8', background: 'none', fontFamily: 'var(--font-ui)', fontSize: 14, color: '#C0392B', cursor: 'pointer', marginTop: 8 }}>
            {t('Person aus Map entfernen')}
          </button>
        )}
      </div>
    </>
  )
}

const backdrop = { position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.5)', backdropFilter: 'blur(3px)', zIndex: 40 }
const sheet = {
  position: 'fixed', bottom: 12,
  left: '50%', transform: 'translateX(-50%)',
  width: 'calc(100% - 24px)', maxWidth: 480,
  backgroundColor: 'var(--color-surface-blur)',
  backdropFilter: 'blur(20px)',
  WebkitBackdropFilter: 'blur(20px)',
  border: '1px solid var(--color-border)',
  borderRadius: 32,
  zIndex: 50, maxHeight: 'calc(90dvh - 24px - env(safe-area-inset-top, 0px))', overflowY: 'auto',
  padding: '20px 24px calc(80px + env(safe-area-inset-bottom, 0px))',
  boxShadow: '0 24px 48px -12px rgba(0,0,0,0.25), 0 0 0 1px rgba(232, 213, 183, 0.3)',
  animation: 'sheetSlideUp 0.4s cubic-bezier(0.16, 1, 0.3, 1)',
}
const iconBtn = { border: 'none', background: 'none', cursor: 'pointer', padding: 6, borderRadius: 8 }
const lbl = { display: 'block', fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: 500, color: 'var(--color-text-muted)', marginBottom: 6 }
const inp = { width: '100%', padding: '10px 12px', borderRadius: 10, border: '1.5px solid var(--color-warm-3)', backgroundColor: 'var(--color-white)', fontFamily: 'var(--font-ui)', fontSize: 14, color: 'var(--color-text)', display: 'block', boxSizing: 'border-box' }
const toggleTrack = (on) => ({ width: 42, height: 24, borderRadius: 12, backgroundColor: on ? 'var(--color-accent)' : 'var(--color-warm-3)', border: 'none', cursor: 'pointer', position: 'relative', transition: 'background-color 0.2s' })
const toggleThumb = (on) => ({ position: 'absolute', top: 2, left: on ? 20 : 2, width: 20, height: 20, borderRadius: '50%', backgroundColor: 'white', transition: 'left 0.2s' })
