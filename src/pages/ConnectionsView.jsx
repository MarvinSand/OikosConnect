import { useParams, useNavigate, useSearchParams } from 'react-router-dom'
import { useGoBack } from '../hooks/useGoBack'
import { useState } from 'react'
import { ArrowLeft, Search } from 'lucide-react'
import { useAuth } from '../hooks/useAuth'
import { useT } from '../i18n'
import { useConnectionsList } from '../hooks/useConnectionsList'
import { useFriendships } from '../hooks/useFriendships'
import { useToast } from '../context/ToastContext'
import { profilePreviewState } from '../lib/profilePreview'

function getInitials(name) {
  if (!name) return '?'
  return name.trim().split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase()
}

function Avatar({ profile, size = 44 }) {
  const initials = getInitials(profile?.full_name || profile?.username)
  if (profile?.avatar_url) {
    return (
      <img
        src={profile.avatar_url}
        alt=""
        style={{
          width: size,
          height: size,
          borderRadius: '50%',
          objectFit: 'cover',
          flexShrink: 0,
          border: '1px solid var(--color-border)',
        }}
      />
    )
  }
  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: '50%',
        flexShrink: 0,
        backgroundColor: 'var(--color-bg-secondary)',
        color: 'var(--color-text-secondary)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontSize: size * 0.36,
        fontWeight: 700,
        border: '1px solid var(--color-border)',
      }}
    >
      {initials}
    </div>
  )
}

export default function ConnectionsView() {
  const { t } = useT()
  const { id } = useParams() // optional :id param – if absent, show own connections
  const navigate = useNavigate()
  const goBack = useGoBack()
  const { user } = useAuth()
  const profileUserId = id || user?.id
  const [searchParams] = useSearchParams()
  const mutualOnly = !!id && id !== user?.id && searchParams.get('mutual') === '1'
  const { connections, totalCount, loading, query, searchConnections } = useConnectionsList(profileUserId, { mutual: mutualOnly })
  const { getFriendshipStatus, getFriendship, sendRequest, acceptRequest } = useFriendships()
  const { showToast } = useToast()
  const [busyId, setBusyId] = useState(null)

  async function handleAction(e, personId, status) {
    e.stopPropagation()
    setBusyId(personId)
    try {
      if (status === 'none') { await sendRequest(personId); showToast(t('Anfrage gesendet ✓')) }
      else if (status === 'received') {
        const f = getFriendship(personId)
        if (f) { await acceptRequest(f.id); showToast(t('Verbunden ✓')) }
      }
    } catch (err) {
      showToast(err.message || t('Fehler'), 'error')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="bg-bg min-h-full pb-24 md:pb-10 page-col">
      {/* Header */}
      <header
        className="flex items-center gap-3 px-2"
        style={{
          height: 52,
          borderBottom: '1px solid var(--color-border)',
          backgroundColor: 'var(--color-bg)',
          position: 'sticky',
          top: 0,
          zIndex: 10,
        }}
      >
        <button
          onClick={goBack}
          style={{
            width: 40,
            height: 40,
            border: 'none',
            background: 'none',
            cursor: 'pointer',
            color: 'var(--color-text)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
          aria-label={t('Zurück')}
        >
          <ArrowLeft size={22} />
        </button>
        <h2 style={{ fontSize: 17, fontWeight: 700, color: 'var(--color-text)', letterSpacing: '-0.01em' }}>
          {mutualOnly ? t('Gemeinsame Geschwister') : t('Geschwister')} {totalCount > 0 && <span style={{ color: 'var(--color-text-secondary)', fontWeight: 500 }}>({totalCount})</span>}
        </h2>
      </header>

      {/* Search */}
      <div className="px-4 pt-3">
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '10px 12px',
            borderRadius: 10,
            backgroundColor: 'var(--color-bg-secondary)',
          }}
        >
          <Search size={16} style={{ color: 'var(--color-text-tertiary)', flexShrink: 0 }} />
          <input
            type="text"
            value={query}
            onChange={e => searchConnections(e.target.value)}
            placeholder={t('Suchen…')}
            style={{
              flex: 1,
              border: 'none',
              outline: 'none',
              background: 'transparent',
              fontSize: 14,
              color: 'var(--color-text)',
            }}
          />
        </div>
      </div>

      {/* List */}
      <div className="px-2 pt-2">
        {loading && (
          <p style={{ padding: 24, textAlign: 'center', color: 'var(--color-text-tertiary)', fontSize: 13 }}>
            {t('Lade…')}
          </p>
        )}
        {!loading && connections.length === 0 && (
          <p style={{ padding: 32, textAlign: 'center', color: 'var(--color-text-tertiary)', fontSize: 14 }}>
            {query ? t('Keine Treffer') : t('Noch keine Geschwister')}
          </p>
        )}
        {!loading && connections.map(c => (
          <button
            key={c.id}
            onClick={() => navigate(`/user/${c.id}`, { state: profilePreviewState(c) })}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              width: '100%',
              padding: '10px 14px',
              border: 'none',
              background: 'none',
              cursor: 'pointer',
              borderRadius: 10,
              textAlign: 'left',
            }}
          >
            <Avatar profile={c} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <p
                style={{
                  fontSize: 15,
                  fontWeight: 600,
                  color: 'var(--color-text)',
                  margin: 0,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {c.full_name || c.username || '—'}
              </p>
              {c.username && (
                <p style={{ fontSize: 13, color: 'var(--color-text-secondary)', margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  @{c.username}
                </p>
              )}
            </div>
            {c.id !== user?.id && (() => {
              const st = getFriendshipStatus(c.id)
              const active = st === 'none' || st === 'received'
              const label = st === 'friends' ? t('Verbunden') : st === 'sent' ? t('Angefragt') : st === 'received' ? t('Annehmen') : t('Anfrage senden')
              return (
                <span
                  role={active ? 'button' : undefined}
                  onClick={active ? (e) => handleAction(e, c.id, st) : undefined}
                  style={{
                    flexShrink: 0, padding: '6px 12px', borderRadius: 16, fontSize: 12, fontWeight: 600,
                    opacity: busyId === c.id ? 0.5 : 1,
                    background: active ? 'var(--color-accent)' : 'transparent',
                    color: active ? 'var(--color-on-accent)' : 'var(--color-text-secondary)',
                    border: active ? 'none' : '1px solid var(--color-border)',
                  }}
                >
                  {label}
                </span>
              )
            })()}
          </button>
        ))}
      </div>
    </div>
  )
}
