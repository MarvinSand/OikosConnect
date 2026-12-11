import { useState, useEffect, lazy, Suspense } from 'react'
import { supabase } from '../../lib/supabase'
import { useToast } from '../../context/ToastContext'
import { useT } from '../../i18n'

const CreateCommunitySheet = lazy(() => import('./CommunitySheets').then(m => ({ default: m.CreateCommunitySheet })))

function useCommunitySearch(q, communityId) {
  const [results, setResults] = useState([])
  useEffect(() => {
    const term = q.trim()
    if (term.length < 2) { setResults([]); return }
    const h = setTimeout(async () => {
      const { data } = await supabase.from('communities').select('id, name').eq('is_public', true)
        .ilike('name', `%${term.replace(/[%_]/g, '')}%`).neq('id', communityId).limit(8)
      setResults(data || [])
    }, 250)
    return () => clearTimeout(h)
  }, [q, communityId])
  return [results, setResults]
}

// Einstellungen (Admin): Untergruppen – anfragen, einladen, neu erstellen
export default function CommunityParentRequest({ communityId, links }) {
  const { t } = useT()
  const { showToast } = useToast()
  const [q, setQ] = useState('')
  const [qi, setQi] = useState('')
  const [busy, setBusy] = useState(false)
  const [showCreate, setShowCreate] = useState(false)
  const [results, setResults] = useCommunitySearch(q, communityId)
  const [inviteResults, setInviteResults] = useCommunitySearch(qi, communityId)
  const { parent, children, request, invite, addSub, remove } = links

  const box = 'w-full bg-bg border-[1.5px] border-warm-3 rounded-xl px-4 py-2.5 font-serif text-[15px] focus:outline-none focus:border-warm-1'
  const hint = { fontFamily: 'Lora, serif', fontSize: 12.5, color: 'var(--color-text-muted)', margin: '4px 0 8px', lineHeight: 1.4 }
  const pill = { padding: '6px 14px', borderRadius: 999, border: 'none', backgroundColor: 'var(--color-accent)', color: '#fff', fontFamily: 'Lora, serif', fontWeight: 700, fontSize: 13, cursor: 'pointer' }
  const row = { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: '8px 4px' }

  async function send(p) {
    setBusy(true)
    const { error } = await request(communityId, p.id)
    setBusy(false)
    if (error) showToast(error.message || t('Das hat nicht geklappt'))
    else { setQ(''); setResults([]); showToast(t('Anfrage gesendet ✓')) }
  }
  async function sendInvite(c) {
    setBusy(true)
    const { error } = await invite(communityId, c.id)
    setBusy(false)
    if (error) showToast(error.message || t('Das hat nicht geklappt'))
    else { setQi(''); setInviteResults([]); showToast(t('Einladung gesendet ✓')) }
  }
  async function unlink() {
    const { error } = await remove(parent.link_id)
    showToast(error ? t('Das hat nicht geklappt') : t('Verbindung gelöst'))
  }
  async function onCreated(c) {
    const { error } = await addSub(communityId, c.id)
    showToast(error ? (error.message || t('Das hat nicht geklappt')) : t('Untergruppe erstellt ✓'))
  }

  return (
    <div className="flex flex-col gap-4">
      <div>
        <label className="font-serif text-sm font-semibold text-dark-muted mb-1.5 block">{t('Als Untergruppe anzeigen')}</label>
        {parent ? (
          <div>
            <p style={hint}>
              {parent.status === 'approved' ? t('Untergruppe von') : parent.direction === 'invite' ? t('Eingeladen von') : t('Anfrage offen bei')} <strong>{parent.name}</strong>
            </p>
            {!(parent.status === 'pending' && parent.direction === 'invite') && (
              <button onClick={unlink} className="font-serif text-sm font-semibold text-red-600 bg-transparent border-none cursor-pointer p-0">
                {parent.status === 'approved' ? t('Verbindung lösen') : t('Anfrage zurückziehen')}
              </button>
            )}
          </div>
        ) : children.length > 0 ? (
          <p style={hint}>{t('Diese Community hat selbst Untergruppen und kann daher keine Untergruppe sein.')}</p>
        ) : (
          <>
            <p style={hint}>{t('Frage bei einer öffentlichen Community (z. B. deinem Netzwerk) an. Deren Admins entscheiden.')}</p>
            <input type="text" value={q} onChange={e => setQ(e.target.value)} placeholder={t('Community suchen…')} className={box} />
            {results.map(r => (
              <div key={r.id} style={row}>
                <span style={{ fontFamily: 'Lora, serif', fontSize: 14.5, color: 'var(--color-text)' }}>{r.name}</span>
                <button disabled={busy} onClick={() => send(r)} style={pill}>{t('Anfragen')}</button>
              </div>
            ))}
          </>
        )}
      </div>

      {!parent && (
        <>
          <div>
            <label className="font-serif text-sm font-semibold text-dark-muted mb-1.5 block">{t('Community als Untergruppe einladen')}</label>
            <p style={hint}>{t('Die Admins der eingeladenen öffentlichen Community nehmen an oder lehnen ab.')}</p>
            <input type="text" value={qi} onChange={e => setQi(e.target.value)} placeholder={t('Community suchen…')} className={box} />
            {inviteResults.map(r => (
              <div key={r.id} style={row}>
                <span style={{ fontFamily: 'Lora, serif', fontSize: 14.5, color: 'var(--color-text)' }}>{r.name}</span>
                <button disabled={busy} onClick={() => sendInvite(r)} style={pill}>{t('Einladen')}</button>
              </div>
            ))}
          </div>

          <div>
            <label className="font-serif text-sm font-semibold text-dark-muted mb-1.5 block">{t('Eigene Untergruppe erstellen')}</label>
            <p style={hint}>{t('Legt eine neue Community an und zeigt sie direkt als Untergruppe hier an.')}</p>
            <button onClick={() => setShowCreate(true)} style={pill}>{t('Untergruppe erstellen')}</button>
          </div>
        </>
      )}

      {showCreate && (
        <Suspense fallback={null}>
          <CreateCommunitySheet layer={60} onClose={() => setShowCreate(false)} onCreated={onCreated} />
        </Suspense>
      )}
    </div>
  )
}
