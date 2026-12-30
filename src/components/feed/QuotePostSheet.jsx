import { useEffect, useRef, useState } from 'react'
import { ChevronDown, Globe, Loader2, UserCheck, Users, X } from 'lucide-react'
import Sheet from '../engage/Sheet'
import Avatar, { personName } from '../common/Avatar'
import { SharedCard } from './SharedContentCard'
import { useAuth } from '../../hooks/useAuth'
import { useCommunities } from '../../hooks/useCommunities'
import { useProfileCard } from '../../hooks/useProfileCard'
import { useToast } from '../../context/ToastContext'
import { createFeedPost } from '../../hooks/useFeed'
import { supabase } from '../../lib/supabase'
import { haptic } from '../../lib/haptics'
import { autoBody, isPrayerKind } from '../../lib/sharedContent'
import { useT } from '../../i18n'
import '../engage/engage.css'

const MAX = 1000

// Etwas Vorhandenes in den Feed teilen: kurzer eigener Text (freiwillig) + eingebettetes Original.
//   shared: siehe lib/sharedContent · photo: fertiges Bild (Blob), optional
export default function QuotePostSheet({ shared, photo = null, layer = 10010, onClose, onPosted }) {
  const { t } = useT()
  const { user } = useAuth()
  const { showToast } = useToast()
  const { myCommunities } = useCommunities()
  const me = useProfileCard()
  const prayer = isPrayerKind(shared.kind)
  const mine = !!user && shared.author?.id === user.id
  // Eigenes Anliegen, das nicht alle sehen: im Beitrag bliebe es für andere verborgen
  const closed = prayer && shared.visibility !== 'public'
  const [audience, setAudience] = useState(closed ? 'siblings' : 'public') // public | siblings | c:<id>
  const [openUp, setOpenUp] = useState(shared.visibility === 'private')
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const area = useRef(null)
  const [photoUrl, setPhotoUrl] = useState(null)
  useEffect(() => {
    if (!photo) return
    const url = URL.createObjectURL(photo)
    setPhotoUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [photo])
  useEffect(() => { // Feld wächst mit dem Text
    const el = area.current
    el.style.height = 'auto'; el.style.height = `${Math.min(el.scrollHeight, 220)}px`
  }, [text])

  const ideas = prayer
    ? shared.is_answered ? [t('Gott ist treu! 🙌'), t('Danke, Jesus!')] : [t('Betet bitte mit 🙏'), t('Lasst uns dafür eintreten'), t('Das liegt mir auf dem Herzen')]
    : [t('Das hat mich berührt'), t('Amen!'), t('Lest das mal')]
  const community = audience.startsWith('c:') ? myCommunities.find(c => c.id === audience.slice(2)) : null
  const AudIcon = audience === 'public' ? Globe : audience === 'siblings' ? UserCheck : Users
  const nobody = shared.visibility === 'private' && !openUp // sähe außer mir niemand

  async function submit() {
    if (busy || !user || nobody) return
    setBusy(true)
    try {
      if (closed && mine && openUp) {
        const oikos = shared.kind === 'oikos_prayer'
        const { error } = await supabase.from(oikos ? 'prayer_requests' : 'personal_prayer_requests')
          .update(oikos ? { is_public: true, visibility: 'public' } : { visibility: 'public', visibility_community_id: null, visibility_user_ids: [] })
          .eq('id', shared.id).eq('owner_id', user.id)
        if (error) throw error
      }
      const post = await createFeedPost(user.id, {
        body: text.trim() || autoBody(shared.kind),
        category: prayer ? 'gebet' : (shared.category || 'sonstiges'),
        visibilityMode: community ? 'communities' : audience,
        communityIds: community ? [community.id] : [],
        photoFile: photo,
        shared: openUp ? { ...shared, visibility: 'public' } : shared,
      })
      if (!post) throw new Error('post')
      haptic('success')
      showToast(t('Beitrag geteilt 🙌'))
      onPosted?.(post)
    } catch {
      showToast(t('Fehler beim Posten'), 'error')
      setBusy(false)
    }
  }

  return (
    <Sheet onClose={onClose} label={t('In den Feed teilen')} layer={layer}>
      <div data-sheet-drag style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
        <h3 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>{t('In den Feed teilen')}</h3>
        <button type="button" onClick={onClose} aria-label={t('Schließen')} style={{ width: 36, height: 36, margin: '-6px -8px', border: 'none', background: 'none', cursor: 'pointer', color: 'var(--color-text-secondary)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><X size={20} /></button>
      </div>

      <div className="qp-head">
        <Avatar person={me} size={42} />
        <div style={{ minWidth: 0 }}>
          <p style={{ margin: 0, fontSize: 15, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{personName(me)}</p>
          <span className="qp-aud">
            <AudIcon size={13} aria-hidden />
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{community?.name || (audience === 'public' ? t('Für alle sichtbar') : t('Meine Geschwister'))}</span>
            <ChevronDown size={13} aria-hidden style={{ flexShrink: 0 }} />
            <select value={audience} onChange={e => setAudience(e.target.value)} aria-label={t('Wer soll es sehen?')}>
              <option value="public">{t('Für alle sichtbar')}</option>
              <option value="siblings">{t('Meine Geschwister')}</option>
              {myCommunities.length > 0 && <optgroup label={t('Community')}>{myCommunities.map(c => <option key={c.id} value={`c:${c.id}`}>{c.name}</option>)}</optgroup>}
            </select>
          </span>
        </div>
      </div>

      <textarea ref={area} className="qp-text" rows={2} value={text} maxLength={MAX} onChange={e => setText(e.target.value)}
        placeholder={prayer ? t('Schreib etwas dazu, z. B. warum dir das wichtig ist …') : t('Schreib etwas dazu …')} aria-label={t('Dein Text')} />
      {!text && <div className="qp-ideas">{ideas.map(i => <button key={i} type="button" onClick={() => { haptic('light'); setText(i); area.current?.focus() }}>{i}</button>)}</div>}

      {photoUrl && <img src={photoUrl} alt="" style={{ display: 'block', maxWidth: '100%', maxHeight: 220, borderRadius: 16, margin: '10px 0 0' }} />}
      <SharedCard kind={shared.kind} shared={shared} interactive={false} />

      {closed && mine && (
        <label className="qp-note">
          <input type="checkbox" checked={openUp} onChange={e => setOpenUp(e.target.checked)} />
          <span>{t('Anliegen für alle öffnen')}
            <small>{openUp ? t('Alle in der App können es dann sehen und mitbeten.')
              : nobody ? t('Dein Anliegen ist privat. Ohne diesen Haken könnte es niemand sehen.')
              : t('Ohne diesen Haken sehen es nur die, für die du es freigegeben hast. Andere sehen einen Hinweis.')}</small>
          </span>
        </label>
      )}

      <button type="button" className="eg-btn wide press-scale" style={{ marginTop: 16 }} disabled={busy || nobody} onClick={submit}>
        {busy && <Loader2 size={17} style={{ animation: 'spin 1s linear infinite' }} />}{busy ? t('Wird geteilt…') : t('Teilen')}
      </button>
    </Sheet>
  )
}
