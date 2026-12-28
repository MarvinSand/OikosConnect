import { useState } from 'react'
import { Copy, Share2, Flag, Lock, Globe, ChevronDown, Pencil, Check, MessageCircle, Trash2, Volume2 } from 'lucide-react'
import CreedComments from './CreedComments'
import VoicePlayer from '../common/VoicePlayer'
import { mediaUrl } from '../../lib/media'
import { useT, getLang, getLocale } from '../../i18n'

const loc = () => getLocale()

export function formatCreedDate(iso) {
  if (!iso) return ''
  return new Date(iso).toLocaleDateString(loc(), { day: 'numeric', month: 'short', year: 'numeric' })
}

export function formatConfessedAt(iso) {
  const d = new Date(iso)
  return `${d.toLocaleDateString(loc(), { day: 'numeric', month: 'short', year: 'numeric' })} · ${d.toLocaleTimeString(loc(), { hour: '2-digit', minute: '2-digit' })}`
}

// Eine Zeile für "Meine Bekenntnisse" (Profil-Tab), "Öffentliche Bekenntnisse
// entdecken" (Profil-Tab) und die öffentlichen Bekenntnisse auf fremden
// Profilen (UserCreedsTab) - dieselbe Darstellung, nur die verfügbaren
// Aktionen (Bearbeiten/Übernehmen/Melden) unterscheiden sich je Kontext.
//
// Konvention: eine Zeile mit bible_reference = null und "§ "-Präfix im body
// ist ein Abschnittstitel (siehe phase65b_discipleship_seed.sql).
export function CreedRow({
  creed, isOwn, isOfficial, expanded, lines, confessionCount, historyOpen, history,
  commentCount, onCommentCountChange,
  onToggleExpand, onEdit, onShare, onAdopt, onReport, onConfess, onDeleteConfession, onToggleHistory, onOpenLine,
}) {
  const { t } = useT()
  const [commentsOpen, setCommentsOpen] = useState(false)
  return (
    <div className="rounded-2xl" style={{ backgroundColor: 'var(--color-bg-secondary)' }}>
      <div className="flex items-center gap-1.5 pl-1 pr-3 py-2">
        <button onClick={onToggleExpand} className="flex-1 flex items-center gap-2 min-w-0 text-left px-2.5 py-1.5">
          <ChevronDown size={16} style={{ color: 'var(--color-text-tertiary)', transform: expanded ? 'rotate(180deg)' : 'none', flexShrink: 0, transition: 'transform 0.15s' }} />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <p className="truncate" style={{ fontSize: 14, fontWeight: 600, color: 'var(--color-text)' }}>{creed.title}</p>
              {isOwn && creed.audio_path && <Volume2 size={13} aria-label={t('Mit Audio')} style={{ color: 'var(--color-accent-dark)', flexShrink: 0 }} />}
              {isOwn && (creed.visibility === 'public' ? <Globe size={12} style={{ color: 'var(--color-text-tertiary)', flexShrink: 0 }} /> : <Lock size={12} style={{ color: 'var(--color-text-tertiary)', flexShrink: 0 }} />)}
            </div>
            {!isOwn && (
              <p style={{ fontSize: 11.5, color: 'var(--color-text-tertiary)' }}>
                {creed.audio_path && <Volume2 size={12} aria-label={t('Mit Audio')} style={{ color: 'var(--color-accent-dark)', display: 'inline', verticalAlign: '-2px', marginRight: 4 }} />}
                {isOfficial ? t('Offiziell') : t('von {name}', { name: creed.profiles?.full_name || creed.profiles?.username || t('Jemandem') })}
                {creed.created_at && ` · ${formatCreedDate(creed.created_at)}`}
                {creed.adoption_count > 0 && ` · ${t('{n}× übernommen', { n: creed.adoption_count })}`}
              </p>
            )}
            {isOwn && creed.adoption_count > 0 && (
              <p style={{ fontSize: 11.5, color: 'var(--color-text-tertiary)' }}>{t('{n}× übernommen', { n: creed.adoption_count })}</p>
            )}
            {isOwn && creed.source_creed_id && (
              <p style={{ fontSize: 11.5, color: 'var(--color-text-tertiary)' }}>{t('Kopie')}</p>
            )}
          </div>
        </button>

        {onShare && (
          <button onClick={onShare} aria-label={t('Teilen')} className="p-1.5 flex-shrink-0"><Share2 size={15} style={{ color: 'var(--color-text-tertiary)' }} /></button>
        )}
        {isOwn && onEdit && (
          <button onClick={onEdit} className="p-1.5 flex-shrink-0"><Pencil size={15} style={{ color: 'var(--color-text-tertiary)' }} /></button>
        )}
        {!isOwn && !isOfficial && onReport && (
          <button onClick={onReport} className="p-1.5 flex-shrink-0"><Flag size={15} style={{ color: 'var(--color-text-tertiary)' }} /></button>
        )}
        {!isOwn && onAdopt && (
          <button onClick={onAdopt} className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold flex-shrink-0" style={{ backgroundColor: 'var(--color-accent)', color: 'var(--color-on-accent)' }}>
            <Copy size={12} /> {t('Übernehmen')}
          </button>
        )}

        {/* Abhak-Kästchen + Zähler + kleines Dropdown mit dem Verlauf */}
        <div className="flex items-center gap-1 flex-shrink-0 relative">
          <button
            onClick={onConfess}
            title={t('Bekannt - abhaken')}
            className="w-7 h-7 rounded-md flex items-center justify-center flex-shrink-0"
            style={{ backgroundColor: 'var(--color-bg)', border: '1.5px solid var(--color-accent)' }}
          >
            <Check size={14} style={{ color: 'var(--color-accent-dark)' }} />
          </button>
          <span style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--color-text-tertiary)', minWidth: 14, textAlign: 'center' }}>
            {confessionCount}
          </span>
          <button
            onClick={onToggleHistory}
            title={t('Verlauf anzeigen')}
            className="w-6 h-6 rounded-md flex items-center justify-center flex-shrink-0"
            style={{ backgroundColor: 'var(--color-bg)' }}
          >
            <ChevronDown size={13} style={{ color: 'var(--color-text-tertiary)', transform: historyOpen ? 'rotate(180deg)' : 'none' }} />
          </button>

          {historyOpen && (
            <div
              style={{
                position: 'absolute', top: '120%', right: 0, zIndex: 30, width: 210,
                backgroundColor: 'var(--color-bg)', border: '1px solid var(--color-border)', borderRadius: 12,
                boxShadow: '0 8px 24px rgba(0,0,0,0.18)', padding: '10px 12px', maxHeight: 220, overflowY: 'auto',
              }}
            >
              <p style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--color-text)', marginBottom: 6 }}>
                {t('{n}× bekannt', { n: confessionCount })}
              </p>
              {!history && <p style={{ fontSize: 12, color: 'var(--color-text-tertiary)' }}>{t('Lädt…')}</p>}
              {history?.length === 0 && <p style={{ fontSize: 12, color: 'var(--color-text-tertiary)' }}>{t('Noch nicht abgehakt.')}</p>}
              {history?.map(h => (
                <div key={h.id} className="flex items-center justify-between gap-2" style={{ padding: '3px 0' }}>
                  <p style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>{formatConfessedAt(h.confessed_at)}</p>
                  <button onClick={() => onDeleteConfession?.(h.id)} title={t('Eintrag entfernen')} aria-label={t('Eintrag entfernen')} className="p-1 flex-shrink-0" style={{ color: 'var(--color-text-tertiary)' }}>
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {expanded && (
        <>
        <div className="px-4 pb-4">
          {creed.audio_path && (
            <div className="mb-3 rounded-xl px-3 py-2" style={{ backgroundColor: 'var(--color-bg)', color: 'var(--color-text)' }}>
              <p style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--color-text-tertiary)' }}>{t('Vorlesen lassen')}</p>
              <VoicePlayer src={mediaUrl(creed.audio_path)} duration={creed.audio_duration} maxWidth="100%" />
            </div>
          )}
          {!lines && <p style={{ fontSize: 13, color: 'var(--color-text-tertiary)' }}>{t('Lädt…')}</p>}
          {lines?.map(line => (
            line.bible_reference === null && line.body.startsWith('§ ') ? (
              <p key={line.id} className="mt-3 mb-1 first:mt-0" style={{ fontSize: 12, fontWeight: 700, letterSpacing: '0.02em', textTransform: 'uppercase', color: 'var(--color-accent-dark)' }}>
                {line.body.replace(/^§\s*/, '')}
              </p>
            ) : line.bible_reference ? (
              <button key={line.id} onClick={() => onOpenLine(line)} className="block w-full text-left py-1">
                <span style={{ fontSize: 14, color: 'var(--color-text)', lineHeight: 1.6 }}>{line.body} </span>
                <span style={{ fontSize: 11.5, color: 'var(--color-accent-dark)', fontWeight: 600 }}>{line.bible_reference}</span>
              </button>
            ) : (
              <p key={line.id} className="py-1" style={{ fontSize: 14, color: 'var(--color-text)', lineHeight: 1.6 }}>{line.body}</p>
            )
          ))}
        </div>
        <button
          onClick={() => setCommentsOpen(v => !v)}
          className="flex items-center gap-1.5 px-4 pb-3"
          style={{ fontSize: 12, fontWeight: 600, color: commentsOpen ? 'var(--color-accent-dark)' : 'var(--color-text-tertiary)' }}
        >
          <MessageCircle size={14} />
          {commentCount > 0 ? (commentCount === 1 ? t('1 Kommentar') : t('{n} Kommentare', { n: commentCount })) : t('Kommentieren')}
        </button>

        {commentsOpen && <CreedComments creedId={creed.id} onCountChange={onCommentCountChange} />}
        </>
      )}
    </div>
  )
}
