import { useState } from 'react'
import { Copy, Share2, Flag, Lock, Globe, ChevronDown, Pencil, Check, MessageCircle, Volume2, Pin, Trash2 } from 'lucide-react'
import CreedComments from './CreedComments'
import CreedText from './CreedText'
import CreedConfessors from './CreedConfessors'
import CreedHistoryMenu from './CreedHistoryMenu'
import { useT, getLang, getLocale } from '../../i18n'

const loc = () => getLocale()

export function formatCreedDate(iso) {
  if (!iso) return ''
  return new Date(iso).toLocaleDateString(loc(), { day: 'numeric', month: 'short', year: 'numeric' })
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
  pinned, onUnpin, confessors, shown, onToggleShown,
  onToggleExpand, onEdit, onDelete, onShare, onAdopt, onReport, onConfess, onDeleteConfession, onToggleHistory, onOpenLine,
}) {
  const { t } = useT()
  const [commentsOpen, setCommentsOpen] = useState(false)
  const othersSee = shown && !(isOwn && creed.visibility === 'private')
  const meta = (isOwn
    ? [creed.visibility === 'public' ? t('Öffentlich') : creed.visibility === 'private' ? t('Privat') : null, creed.source_creed_id ? t('Kopie') : null]
    : [isOfficial ? t('Offiziell') : t('von {name}', { name: creed.profiles?.full_name || creed.profiles?.username || t('Jemandem') }), creed.created_at ? formatCreedDate(creed.created_at) : null]
  ).concat(creed.adoption_count > 0 ? t('{n}× übernommen', { n: creed.adoption_count }) : null).filter(Boolean).join(' · ')
  return (
    <div className="rounded-2xl" style={{ backgroundColor: 'var(--color-bg-secondary)' }}>
      {/* Titel und Angaben über die volle Breite, Aktionen darunter - so bleibt auch auf schmalen Handys alles lesbar. */}
      <button onClick={onToggleExpand} aria-expanded={expanded} className="w-full flex items-start gap-3 text-left px-4 pt-3.5 pb-2.5">
        <div className="flex-1 min-w-0">
          <p style={{ fontSize: 15.5, fontWeight: 700, lineHeight: 1.35, color: 'var(--color-text)' }}>{creed.title}</p>
          <p style={{ fontSize: 12, lineHeight: 1.5, color: 'var(--color-text-tertiary)', marginTop: 2 }}>
            {pinned && <Pin size={13} aria-label={t('Angepinnt')} style={{ display: 'inline', verticalAlign: '-2px', marginRight: 5, color: 'var(--color-accent-dark)' }} />}
            {creed.audio_path && <Volume2 size={13} aria-label={t('Mit Audio')} style={{ display: 'inline', verticalAlign: '-2px', marginRight: 5, color: 'var(--color-accent-dark)' }} />}
            {isOwn && (creed.visibility === 'public' ? <Globe size={12} style={{ display: 'inline', verticalAlign: '-2px', marginRight: 5 }} /> : <Lock size={12} style={{ display: 'inline', verticalAlign: '-2px', marginRight: 5 }} />)}
            {meta}
          </p>
        </div>
        <ChevronDown size={18} style={{ color: 'var(--color-text-tertiary)', transform: expanded ? 'rotate(180deg)' : 'none', flexShrink: 0, marginTop: 2, transition: 'transform 0.15s' }} />
      </button>

      <div className="flex items-center flex-wrap gap-2 px-3 pb-3">
        {/* Abhaken mit Zähler + Verlauf */}
        <div className="flex items-center relative rounded-full" style={{ backgroundColor: 'var(--color-fill)' }}>
          <button onClick={onConfess} title={t('Bekannt - abhaken')} className="flex items-center gap-1.5 pl-3 pr-2" style={{ height: 34, fontSize: 12.5, fontWeight: 700, color: 'var(--color-text)', whiteSpace: 'nowrap' }}>
            <Check size={15} style={{ color: 'var(--color-accent-dark)' }} />
            {confessionCount > 0 ? t('{n}× bekannt', { n: confessionCount }) : t('Abhaken')}
          </button>
          <button onClick={onToggleHistory} aria-expanded={historyOpen} title={t('Sichtbarkeit und Verlauf')} aria-label={t('Sichtbarkeit und Verlauf')} className="pl-1 pr-2.5 flex items-center gap-1" style={{ height: 34 }}>
            {othersSee && <Globe size={13} aria-label={t('Öffentlich')} style={{ color: 'var(--color-text-tertiary)' }} />}
            <ChevronDown size={14} style={{ color: 'var(--color-text-tertiary)', transform: historyOpen ? 'rotate(180deg)' : 'none' }} />
          </button>

          {historyOpen && (
            <CreedHistoryMenu
              history={history} shown={shown} onToggleShown={onToggleShown}
              creedPrivate={isOwn && creed.visibility === 'private'} onDelete={onDeleteConfession}
            />
          )}
        </div>

        <div className="flex items-center gap-1 ml-auto">
          {onShare && (
            <button onClick={onShare} aria-label={t('Teilen')} className="p-2"><Share2 size={17} style={{ color: 'var(--color-text-tertiary)' }} /></button>
          )}
          {(isOwn || pinned) && onEdit && (
            <button onClick={onEdit} aria-label={pinned ? t('Anpassen') : t('Bearbeiten')} title={pinned ? t('Anpassen') : t('Bearbeiten')} className="p-2"><Pencil size={17} style={{ color: 'var(--color-text-tertiary)' }} /></button>
          )}
          {isOwn && onDelete && (
            <button onClick={onDelete} aria-label={t('Löschen')} title={t('Löschen')} className="p-2"><Trash2 size={17} style={{ color: 'var(--color-text-tertiary)' }} /></button>
          )}
          {!isOwn && !isOfficial && onReport && (
            <button onClick={onReport} aria-label={t('Melden')} className="p-2"><Flag size={17} style={{ color: 'var(--color-text-tertiary)' }} /></button>
          )}
          {pinned && (
            <button onClick={onUnpin} title={t('Loslösen')} aria-label={t('Angepinnt, antippen zum Loslösen')} className="flex items-center gap-1.5 px-3 rounded-full" style={{ height: 34, fontSize: 12.5, fontWeight: 700, border: '1px solid var(--color-accent)', backgroundColor: 'var(--color-accent-light)', color: 'var(--color-accent-dark)', whiteSpace: 'nowrap' }}>
              <Pin size={13} /> {t('Angepinnt')}
            </button>
          )}
          {!isOwn && !pinned && onAdopt && (
            <button onClick={onAdopt} className="flex items-center gap-1.5 px-3 rounded-full" style={{ height: 34, fontSize: 12.5, fontWeight: 700, backgroundColor: 'var(--color-accent)', color: 'var(--color-on-accent)', whiteSpace: 'nowrap' }}>
              <Copy size={13} /> {t('Übernehmen')}
            </button>
          )}
        </div>
      </div>

      {confessors?.length > 0 && <CreedConfessors people={confessors} />}

      {expanded && (
        <>
        <CreedText creed={creed} lines={lines} confessionCount={confessionCount} onConfess={onConfess} onOpenLine={onOpenLine} />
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
