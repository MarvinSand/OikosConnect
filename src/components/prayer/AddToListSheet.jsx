import { useState } from 'react'
import { X, Plus, Check } from 'lucide-react'
import { usePrayerLists } from '../../hooks/usePrayerLists'
import { useToast } from '../../context/ToastContext'
import { supabase } from '../../lib/supabase'
import { listColumn } from '../../lib/prayerModel'
import BodyPortal from '../common/BodyPortal'
import { useT } from '../../i18n'
import SheetHandle from '../common/SheetHandle'

function isLightColor(hex) {
  if (!hex || hex[0] !== '#') return true
  const r = parseInt(hex.slice(1, 3), 16)
  const g = parseInt(hex.slice(3, 5), 16)
  const b = parseInt(hex.slice(5, 7), 16)
  return (r * 299 + g * 587 + b * 114) / 1000 > 150
}

// Sheet zum Hinzufügen eines Anliegens zu einer Gebetsliste.
// prayer: normalisiertes Gebet (siehe lib/prayerModel).
// savedIn: Listen, in denen es schon steht. night/layer: für den Gebetsmodus.
export default function AddToListSheet({ prayer, onClose, savedIn = [], onSaved, layer = 60, night = false }) {
  const { t } = useT()
  const { lists, loading, createList } = usePrayerLists()
  const { showToast } = useToast()
  const [busyId, setBusyId] = useState(null)
  const [done, setDone] = useState(savedIn)
  const [creating, setCreating] = useState(false)
  const [newName, setNewName] = useState('')

  const idColumn = listColumn(prayer?.kind)

  async function addToList(listId) {
    if (busyId || done.includes(listId)) return
    setBusyId(listId)
    try {
      // Doppel-Eintrag vermeiden
      const { data: existing } = await supabase
        .from('prayer_list_items')
        .select('id')
        .eq('list_id', listId)
        .eq(idColumn, prayer.id)
        .maybeSingle()

      if (existing) {
        setDone(d => [...d, listId])
        showToast(t('Schon in dieser Liste'))
        return
      }

      const { error } = await supabase.from('prayer_list_items').insert({
        list_id: listId,
        [idColumn]: prayer.id,
      })
      if (error) throw error
      setDone(d => [...d, listId])
      onSaved?.(listId)
      showToast(t('Zur Liste hinzugefügt ✓'))
    } catch {
      showToast(t('Fehler beim Hinzufügen'), 'error')
    } finally {
      setBusyId(null)
    }
  }

  async function handleCreateAndAdd() {
    if (!newName.trim()) return
    setCreating(true)
    try {
      const list = await createList({ name: newName.trim() })
      setNewName('')
      await addToList(list.id)
    } catch {
      showToast(t('Fehler beim Erstellen'), 'error')
    } finally {
      setCreating(false)
    }
  }

  return (
    <BodyPortal>
      <div className={night ? 'pm-night' : undefined} data-theme={night ? 'dark' : undefined} style={{ display: 'contents' }}>
      <div onClick={onClose} style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.5)', zIndex: layer }} />
      <div style={{
        position: 'fixed', bottom: 0, left: '50%', transform: 'translateX(-50%)',
        width: '100%', maxWidth: 480, backgroundColor: 'var(--color-white)',
        borderRadius: '20px 20px 0 0', zIndex: layer + 10,
        padding: `16px 20px calc(${night ? 24 : 88}px + env(safe-area-inset-bottom, 0px))`,
        animation: 'sheetSlideUp 0.3s ease-out', maxHeight: '85vh', overflowY: 'auto',
      }}>
        <SheetHandle onClose={onClose} margin="0 auto 16px" />
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
          <h3 style={{ fontFamily: 'var(--font-ui)', fontSize: 19, fontWeight: 700, color: 'var(--color-text)', margin: 0 }}>{t('Zu Liste hinzufügen')}</h3>
          <button onClick={onClose} style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'var(--color-text-muted)', padding: 4 }}>
            <X size={18} />
          </button>
        </div>
        {prayer?.title && (
          <p style={{ fontFamily: 'var(--font-ui)', fontSize: 13, color: 'var(--color-text-muted)', margin: '0 0 16px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            „{prayer.title}“
          </p>
        )}

        {/* Neue Liste */}
        <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
          <input
            value={newName}
            onChange={e => setNewName(e.target.value)}
            placeholder={t('Neue Liste erstellen…')}
            style={{ flex: 1, padding: '11px 13px', borderRadius: 12, border: '1.5px solid var(--color-warm-3)', backgroundColor: 'var(--color-bg)', fontFamily: 'var(--font-ui)', fontSize: 14, color: 'var(--color-text)', outline: 'none' }}
          />
          <button
            onClick={handleCreateAndAdd}
            disabled={!newName.trim() || creating}
            style={{
              width: 46, borderRadius: 12, flexShrink: 0, border: 'none',
              backgroundColor: newName.trim() ? 'var(--color-accent)' : 'var(--color-fill)',
              color: newName.trim() ? 'var(--color-on-accent)' : 'var(--color-text-tertiary)', cursor: newName.trim() ? 'pointer' : 'default',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}
          >
            <Plus size={20} />
          </button>
        </div>

        {/* Listen */}
        {loading && <div style={{ height: 56, borderRadius: 12, backgroundColor: 'var(--color-bg-secondary)', animation: 'pulse 1.5s ease-in-out infinite' }} />}

        {!loading && lists.length === 0 && (
          <p style={{ fontFamily: 'var(--font-ui)', fontSize: 13, color: 'var(--color-text-muted)', textAlign: 'center', padding: '12px 0', margin: 0 }}>{t('Noch keine Liste – erstelle oben deine erste.')}</p>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {lists.map(l => {
            const added = done.includes(l.id)
            return (
              <button
                key={l.id}
                onClick={() => addToList(l.id)}
                disabled={busyId === l.id || added}
                style={{
                  display: 'flex', alignItems: 'center', gap: 12, width: '100%', padding: '12px 14px',
                  borderRadius: 14, border: '1px solid var(--color-border)', backgroundColor: 'var(--color-bg)',
                  cursor: added ? 'default' : 'pointer', textAlign: 'left',
                }}
              >
                <div style={{
                  width: 38, height: 38, borderRadius: 10, flexShrink: 0, fontSize: 19,
                  backgroundColor: l.color || 'var(--color-bg-secondary)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  color: isLightColor(l.color) ? '#2C2416' : '#fff',
                }}>
                  {l.icon || '🙏'}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <p style={{ fontFamily: 'var(--font-ui)', fontSize: 14, fontWeight: 600, color: 'var(--color-text)', margin: '0 0 1px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {l.name}
                  </p>
                  <p style={{ fontFamily: 'var(--font-ui)', fontSize: 12, color: 'var(--color-text-muted)', margin: 0 }}>
                    {t('{itemCount} Anliegen', { itemCount: l.itemCount })}</p>
                </div>
                <div style={{
                  width: 26, height: 26, borderRadius: '50%', flexShrink: 0,
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  backgroundColor: added ? 'var(--color-accent)' : 'transparent',
                  border: added ? 'none' : '1.5px solid var(--color-border)',
                  color: added ? 'var(--color-on-accent)' : 'var(--color-text-tertiary)',
                }}>
                  {added ? <Check size={15} /> : <Plus size={15} color="var(--color-text-muted)" />}
                </div>
              </button>
            )
          })}
        </div>
      </div>
      </div>
    </BodyPortal>
  )
}
