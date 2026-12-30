import { useState, useEffect, useCallback } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { X, ArrowRight, Send, ChevronRight, Share2 } from 'lucide-react'
import ShareEntitySheet from './ShareEntitySheet'
import { churchDesign } from '../../lib/shareDesigns'
import { gemeindeUrl } from '../../lib/shareLinks'
import { useAuth } from '../../hooks/useAuth'
import { useCommunityMembersPreview, fetchMemberCounts } from '../../hooks/useCommunityMembersPreview'
import { useToast } from '../../context/ToastContext'
import { supabase } from '../../lib/supabase'
import { useT } from '../../i18n'
import SheetHandle from '../common/SheetHandle'

const C = {
  accent: 'var(--color-accent)',
  accentDark: 'var(--color-accent-dark)',
  text: 'var(--color-text)',
  textSec: 'var(--color-text-secondary)',
  textTer: 'var(--color-text-tertiary)',
  border: 'var(--color-border)',
  bg: 'var(--color-bg)',
  bgSec: 'var(--color-bg-secondary)',
}

// Karten-Pin-Sheet für Gemeinden/Hausgemeinden – auch für Nicht-Mitglieder
// aufrufbar. Zeigt Beschreibung + Mitglieder (öffentlich sichtbar, siehe
// useCommunityMembersPreview) und erlaubt Nicht-Mitgliedern, eine private
// Frage an die Gemeinde zu stellen (community_questions, siehe phase62).
export default function GemeindePinSheet({ gemeinde, onClose }) {
  const { t } = useT()
  const { user } = useAuth()
  const navigate = useNavigate()
  const { showToast } = useToast()
  const previews = useCommunityMembersPreview([gemeinde.id], 6)
  const members = previews[gemeinde.id] || []

  const [memberCount, setMemberCount] = useState(null)
  const [isMember, setIsMember] = useState(false)
  const [showMembers, setShowMembers] = useState(false)
  const [memberList, setMemberList] = useState(null)

  async function openMembers() {
    setShowMembers(true)
    if (memberList) return
    const { data } = await supabase.rpc('get_community_members_public', { p_community_id: gemeinde.id })
    setMemberList(data || [])
  }
  const openCommunity = () => { onClose(); navigate(`/community/${gemeinde.id}`) }
  const openProfile = uid => { onClose(); navigate(`/user/${uid}`) }
  const [sharing, setSharing] = useState(false)
  const [asking, setAsking] = useState(false)
  const [question, setQuestion] = useState('')
  const [sending, setSending] = useState(false)
  const [myQuestions, setMyQuestions] = useState([])

  useEffect(() => {
    let active = true
    ;(async () => {
      // RPC statt direktem Count: RLS verbirgt Nicht-Mitgliedern die Zeilen (→ immer 0)
      const counts = await fetchMemberCounts([gemeinde.id])
      if (active && counts[gemeinde.id] != null) setMemberCount(counts[gemeinde.id])

      if (user) {
        const { data } = await supabase
          .from('community_members')
          .select('id')
          .eq('community_id', gemeinde.id)
          .eq('user_id', user.id)
          .maybeSingle()
        if (active) setIsMember(!!data)
      }
    })()
    return () => { active = false }
  }, [gemeinde.id, user])

  // Eigene Fragen + Antworten wie ein Chat (RLS: Fragesteller sieht seine
  // Fragen auch ohne Mitgliedschaft). Bei Öffnen und beim Zurückkehren in die
  // App neu laden, damit eingetroffene Antworten sichtbar werden.
  const loadQuestions = useCallback(async () => {
    if (!user) return
    const { data } = await supabase
      .from('community_questions')
      .select('id, question, answer, status, answered_by, answered_at, created_at')
      .eq('community_id', gemeinde.id)
      .eq('asked_by', user.id)
      .order('created_at', { ascending: true })
    if (!data) return
    const ids = [...new Set(data.map(q => q.answered_by).filter(Boolean))]
    let names = {}
    if (ids.length) {
      const { data: profs } = await supabase.from('profiles').select('id, full_name, username').in('id', ids)
      names = Object.fromEntries((profs || []).map(p => [p.id, p.full_name || p.username]))
    }
    setMyQuestions(data.map(q => ({ ...q, answererName: names[q.answered_by] || null })))
  }, [gemeinde.id, user?.id])

  useEffect(() => {
    loadQuestions()
    const onVisible = () => { if (document.visibilityState === 'visible') loadQuestions() }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [loadQuestions])

  async function handleSendQuestion() {
    if (!question.trim() || !user) return
    setSending(true)
    const { error } = await supabase
      .from('community_questions')
      .insert({ community_id: gemeinde.id, asked_by: user.id, question: question.trim() })
    setSending(false)
    if (error) {
      showToast(t('Fehler beim Senden'), 'error')
      return
    }
    setAsking(false)
    setQuestion('')
    showToast(t('Frage gesendet ✓'))
    loadQuestions()
  }

  return createPortal(
    <div style={{ position: 'fixed', inset: 0, zIndex: 9999 }}>
      <div onClick={onClose} style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.45)' }} />
      <div style={{
        position: 'absolute', bottom: 0, left: 0, right: 0, maxWidth: 560, margin: '0 auto',
        background: C.bg,
        borderRadius: '20px 20px 0 0',
        padding: '20px 20px 48px',
        maxHeight: '80%',
        overflowY: 'auto',
        animation: 'worldSheetUp 0.25s ease-out',
      }}>
        <SheetHandle onClose={onClose} margin="0 auto 16px" />

        <button onClick={onClose} style={{ position: 'absolute', top: 16, right: 16, border: 'none', background: 'none', cursor: 'pointer', color: C.textTer, padding: 4, display: 'flex' }}>
          <X size={20} />
        </button>
        <button onClick={() => setSharing(true)} aria-label={t('Teilen')} title={t('Teilen')} style={{ position: 'absolute', top: 16, right: 48, border: 'none', background: 'none', cursor: 'pointer', color: C.accentDark, padding: 4, display: 'flex' }}>
          <Share2 size={19} />
        </button>
        {sharing && (
          <ShareEntitySheet
            heading={t('Gemeinde teilen')}
            title={gemeinde.name}
            emoji="🏠"
            subtitle={gemeinde.address || undefined}
            text={`🏠 ${gemeinde.name}${gemeinde.address ? ` – ${gemeinde.address}` : ''}`}
            url={gemeindeUrl(gemeinde.id)}
            design={churchDesign(gemeinde, gemeindeUrl(gemeinde.id))}
            onClose={() => setSharing(false)}
          />
        )}

        {/* Header */}
        <div style={{ display: 'flex', gap: 14, alignItems: 'flex-start', marginBottom: 16 }}>
          <div style={{
            width: 56, height: 56, borderRadius: 16, flexShrink: 0,
            background: gemeinde.avatar_url ? 'transparent' : C.accentDark,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            overflow: 'hidden', fontSize: 26,
          }}>
            {gemeinde.avatar_url
              ? <img src={gemeinde.avatar_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              : '🏠'}
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <button onClick={openCommunity} style={{ display: 'flex', alignItems: 'center', gap: 2, border: 'none', background: 'none', padding: 0, cursor: 'pointer', textAlign: 'left', maxWidth: '100%' }}>
              <span style={{ fontSize: 17, fontWeight: 700, color: C.text }}>{gemeinde.name}</span>
              <ChevronRight size={18} color={C.textTer} style={{ flexShrink: 0 }} />
            </button>
            {gemeinde.location_label && (
              <p style={{ fontSize: 12, color: C.accentDark, fontWeight: 600, margin: '5px 0 0' }}>{gemeinde.location_label}</p>
            )}
            {gemeinde.address && (
              <p style={{ fontSize: 12, color: C.textSec, margin: '5px 0 0' }}>📍 {gemeinde.address}</p>
            )}
            {gemeinde.meeting_info && (
              <p style={{ fontSize: 12, color: C.textSec, margin: '2px 0 0' }}>🕒 {gemeinde.meeting_info}</p>
            )}
            {gemeinde.distance != null && (
              <p style={{ fontSize: 12, color: C.textTer, margin: '5px 0 0' }}>
                {gemeinde.distance < 1 ? t('Weniger als 1 km entfernt') : t('{n} km entfernt', { n: Math.round(gemeinde.distance) })}
              </p>
            )}
          </div>
        </div>

        {gemeinde.description && (
          <p style={{ fontSize: 14, color: C.text, whiteSpace: 'pre-wrap', lineHeight: 1.5, margin: '0 0 18px' }}>
            {gemeinde.description}
          </p>
        )}

        {/* Mitglieder */}
        <div role="button" onClick={openMembers} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 20, cursor: 'pointer' }}>
          <div style={{ display: 'flex' }}>
            {members.map((m, i) => (
              <div key={m.id} style={{
                width: 30, height: 30, borderRadius: '50%', overflow: 'hidden',
                border: `2px solid ${C.bg}`, marginLeft: i > 0 ? -10 : 0,
                background: C.accent, display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: 11, fontWeight: 700, color: 'var(--color-on-accent)', flexShrink: 0,
              }}>
                {m.avatar_url
                  ? <img src={m.avatar_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  : (m.full_name || '?').trim()[0]?.toUpperCase()}
              </div>
            ))}
          </div>
          <span style={{ fontSize: 12.5, color: C.textSec }}>
            {memberCount == null ? '…' : (memberCount === 1 ? t('1 Mitglied') : t('{n} Mitglieder', { n: memberCount }))}
          </span>
          <ChevronRight size={16} color={C.textTer} />
        </div>

        <button onClick={openCommunity} style={{ width: '100%', marginBottom: 16, padding: '11px 14px', borderRadius: 12, border: `1px solid ${C.border}`, background: C.bgSec, color: C.text, fontSize: 14, fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
          {t('Mehr Infos zur Gemeinde')} <ArrowRight size={15} />
        </button>

        {showMembers && (
          <div style={{ position: 'fixed', inset: 0, zIndex: 10000, background: C.bg, display: 'flex', flexDirection: 'column', paddingTop: 'env(safe-area-inset-top, 0px)' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 16px', borderBottom: `1px solid ${C.border}` }}>
              <p style={{ fontSize: 16, fontWeight: 700, color: C.text, margin: 0 }}>{t('Mitglieder')}{memberList ? ` — ${memberList.length}` : ''}</p>
              <button onClick={() => setShowMembers(false)} aria-label={t('Schließen')} style={{ border: 'none', background: 'none', cursor: 'pointer', color: C.textTer, display: 'flex', padding: 4 }}><X size={20} /></button>
            </div>
            <div style={{ flex: 1, overflowY: 'auto', padding: '8px 12px calc(24px + env(safe-area-inset-bottom, 0px))' }}>
              {memberList == null && <p style={{ textAlign: 'center', color: C.textTer, fontSize: 13 }}>…</p>}
              {(memberList || []).map(m => {
                const name = m.full_name || m.username || '?'
                return (
                  <div key={m.id} onClick={() => openProfile(m.user_id)} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 8px', cursor: 'pointer' }}>
                    <div style={{ width: 42, height: 42, borderRadius: '50%', overflow: 'hidden', flexShrink: 0, background: C.accent, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--color-on-accent)', fontWeight: 700 }}>
                      {m.avatar_url ? <img src={m.avatar_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : name.trim()[0]?.toUpperCase()}
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <p style={{ fontSize: 14.5, fontWeight: 600, color: C.text, margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{name}</p>
                      <p style={{ fontSize: 12, color: m.role === 'admin' ? C.accentDark : C.textTer, fontWeight: m.role === 'admin' ? 700 : 400, margin: 0 }}>{m.role === 'admin' ? t('Admin') : `@${m.username || 'user'}`}</p>
                    </div>
                    <ChevronRight size={16} color={C.textTer} />
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {/* Fragen & Antworten (nur Nicht-Mitglieder) – wie ein Chat */}
        {!isMember && user && (
          <div style={{ marginBottom: 12 }}>
            {myQuestions.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 12 }}>
                {myQuestions.map(q => (
                  <div key={q.id} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <div style={{ alignSelf: 'flex-end', maxWidth: '82%', padding: '9px 13px', borderRadius: '18px 18px 5px 18px', background: C.accent, color: 'var(--color-on-accent)', fontSize: 14, lineHeight: 1.45, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                      {q.question}
                    </div>
                    {q.status === 'answered' && q.answer ? (
                      <div style={{ alignSelf: 'flex-start', maxWidth: '82%', padding: '9px 13px', borderRadius: '18px 18px 18px 5px', background: C.bgSec, border: `1px solid ${C.border}`, color: C.text, fontSize: 14, lineHeight: 1.45, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                        <span style={{ display: 'block', fontSize: 11, fontWeight: 700, color: C.accentDark, marginBottom: 2 }}>
                          {q.answererName ? t('Antwort von {name}', { name: q.answererName }) : t('Antwort der Gemeinde')}
                        </span>
                        {q.answer}
                      </div>
                    ) : (
                      <p style={{ alignSelf: 'flex-start', fontSize: 11.5, fontStyle: 'italic', color: C.textTer, margin: '0 0 0 4px' }}>
                        {t('Noch keine Antwort – du wirst benachrichtigt.')}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
            {asking ? (
              <div>
                <textarea
                  autoFocus
                  value={question}
                  onChange={e => setQuestion(e.target.value.slice(0, 500))}
                  placeholder={t('Was möchtest du die Gemeinde fragen?')}
                  rows={3}
                  style={{ width: '100%', padding: '10px 13px', borderRadius: 12, border: `1.5px solid ${C.border}`, background: C.bgSec, fontSize: 14, color: C.text, resize: 'none', boxSizing: 'border-box' }}
                />
                <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                  <button onClick={() => setAsking(false)} style={{ flex: 1, padding: '10px 0', borderRadius: 10, border: `1.5px solid ${C.border}`, background: 'none', fontSize: 13, color: C.textSec, cursor: 'pointer' }}>{t('Abbrechen')}</button>
                  <button
                    onClick={handleSendQuestion}
                    disabled={!question.trim() || sending}
                    style={{ flex: 1, padding: '10px 0', borderRadius: 10, border: 'none', background: question.trim() ? C.accent : C.border, color: question.trim() ? 'var(--color-on-accent)' : C.textTer, fontSize: 13, fontWeight: 600, cursor: question.trim() ? 'pointer' : 'not-allowed', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}
                  >
                    <Send size={13} /> {sending ? t('Sende…') : t('Senden')}
                  </button>
                </div>
              </div>
            ) : (
              <button
                onClick={() => setAsking(true)}
                style={{ width: '100%', padding: '13px 0', border: `1.5px solid ${C.border}`, borderRadius: 14, background: 'none', color: C.text, fontSize: 14, fontWeight: 600, cursor: 'pointer' }}
              >
                {myQuestions.length > 0 ? t('Weitere Frage stellen') : t('Frage an die Gemeinde stellen')}
              </button>
            )}
          </div>
        )}

        {isMember && (
          <button
            onClick={() => { onClose(); navigate(`/community/${gemeinde.id}`) }}
            style={{
              width: '100%', padding: '13px 0', border: 'none',
              borderRadius: 14, background: C.accent, color: 'var(--color-on-accent)',
              fontSize: 14, fontWeight: 600, cursor: 'pointer',
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
            }}
          >
            <ArrowRight size={15} /> {t('Zur Community')}
          </button>
        )}
      </div>
    </div>,
    document.body
  )
}
