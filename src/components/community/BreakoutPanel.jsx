import { useState } from 'react'
import { X } from 'lucide-react'
import { useT } from '../../i18n'
import { getMainRoom, joinBreakout, leaveBreakout, startBreakouts, assignBreakouts, endBreakouts } from '../../lib/callSession'
import SheetHandle from '../common/SheetHandle'

export const GROUP_COLORS = ['#5BC0F8', '#4CD07D', '#F5C542', '#F58FA8', '#B38CF5', '#F59A5B', '#5BE0D0', '#E0E05B', '#9AA7F5']
const num = id => Number(String(id).slice(1))

// Gruppenräume (Breakouts): Leitung verteilt zufällig oder manuell, Mitglieder wechseln automatisch.
export default function BreakoutPanel({ breakout, myGroup, onClose }) {
  const { t } = useT()
  const [count, setCount] = useState(breakout ? breakout.groups.length : 2)
  const [manual, setManual] = useState(false)
  const [draft, setDraft] = useState(() => {
    const d = {}
    breakout?.groups.forEach(g => g.members.forEach(id => { d[id] = g.id }))
    return d
  })
  const room = getMainRoom()
  const people = room ? [...room.remoteParticipants.values()].map(p => ({ id: p.identity, name: p.name || p.identity })) : []
  const nameOf = id => people.find(p => p.id === id)?.name || '…'
  const n = breakout ? breakout.groups.length : count
  const apply = () => {
    const groups = Array.from({ length: n }, (_, i) => ({ id: `b${i + 1}`, members: [] }))
    people.forEach(p => { const g = groups.find(x => x.id === draft[p.id]); if (g) g.members.push(p.id) })
    assignBreakouts(groups)
    if (!breakout) onClose()
  }
  const bt = { border: 'none', borderRadius: 999, padding: '8px 14px', cursor: 'pointer', fontSize: 13, background: '#3A5F8A', color: '#fff' }
  const bg = { ...bt, background: '#26323f' }
  const editor = (
    <div>
      {people.length === 0 && <div style={{ fontSize: 13, opacity: .7 }}>{t('Noch niemand sonst im Raum')}</div>}
      {people.map(p => (
        <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '5px 0' }}>
          <span style={{ flex: 1, fontSize: 14, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name}</span>
          <select value={draft[p.id] || ''} onChange={e => setDraft(d => ({ ...d, [p.id]: e.target.value }))}
            style={{ background: '#26323f', color: '#fff', border: 'none', borderRadius: 8, padding: '6px 8px', fontSize: 13 }}>
            <option value="">{t('Hauptraum')}</option>
            {Array.from({ length: n }, (_, i) => <option key={i} value={`b${i + 1}`}>{t('Gruppe')} {i + 1}</option>)}
          </select>
        </div>
      ))}
    </div>
  )
  return (
    <div style={{ position: 'fixed', left: 0, right: 0, bottom: 0, maxHeight: '65dvh', overflowY: 'auto', background: '#1c2733', borderRadius: '16px 16px 0 0', padding: '14px 16px calc(14px + env(safe-area-inset-bottom))', boxShadow: '0 -8px 24px rgba(0,0,0,.5)', zIndex: 60, color: '#fff', maxWidth: 672, margin: '0 auto' }}>
      <SheetHandle onClose={onClose} margin="-2px auto 10px" color="rgba(255,255,255,0.3)" />
      <div style={{ display: 'flex', alignItems: 'center', marginBottom: 10 }}>
        <b style={{ flex: 1, fontSize: 16 }}>{t('Gruppenräume')}</b>
        <button aria-label={t('Schließen')} onClick={onClose} style={{ ...bg, padding: 6 }}><X size={16} /></button>
      </div>
      {!breakout && (
        <>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
            <span style={{ fontSize: 14, flex: 1 }}>{t('Anzahl Gruppen')}</span>
            <button style={bg} onClick={() => setCount(c => Math.max(2, c - 1))}>−</button>
            <b>{count}</b>
            <button style={bg} onClick={() => setCount(c => Math.min(9, c + 1))}>+</button>
          </div>
          <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
            <button style={manual ? bg : bt} onClick={() => setManual(false)}>{t('Zufällig')}</button>
            <button style={manual ? bt : bg} onClick={() => setManual(true)}>{t('Manuell')}</button>
          </div>
          {manual ? (<>{editor}<button style={{ ...bt, marginTop: 10 }} onClick={apply}>{t('Gruppen starten')}</button></>)
            : <button style={bt} onClick={() => { startBreakouts(count); onClose() }}>{t('Zufällig verteilen')}</button>}
        </>
      )}
      {breakout && (
        <>
          {breakout.groups.map(g => (
            <div key={g.id} style={{ padding: '10px 12px', marginBottom: 8, borderRadius: 14, background: '#26323f', borderLeft: `4px solid ${GROUP_COLORS[(num(g.id) - 1) % GROUP_COLORS.length]}` }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <b style={{ flex: 1, fontSize: 14 }}>{t('Gruppe')} {num(g.id)}</b>
                {myGroup === g.id
                  ? <span style={{ fontSize: 12, opacity: .7 }}>{t('Du bist hier')}</span>
                  : <button style={bg} onClick={() => joinBreakout(g.id)}>{t('Beitreten')}</button>}
              </div>
              <div style={{ fontSize: 12, opacity: .7 }}>{g.members.map(nameOf).join(', ') || '–'}</div>
            </div>
          ))}
          <div style={{ marginTop: 12, fontWeight: 600, fontSize: 14 }}>{t('Personen verschieben')}</div>
          {editor}
          <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
            <button style={bt} onClick={apply}>{t('Übernehmen')}</button>
            {myGroup && <button style={bg} onClick={() => leaveBreakout()}>{t('Hauptraum')}</button>}
            <button style={{ ...bt, background: '#8a3a3a' }} onClick={() => { endBreakouts(); onClose() }}>{t('Alle zurückholen')}</button>
          </div>
        </>
      )}
    </div>
  )
}
