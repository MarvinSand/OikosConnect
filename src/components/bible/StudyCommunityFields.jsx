import { Globe, Users } from 'lucide-react'
import { useCommunities } from '../../hooks/useCommunities'
import { useT } from '../../i18n'

// Auswahl „Verbundene Community“ + „Wer kann mitmachen?“ für Bibelstudien.
// Beides ist unabhängig: Auch ein öffentliches Studium kann zu einer Community gehören.
// value: { communityId, visibility }, current: bereits verbundene Community { id, name }
// (bleibt wählbar, auch wenn man dort nicht mehr Mitglied ist).

// Eigene Communities zuerst, automatische Regions-Gruppen (Land/Bundesland) danach.
export function sortCommunitiesForStudy(list) {
  return [...list].sort((a, b) => (!!a.region_key - !!b.region_key) || (a.name || '').localeCompare(b.name || ''))
}

export default function StudyCommunityFields({ value, onChange, current }) {
  const { t } = useT()
  const { myCommunities } = useCommunities()
  const options = sortCommunitiesForStudy(myCommunities)
  if (current?.id && !options.some(c => c.id === current.id)) options.unshift(current)
  const visibility = value.communityId ? value.visibility : 'public'
  const label = { display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--color-text-secondary)', marginBottom: 6 }

  return (
    <>
      <div>
        <label style={label} htmlFor="study-community">{t('Verbundene Community')}</label>
        <select
          id="study-community" value={value.communityId || ''}
          onChange={e => onChange({ communityId: e.target.value, visibility: e.target.value ? visibility : 'public' })}
          style={{ padding: '10px 12px', borderRadius: 12, border: '1px solid var(--color-border)', background: 'var(--color-bg)', color: 'var(--color-text)', fontSize: 16, width: '100%' }}
        >
          <option value="">{t('Keine Community')}</option>
          {options.map(c => <option key={c.id} value={c.id}>{c.name || t('Verbundene Community')}</option>)}
        </select>
      </div>
      <div>
        <span style={label}>{t('Wer kann mitmachen?')}</span>
        <div style={{ display: 'flex', gap: 6 }}>
          {[['community', t('Nur Community'), Users], ['public', t('Öffentlich für alle'), Globe]].map(([k, text, Icon]) => {
            const disabled = k === 'community' && !value.communityId
            const on = visibility === k
            return (
              <button key={k} type="button" disabled={disabled} aria-pressed={on} onClick={() => onChange({ communityId: value.communityId, visibility: k })} style={{
                flex: 1, padding: '10px 6px', borderRadius: 12, cursor: disabled ? 'default' : 'pointer', opacity: disabled ? .4 : 1,
                border: `1.5px solid ${on ? 'var(--color-accent)' : 'var(--color-border)'}`, background: on ? 'var(--color-accent)' : 'var(--color-bg)',
                color: on ? 'var(--color-on-accent)' : 'var(--color-text)', fontSize: 13, fontWeight: on ? 700 : 500, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
              }}><Icon size={15} /> {text}</button>
            )
          })}
        </div>
      </div>
      <div style={{ fontSize: 12, color: 'var(--color-text-tertiary)' }}>
        {visibility === 'community'
          ? t('Nur Mitglieder der gewählten Community sehen und betreten das Bibelstudium.')
          : value.communityId
            ? t('Erscheint in der Community, aber jeder in Oikos kann beitreten.')
            : t('Jeder in Oikos kann beitreten – auch ohne Community.')}
      </div>
    </>
  )
}
