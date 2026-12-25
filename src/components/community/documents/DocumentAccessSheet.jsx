import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { supabase } from '../../../lib/supabase'
import { useToast } from '../../../context/ToastContext'
import { useT } from '../../../i18n'
import BodyPortal from '../../common/BodyPortal'
import SheetHandle from '../../common/SheetHandle'

// Freigabe & Sichtbarkeit für ein Dokument oder einen Ordner.
// Ebenen: Ordner-Standard (nur Dokumente) · alle Mitglieder · nur ausgewählte Personen.
// „Öffentlich“ ist im Datenmodell vorbereitet (visibility = 'public'), aber noch nicht in der Oberfläche.
export default function DocumentAccessSheet({ target, type, members, currentUserId, parentVisibility = 'community', onClose, onChanged }) {
  const { t } = useT()
  const { showToast } = useToast()
  const isDoc = type === 'document'
  const [visibility, setVisibility] = useState(target.visibility)
  const [membersCanEdit, setMembersCanEdit] = useState(!!target.members_can_edit)
  const [shares, setShares] = useState({}) // user_id -> can_edit
  const [busy, setBusy] = useState(false)
  const col = isDoc ? 'document_id' : 'folder_id'

  useEffect(() => {
    supabase.from('community_document_shares').select('user_id, can_edit').eq(col, target.id).then(({ data }) => {
      setShares(Object.fromEntries((data || []).map(s => [s.user_id, s.can_edit])))
    })
  }, [target.id, col])

  const options = [
    ...(isDoc ? [{ v: 'inherit', label: t('Wie der Ordner'), hint: t('Ohne Ordner: alle Mitglieder') }] : []),
    { v: 'community', label: t('Alle Mitglieder'), hint: t('Jedes Mitglied der Community darf lesen') },
    { v: 'people', label: t('Nur ausgewählte Personen'), hint: t('Zusätzlich zu dir und den Admins') },
  ]

  async function setVis(v) {
    setVisibility(v)
    const table = isDoc ? 'community_documents' : 'community_document_folders'
    const { error } = await supabase.from(table).update({ visibility: v }).eq('id', target.id)
    if (error) { showToast(t('Speichern fehlgeschlagen'), 'error'); setVisibility(target.visibility) } else onChanged?.()
  }
  // Partielle Unique-Indizes → kein upsert/onConflict möglich: erst löschen, dann einfügen
  async function writeShares(ids, canEdit) {
    if (!ids.length) return {}
    const del = await supabase.from('community_document_shares').delete().eq(col, target.id).in('user_id', ids)
    if (del.error) return del
    return supabase.from('community_document_shares').insert(ids.map(id => ({ [col]: target.id, user_id: id, can_edit: canEdit })))
  }
  // „Alle dürfen bearbeiten“: setzt alle Personen auf Bearbeiten bzw. zurück auf Lesen (danach einzeln anpassbar)
  async function toggleAllEdit() {
    if (busy) return
    setBusy(true)
    const next = !allEdit
    const prev = shares
    const ids = others.map(m => m.user_id)
    setShares(next ? Object.fromEntries(ids.map(id => [id, true])) : {})
    setMembersCanEdit(false)
    let error
    if (next) ({ error } = await writeShares(ids, true))
    else ({ error } = await supabase.from('community_document_shares').delete().eq(col, target.id))
    if (!error && isDoc && target.members_can_edit) ({ error } = await supabase.from('community_documents').update({ members_can_edit: false }).eq('id', target.id))
    if (error) { setShares(prev); showToast(t('Speichern fehlgeschlagen'), 'error') } else onChanged?.()
    setBusy(false)
  }
  async function setShare(uid, state) { // state: 'none' | 'read' | 'edit'
    if (busy) return
    setBusy(true)
    const prev = shares
    const next = { ...shares }
    if (state === 'none') delete next[uid]; else next[uid] = state === 'edit'
    setShares(next)
    let error
    if (state === 'none') ({ error } = await supabase.from('community_document_shares').delete().eq(col, target.id).eq('user_id', uid))
    else ({ error } = await writeShares([uid], state === 'edit'))
    if (error) { setShares(prev); showToast(t('Speichern fehlgeschlagen'), 'error') } else onChanged?.()
    setBusy(false)
  }

  const others = members.filter(m => m.user_id !== currentUserId)
  // Wer sieht es? Alle Mitglieder → jeder hat mindestens Lesen (kein „Kein Zugriff“ möglich)
  const forAll = visibility === 'community' || (visibility === 'inherit' && parentVisibility === 'community')
  const stateOf = uid => uid in shares ? (shares[uid] ? 'edit' : 'read') : (forAll ? (membersCanEdit ? 'edit' : 'read') : 'none')
  const allEdit = others.length > 0 && others.every(m => stateOf(m.user_id) === 'edit')
  const radio = { flexShrink: 0, width: 18, height: 18, borderRadius: '50%', boxSizing: 'border-box' }

  return (
    <BodyPortal>
      <div onClick={onClose} style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.45)', zIndex: 80 }} />
      <div style={{ position: 'fixed', left: '50%', transform: 'translateX(-50%)', bottom: 0, width: '100%', maxWidth: 480, maxHeight: '85dvh', zIndex: 81,
        backgroundColor: 'var(--color-bg)', borderRadius: '20px 20px 0 0', display: 'flex', flexDirection: 'column', boxShadow: '0 -8px 30px rgba(0,0,0,0.3)' }}>
          <SheetHandle onClose={onClose} margin="10px auto 0" />
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '16px 18px 8px' }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontFamily: 'var(--font-ui)', fontSize: 17, fontWeight: 700, color: 'var(--color-text)' }}>{t('Freigabe & Sichtbarkeit')}</div>
            <div style={{ fontSize: 12.5, color: 'var(--color-text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{isDoc ? target.title : target.name}</div>
          </div>
          <button onClick={onClose} aria-label={t('Schließen')} style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'var(--color-text)', padding: 6 }}><X size={20} /></button>
        </div>
        <div style={{ overflowY: 'auto', padding: '4px 18px calc(18px + env(safe-area-inset-bottom, 0px))' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 14 }}>
            {options.map(o => (
              <button key={o.v} onClick={() => setVis(o.v)} style={{ display: 'flex', gap: 10, alignItems: 'center', textAlign: 'left', padding: '11px 12px', borderRadius: 12, cursor: 'pointer',
                border: `1.5px solid ${visibility === o.v ? 'var(--color-accent)' : 'var(--color-border)'}`, backgroundColor: visibility === o.v ? 'var(--color-accent-light)' : 'var(--color-bg-secondary)' }}>
                <span style={{ ...radio, border: `5px solid ${visibility === o.v ? 'var(--color-accent)' : 'var(--color-border)'}` }} />
                <span>
                  <div style={{ fontFamily: 'var(--font-ui)', fontSize: 14, fontWeight: 700, color: 'var(--color-text)' }}>{o.label}</div>
                  <div style={{ fontSize: 12, color: 'var(--color-text-muted)' }}>{o.hint}</div>
                </span>
              </button>
            ))}
          </div>
          {forAll && others.length > 0 && (
            <label style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '4px 2px 14px', fontFamily: 'var(--font-ui)', fontSize: 14, color: 'var(--color-text)', cursor: 'pointer' }}>
              <input type="checkbox" checked={allEdit} onChange={toggleAllEdit} />
              {t('Alle, die es sehen, dürfen bearbeiten')}
            </label>
          )}
          <div style={{ fontFamily: 'var(--font-ui)', fontSize: 13, fontWeight: 700, color: 'var(--color-text-secondary)', margin: '4px 0 8px' }}>{t('Personen')}</div>
          {others.map(m => {
            const state = stateOf(m.user_id)
            const name = m.profile?.full_name || m.profile?.username || '—'
            return (
              <div key={m.user_id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '7px 0' }}>
                <span style={{ flex: 1, minWidth: 0, fontFamily: 'var(--font-ui)', fontSize: 14, color: 'var(--color-text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{name}</span>
                <select value={state} onChange={e => setShare(m.user_id, e.target.value)}
                  style={{ padding: '6px 8px', borderRadius: 9, border: '1px solid var(--color-border)', backgroundColor: 'var(--color-bg-secondary)', color: 'var(--color-text)', fontSize: 13 }}>
                  {!forAll && <option value="none">{t('Kein Zugriff')}</option>}
                  <option value="read">{t('Lesen')}</option>
                  <option value="edit">{t('Bearbeiten')}</option>
                </select>
              </div>
            )
          })}
        </div>
      </div>
    </BodyPortal>
  )
}
