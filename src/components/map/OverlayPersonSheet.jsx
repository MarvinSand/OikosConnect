import { useState, useEffect } from 'react'
import { X } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import PrayerRequestsSection from '../person/PrayerRequestsSection'
import ImpactMapSection from '../person/ImpactMapSection'
import StoryLineSection from '../person/StoryLineSection'
import LinkedProfilePreview from './LinkedProfilePreview'
import { useT } from '../../i18n'
import SheetHandle from '../common/SheetHandle'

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

const STAGE_NAMES = ['Freisetzung', 'Meine Rolle', 'Empathie', 'Perspektive', 'Wortkraft', 'Kontinuität']

export default function OverlayPersonSheet({
  person: initialPerson,
  onClose,
  hostConnections = [],
  hostPeople = [],
  hostOverlayData = [],
  mapName,
}) {
  const { t } = useT()
  const navigate = useNavigate()
  const [person, setPerson] = useState(initialPerson)
  const [connections, setConnections] = useState([])
  const [mapPeople, setMapPeople] = useState([])
  const [linkedProfile, setLinkedProfile] = useState(null)

  // Load full person data + connections when sheet opens
  useEffect(() => {
    if (!initialPerson?.id) return

    // Fetch full person record
    supabase
      .from('oikos_people')
      .select('id, name, is_christian, impact_stage, relationship_type, notes, map_id, linked_user_id')
      .eq('id', initialPerson.id)
      .single()
      .then(({ data }) => {
        if (data) setPerson(data)
      })
  }, [initialPerson?.id])

  // Verlinkter OIKOS-Account dieser (fremden) Overlay-Person — genau wie bei
  // den eigenen Personen soll man von hier aus zum Profil springen können.
  useEffect(() => {
    if (!person?.linked_user_id) { setLinkedProfile(null); return }
    supabase
      .from('profiles')
      .select('id, full_name, username, avatar_url, bio_text, bio, city, country, church_name, show_bio, show_city, show_church, has_location')
      .eq('id', person.linked_user_id)
      .single()
      .then(({ data }) => setLinkedProfile(data || null))
  }, [person?.linked_user_id])

  // Load connections and sibling people once we have map_id
  useEffect(() => {
    if (!person?.map_id) return

    Promise.all([
      supabase
        .from('oikos_connections')
        .select('id, source_person_id, target_person_id, label')
        .eq('map_id', person.map_id),
      supabase
        .from('oikos_people')
        .select('id, name')
        .eq('map_id', person.map_id),
    ]).then(([connRes, peopleRes]) => {
      setConnections(connRes.data || [])
      setMapPeople(peopleRes.data || [])
    })
  }, [person?.map_id])

  if (!person) return null

  const relBadge = BADGE_COLORS[person.relationship_type] || null
  const stageNum = person.impact_stage || 1
  const stageName = STAGE_NAMES[stageNum - 1]

  // Own-map connections
  const myConnections = connections.filter(
    c => c.source_person_id === person.id || c.target_person_id === person.id
  )

  // Host-map connections (e.g. connections created by the viewing user between overlay persons)
  const myHostConnections = hostConnections.filter(
    c => c.source_person_id === person.id || c.target_person_id === person.id
  )

  // All connections to display (deduplicated by id)
  const allConnections = [
    ...myConnections,
    ...myHostConnections.filter(hc => !myConnections.find(c => c.id === hc.id)),
  ]

  function getOtherPerson(conn) {
    const otherId = conn.source_person_id === person.id ? conn.target_person_id : conn.source_person_id
    // Own map
    const ownMapPerson = mapPeople.find(p => p.id === otherId)
    if (ownMapPerson) return ownMapPerson
    // Host map main people
    const hostMain = hostPeople.find(p => p.id === otherId)
    if (hostMain) return hostMain
    // Host map overlay people
    for (const od of hostOverlayData) {
      const found = od.persons.find(op => op.id === otherId)
      if (found) return found
    }
    return undefined
  }

  return (
    <>
      {/* Backdrop */}
      <div
        onClick={onClose}
        style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.5)', backdropFilter: 'blur(3px)', zIndex: 40 }}
      />

      {/* Sheet */}
      <div style={{
        position: 'fixed', bottom: 12,
        left: '50%', transform: 'translateX(-50%)',
        width: 'calc(100% - 24px)', maxWidth: 480,
        backgroundColor: 'var(--color-surface-blur)',
        backdropFilter: 'blur(20px)',
        WebkitBackdropFilter: 'blur(20px)',
        border: '1px solid var(--color-border)',
        borderRadius: 32,
        zIndex: 50,
        maxHeight: 'calc(90vh - 24px)',
        display: 'flex', flexDirection: 'column',
        boxShadow: '0 24px 48px -12px rgba(0,0,0,0.25), 0 0 0 1px rgba(232, 213, 183, 0.3)',
        animation: 'sheetSlideUp 0.4s cubic-bezier(0.16, 1, 0.3, 1)',
      }}>
        {/* Handle */}
        <div style={{ display: 'flex', justifyContent: 'center', padding: '10px 0 4px', flexShrink: 0 }}>
          <SheetHandle onClose={onClose} margin="0" />
        </div>

        {/* Scrollable content */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '16px 20px calc(88px + env(safe-area-inset-bottom, 0px))' }}>

          {/* Header */}
          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 20 }}>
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
                <h3 style={{ fontFamily: 'var(--font-ui)', fontSize: 20, fontWeight: 700, color: 'var(--color-text)', marginBottom: 2, lineHeight: 1.2 }}>
                  {person.name}
                </h3>
                {mapName && (
                  <p style={{ fontFamily: 'var(--font-ui)', fontSize: 12, color: 'var(--color-text-muted)', fontStyle: 'italic', marginBottom: 6 }}>
                    {t('aus Karte „{name}"', { name: mapName })}
                  </p>
                )}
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
                    {t('Stufe {n}', { n: stageNum })} – {t(stageName)}
                  </span>
                </div>
              </div>
            </div>

            <button
              onClick={onClose}
              style={{ border: 'none', background: 'none', cursor: 'pointer', padding: 6, borderRadius: 8, flexShrink: 0, marginLeft: 8 }}
            >
              <X size={18} color="var(--color-text-muted)" />
            </button>
          </div>

          {/* Oikos Connect Account — verlinkter Account dieser Person, mit denselben
              Profildetails wie bei eigenen Personen (PersonDetailSheet/AccountLinkingSection) */}
          {person.linked_user_id && linkedProfile && (
            <div style={{ marginBottom: 20 }}>
              <h4 style={{ fontFamily: 'var(--font-ui)', fontSize: 13, fontWeight: 700, color: 'var(--color-text-muted)', marginBottom: 12, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                {t('Oikos Connect Account')}
              </h4>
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
                isOwner={false}
                showMapsSection={false}
              />
            </div>
          )}

          {/* Notes */}
          {person.notes && (
            <p style={{ fontFamily: 'var(--font-ui)', fontStyle: 'italic', fontSize: 14, color: 'var(--color-text-muted)', lineHeight: 1.6, marginBottom: 20, padding: '10px 14px', backgroundColor: 'var(--color-warm-4)', borderRadius: 12 }}>
              {person.notes}
            </p>
          )}

          <div style={{ height: 1, backgroundColor: 'var(--color-warm-3)', marginBottom: 20 }} />

          {/* Gebetsanliegen */}
          <PrayerRequestsSection personId={person.id} isOwner={false} />

          <div style={{ height: 1, backgroundColor: 'var(--color-warm-3)', marginBottom: 20 }} />

          {/* Story-Line */}
          <StoryLineSection personId={person.id} isOwner={false} />

          <div style={{ height: 1, backgroundColor: 'var(--color-warm-3)', marginBottom: 20 }} />

          {/* Impact Map */}
          <ImpactMapSection personId={person.id} isOwner={false} personName={person.name} />

          <div style={{ height: 1, backgroundColor: 'var(--color-warm-3)', marginBottom: 20 }} />

          {/* Verbindungen */}
          <div style={{ marginBottom: 8 }}>
            <h4 style={{ fontFamily: 'var(--font-ui)', fontSize: 13, fontWeight: 700, color: 'var(--color-text-muted)', marginBottom: 12, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              {t('Verbindungen')}
            </h4>

            {allConnections.length === 0 && (
              <p style={{ fontFamily: 'var(--font-ui)', fontSize: 13, color: 'var(--color-text-light)', fontStyle: 'italic', marginBottom: 12 }}>
                {t('Keine Verbindungen.')}
              </p>
            )}

            {allConnections.map(conn => {
              const other = getOtherPerson(conn)
              if (!other) return null
              return (
                <div key={conn.id} style={{ display: 'flex', alignItems: 'center', padding: '8px 0', borderBottom: '1px solid var(--color-warm-3)' }}>
                  <span style={{ fontFamily: 'var(--font-ui)', fontSize: 14, color: 'var(--color-text)' }}>
                    ↔ {other.name}
                  </span>
                  {conn.label && (
                    <span style={{ fontFamily: 'var(--font-ui)', fontSize: 12, color: 'var(--color-text-muted)', fontStyle: 'italic', marginLeft: 6 }}>
                      {conn.label}
                    </span>
                  )}
                </div>
              )
            })}
          </div>

        </div>
      </div>
    </>
  )
}
