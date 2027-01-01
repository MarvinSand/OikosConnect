import { useState, useEffect, useRef } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { UserPlus, Check, ChevronDown, ChevronUp, Loader2 } from 'lucide-react'
import { useAuth } from '../../hooks/useAuth'
import { useFriendships } from '../../hooks/useFriendships'
import { supabase } from '../../lib/supabase'
import { readCache, writeCache } from '../../lib/swrCache'
import ProfileListOverlay from '../feed/ProfileListOverlay'
import { profilePreviewState } from '../../lib/profilePreview'
import SearchField from '../common/SearchField'
import { useT, tr } from '../../i18n'
import { useRefresh, useRefreshTick } from '../../lib/pullRefresh'

const PREVIEW_COUNT = 3
const PAGE = 20

function initialsOf(name) {
  const letters = (name || '?').trim().split(/\s+/)
    .map(w => Array.from(w).find(ch => /[\p{L}\p{N}]/u.test(ch)) || '').join('')
  return Array.from(letters).slice(0, 2).join('').toUpperCase() || '?'
}

function Avatar({ name, size, avatarUrl, isChristian, ring }) {
  const base = {
    width: size, height: size, borderRadius: '50%', flexShrink: 0,
    border: ring ? '2px solid var(--color-bg-secondary)' : 'none',
  }
  if (avatarUrl) {
    return <img src={avatarUrl} alt="" width={size} height={size} loading="lazy" decoding="async" style={{ ...base, objectFit: 'cover', display: 'block' }} />
  }
  return (
    <div style={{
      ...base, display: 'flex', alignItems: 'center', justifyContent: 'center',
      backgroundColor: isChristian === false ? 'var(--color-warm-1)' : 'var(--color-accent)',
      color: isChristian === false ? 'var(--color-bg)' : 'var(--color-on-accent)',
      fontFamily: 'var(--font-ui)', fontSize: size * 0.36, fontWeight: 700,
    }}>{initialsOf(name)}</div>
  )
}

// Bis zu 3 überlappende Profilbilder + „X gemeinsame Geschwister“ (antippbar)
function MutualLine({ person, onOpen }) {
  const { t } = useT()
  const shown = person.mutualPeople.slice(0, 3)
  return (
    <button
      onClick={e => { e.stopPropagation(); onOpen(person) }}
      style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 3, padding: 0, border: 'none', background: 'none', cursor: 'pointer', textAlign: 'left', maxWidth: '100%' }}
    >
      <span style={{ display: 'flex' }}>
        {shown.map((m, i) => (
          <span key={m.id} style={{ marginLeft: i === 0 ? 0 : -8, display: 'flex' }}>
            <Avatar name={m.full_name || m.username} size={20} avatarUrl={m.avatar_url} ring />
          </span>
        ))}
      </span>
      <span style={{ fontFamily: 'var(--font-ui)', fontSize: 11.5, fontWeight: 600, color: 'var(--color-accent-dark)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
        {person.mutualCount === 1 ? t('1 gemeinsames Geschwister') : t('{n} gemeinsame Geschwister', { n: person.mutualCount })}
      </span>
    </button>
  )
}

const SORTS = [
  { key: 'mutual', label: 'Passend' },
  { key: 'name', label: 'A–Z' },
  { key: 'new', label: 'Neu dabei' },
]

function normalize(rows) {
  return (rows || []).map(p => ({
    ...p,
    mutualCount: p.mutual_count || 0,
    mutualPeople: p.mutual_people || [],
  }))
}

// Geschwister finden im Community-Tab: standardmäßig die „passendsten“
// (meiste gemeinsame Geschwister), wenige sichtbar, „Alle anzeigen“ klappt die
// volle Liste auf. Suche, Sortierung nach Name und nach Kontoalter.
export default function SiblingsSection() {
  const { t } = useT()
  const navigate = useNavigate()
  const { user } = useAuth()
  const { getFriendshipStatus, sendRequest } = useFriendships()
  const [sort, setSort] = useState('mutual')
  const [query, setQuery] = useState('')
  const [expanded, setExpanded] = useState(false)
  const q = query.trim()

  // „Neu dabei → Alle“ auf „Aktuelles“ führt direkt zu den Neuen
  const location = useLocation()
  const rootRef = useRef(null)
  const wantsNew = location.state?.people === 'new'
  useEffect(() => {
    if (!wantsNew) return undefined
    setSort('new'); setExpanded(true)
    const timer = setTimeout(() => rootRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 500) // erst wechselt der Reiter
    return () => clearTimeout(timer)
  }, [location.key, wantsNew])

  const [cached] = useState(() => readCache(user?.id, 'siblingDirectory:mutual'))
  const [rows, setRows] = useState(cached ?? [])
  const [loading, setLoading] = useState(!cached)
  const [loadingMore, setLoadingMore] = useState(false)
  const [hasMore, setHasMore] = useState(true)
  const [sentIds, setSentIds] = useState(new Set())
  const [sendingId, setSendingId] = useState(null)
  const [mutualFor, setMutualFor] = useState(null)
  const reqRef = useRef(0)
  const [totalUsers, setTotalUsers] = useState(() => readCache(user?.id, 'totalUserCount') ?? null)

  const tick = useRefreshTick()
  useEffect(() => {
    if (!user) return
    supabase.rpc('get_total_user_count').then(({ data, error }) => {
      if (error || typeof data !== 'number') return
      setTotalUsers(data)
      writeCache(user.id, 'totalUserCount', data)
    })
  }, [user?.id, tick])

  async function loadFirst() {
    const reqId = ++reqRef.current
    const { data, error } = await supabase.rpc('get_sibling_directory', {
      p_sort: sort, p_query: q || null, p_limit: PAGE, p_offset: 0,
    })
    if (reqId !== reqRef.current) return
    if (!error) {
      const next = normalize(data)
      setRows(next)
      setHasMore((data || []).length >= PAGE)
      if (!q) writeCache(user.id, `siblingDirectory:${sort}`, next)
    }
    setLoading(false)
  }
  useRefresh(() => user && loadFirst())

  useEffect(() => {
    if (!user) return
    ++reqRef.current // Antworten zur vorigen Auswahl verwerfen
    const useCache = !q && sort !== 'mutual'
    if (useCache) {
      const c = readCache(user.id, `siblingDirectory:${sort}`)
      if (c) { setRows(c); setLoading(false) } else setLoading(true)
    } else if (q || rows.length === 0) setLoading(true)
    const timer = setTimeout(loadFirst, q ? 300 : 0)
    return () => clearTimeout(timer)
  }, [user?.id, sort, q])

  async function loadMore() {
    setLoadingMore(true)
    const reqId = reqRef.current
    const { data, error } = await supabase.rpc('get_sibling_directory', {
      p_sort: sort, p_query: q || null, p_limit: PAGE, p_offset: rows.length,
    })
    if (reqId === reqRef.current && !error) {
      const next = normalize(data)
      setRows(prev => [...prev, ...next.filter(n => !prev.some(p => p.id === n.id))])
      setHasMore((data || []).length >= PAGE)
    }
    setLoadingMore(false)
  }

  async function handleAdd(id) {
    setSendingId(id)
    try {
      await sendRequest(id)
      setSentIds(prev => new Set(prev).add(id))
    } catch {
      // stiller Fehlschlag – erneut versuchbar
    } finally {
      setSendingId(null)
    }
  }

  const list = rows.filter(p => getFriendshipStatus(p.id) !== 'friends')
  const showAll = expanded || !!q
  const visible = showAll ? list : list.slice(0, PREVIEW_COUNT)
  const canExpand = !q && (list.length > PREVIEW_COUNT || hasMore)

  function open(p) {
    navigate(`/user/${p.id}`, { state: profilePreviewState(p) })
  }

  function subline(p) {
    if (p.mutualCount > 0) return <MutualLine person={p} onOpen={setMutualFor} />
    const bits = [p.username ? `@${p.username}` : null, p.city].filter(Boolean).join(' · ')
    return <p style={{ fontFamily: 'var(--font-ui)', fontSize: 11.5, color: 'var(--color-text-muted)', margin: '3px 0 0', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{bits}</p>
  }

  function action(p) {
    const status = sentIds.has(p.id) ? 'sent' : getFriendshipStatus(p.id)
    if (status === 'sent') return <span style={badge}><Check size={12} />{' '}{t('Angefragt')}</span>
    if (status === 'received') return <span style={badge}>{t('Anfrage erhalten')}</span>
    return (
      <button
        onClick={() => handleAdd(p.id)}
        disabled={sendingId === p.id}
        style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '8px 13px', borderRadius: 999, border: 'none', backgroundColor: 'var(--color-accent)', color: 'var(--color-on-accent)', fontFamily: 'var(--font-ui)', fontSize: 12.5, fontWeight: 700, cursor: 'pointer', flexShrink: 0, opacity: sendingId === p.id ? 0.6 : 1 }}
      >
        {sendingId === p.id ? '…' : <><UserPlus size={13} />{' '}{t('Verbinden')}</>}
      </button>
    )
  }

  return (
    <div ref={rootRef} style={{ scrollMarginTop: 16 }}>
      <div className="home-sec-head"><h2>{t('Geschwister finden')}</h2></div>

      {/* Suche */}
      <div style={{ marginBottom: 12 }}><SearchField value={query} onChange={setQuery} placeholder={t('Name oder Username suchen…')} /></div>

      {/* Sortierung */}
      <div style={{ display: 'flex', gap: 6, marginBottom: 12, overflowX: 'auto' }} className="hide-scrollbar">
        {SORTS.map(s => {
          const active = sort === s.key
          return (
            <button
              key={s.key}
              onClick={() => setSort(s.key)}
              style={{ flexShrink: 0, padding: '6px 13px', borderRadius: 999, cursor: 'pointer', fontFamily: 'var(--font-ui)', fontSize: 12.5, fontWeight: 600, whiteSpace: 'nowrap', border: `1.5px solid ${active ? 'var(--color-accent)' : 'var(--color-border)'}`, backgroundColor: active ? 'var(--color-accent-light)' : 'var(--color-bg)', color: active ? 'var(--color-accent-dark)' : 'var(--color-text-secondary)' }}
            >{tr(s.label)}</button>
          )
        })}
      </div>

      {/* Liste */}
      {loading && list.length === 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {[1, 2, 3].map(i => <div key={i} style={{ height: 64, borderRadius: 16, backgroundColor: 'var(--color-bg-secondary)', animation: 'pulse 1.5s ease-in-out infinite' }} />)}
        </div>
      )}

      {!loading && list.length === 0 && (
        <p style={{ fontFamily: 'var(--font-ui)', fontSize: 13, color: 'var(--color-text-muted)', textAlign: 'center', padding: '12px 0', margin: 0 }}>
          {q ? t('Keine Nutzer gefunden.') : t('Noch keine Vorschläge.')}
        </p>
      )}

      {list.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, opacity: loading ? 0.6 : 1, transition: 'opacity 0.15s' }}>
          {visible.map(p => {
            const name = p.full_name || p.username || tr('Unbekannt')
            return (
              <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 12px', borderRadius: 16, backgroundColor: 'var(--color-bg-secondary)', border: '1px solid var(--color-border)' }}>
                <button onClick={() => open(p)} aria-label={name} style={{ border: 'none', background: 'none', padding: 0, cursor: 'pointer', display: 'flex' }}>
                  <Avatar name={name} size={46} avatarUrl={p.avatar_url} isChristian={p.is_christian} />
                </button>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <button onClick={() => open(p)} style={{ border: 'none', background: 'none', padding: 0, cursor: 'pointer', textAlign: 'left', display: 'block', maxWidth: '100%' }}>
                    <span style={{ display: 'block', fontFamily: 'var(--font-ui)', fontSize: 14.5, fontWeight: 700, color: 'var(--color-text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{name}</span>
                  </button>
                  {subline(p)}
                </div>
                {action(p)}
              </div>
            )
          })}
        </div>
      )}

      {list.length > 0 && !q && (canExpand || expanded) && (
        <div style={{ marginTop: 10, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 20 }}>
          {!expanded ? (
            <button onClick={() => setExpanded(true)} style={linkBtn}>
              {t('Alle anzeigen')}{totalUsers != null ? ` (${totalUsers})` : ''}<ChevronDown size={14} />
            </button>
          ) : (
            <>
              {hasMore && (
                <button onClick={loadMore} disabled={loadingMore} style={linkBtn}>
                  {loadingMore ? <Loader2 size={15} className="animate-spin" /> : <>{t('Mehr laden')}<ChevronDown size={14} /></>}
                </button>
              )}
              <button onClick={() => setExpanded(false)} style={linkBtn}>
                {t('Weniger anzeigen')}<ChevronUp size={14} />
              </button>
            </>
          )}
        </div>
      )}

      {q && hasMore && list.length > 0 && (
        <button
          onClick={loadMore}
          disabled={loadingMore}
          style={{ marginTop: 10, width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, padding: 10, borderRadius: 12, border: '1.5px solid var(--color-border)', background: 'var(--color-bg)', color: 'var(--color-text-secondary)', fontFamily: 'var(--font-ui)', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}
        >
          {loadingMore ? <Loader2 size={15} className="animate-spin" /> : t('Mehr laden')}
        </button>
      )}

      {mutualFor && (
        <ProfileListOverlay
          title={t('Gemeinsame Geschwister mit {v1}', { v1: mutualFor.full_name || mutualFor.username })}
          items={mutualFor.mutualPeople.map(p => ({
            id: p.id,
            title: p.full_name || p.username,
            subtitle: p.username ? `@${p.username}` : undefined,
            avatarUrl: p.avatar_url,
          }))}
          onClose={() => setMutualFor(null)}
          onSelect={item => { setMutualFor(null); navigate(`/user/${item.id}`, { state: profilePreviewState(item) }) }}
        />
      )}
    </div>
  )
}

const badge = {
  display: 'inline-flex', alignItems: 'center', gap: 4, padding: '7px 12px', borderRadius: 999, flexShrink: 0,
  border: '1px solid var(--color-border)', backgroundColor: 'var(--color-bg)', color: 'var(--color-text-muted)',
  fontFamily: 'var(--font-ui)', fontSize: 12, fontWeight: 600,
}

const linkBtn = {
  display: 'inline-flex', alignItems: 'center', gap: 4, padding: '10px 4px', border: 'none', background: 'none', cursor: 'pointer',
  fontFamily: 'var(--font-ui)', fontSize: 13.5, fontWeight: 700, color: 'var(--color-accent-dark)',
}
