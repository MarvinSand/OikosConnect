import { useRef, useState } from 'react'
import { Copy, Share2, Flag, Lock, Globe, ChevronDown, Pencil, Check, MessageCircle, Trash2, Volume2, Pin } from 'lucide-react'
import CreedComments from './CreedComments'
import VoicePlayer from '../common/VoicePlayer'
import CreedAudioPlayer from './CreedAudioPlayer'
import CreedConfessors from './CreedConfessors'
import { creedCues, lineKey } from '../../lib/creedCues'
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
  pinned, onUnpin, confessors, shown, onToggleShown,
  onToggleExpand, onEdit, onShare, onAdopt, onReport, onConfess, onDeleteConfession, onToggleHistory, onOpenLine,
}) {
  const { t } = useT()
  const [commentsOpen, setCommentsOpen] = useState(false)
  // Mitlesen: nur für Audios mit gemessenen Zeitstempeln (lib/creedCues.js).
  const cues = creed.audio_path ? creedCues(creed.audio_path, creed.audio_duration) : null
  const [cue, setCue] = useState(-1)
  const playerRef = useRef(null)
  const reading = expanded && cue >= 0
  const cueOfLine = line => cues?.items.find(it => it.key === lineKey(line.body))?.i ?? -1
  // Der Schalter lohnt sich nur, wo andere das Bekenntnis überhaupt sehen und ich es bekannt habe.
  const canShow = onToggleShown && confessionCount > 0 && !(isOwn && creed.visibility === 'private')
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
          <button onClick={onToggleHistory} title={t('Verlauf anzeigen')} aria-label={t('Verlauf anzeigen')} className="pl-1 pr-2.5 flex items-center" style={{ height: 34 }}>
            <ChevronDown size={14} style={{ color: 'var(--color-text-tertiary)', transform: historyOpen ? 'rotate(180deg)' : 'none' }} />
          </button>

          {historyOpen && (
            <div
              style={{
                position: 'absolute', top: '120%', left: 0, zIndex: 30, width: 220,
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

        <div className="flex items-center gap-1 ml-auto">
          {onShare && (
            <button onClick={onShare} aria-label={t('Teilen')} className="p-2"><Share2 size={17} style={{ color: 'var(--color-text-tertiary)' }} /></button>
          )}
          {(isOwn || pinned) && onEdit && (
            <button onClick={onEdit} aria-label={pinned ? t('Anpassen') : t('Bearbeiten')} title={pinned ? t('Anpassen') : t('Bearbeiten')} className="p-2"><Pencil size={17} style={{ color: 'var(--color-text-tertiary)' }} /></button>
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

      {(confessors?.length > 0 || canShow) && (
        <CreedConfessors people={confessors} shown={shown} onToggle={canShow ? onToggleShown : null} />
      )}

      {expanded && (
        <>
        <div className="px-4 pb-4">
          {creed.audio_path && cues && (
            <CreedAudioPlayer ref={playerRef} src={mediaUrl(creed.audio_path)} cues={cues} linesReady={!!lines} onCue={setCue} />
          )}
          {creed.audio_path && !cues && (
            <div className="mb-3 rounded-xl px-3 py-2" style={{ backgroundColor: 'var(--color-bg)', color: 'var(--color-text)' }}>
              <p style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--color-text-tertiary)' }}>{t('Vorlesen lassen')}</p>
              <VoicePlayer src={mediaUrl(creed.audio_path)} duration={creed.audio_duration} maxWidth="100%" />
            </div>
          )}
          {!lines && <p style={{ fontSize: 13, color: 'var(--color-text-tertiary)' }}>{t('Lädt…')}</p>}
          {lines?.map(line => {
            const ci = cues ? cueOfLine(line) : -1
            const active = reading && ci === cue
            const isTitle = line.bible_reference === null && line.body.startsWith('§ ')
            // Während des Vorlesens springt ein Tipp auf die Zeile dorthin, die Stelle öffnet weiter die Bibel.
            const jump = reading && ci >= 0
            const onTap = jump ? () => playerRef.current?.seekLine(ci) : line.bible_reference ? () => onOpenLine(line) : null
            return (
              <div
                key={line.id} data-cue={ci >= 0 ? ci : undefined} aria-current={active || undefined}
                onClick={onTap || undefined}
                onKeyDown={onTap ? e => { if (e.key === 'Enter' && e.target === e.currentTarget) onTap() } : undefined}
                role={onTap ? 'button' : undefined} tabIndex={onTap ? 0 : undefined}
                className={isTitle ? 'mt-3 mb-1 first:mt-0' : 'py-1'}
                style={{ position: 'relative', margin: cues ? '0 -8px' : undefined, padding: cues ? '4px 14px 4px 8px' : undefined, marginTop: isTitle && cues ? 12 : undefined, borderRadius: 8, cursor: onTap ? 'pointer' : 'default', backgroundColor: active ? 'var(--color-accent-light)' : 'transparent', transition: 'background-color .25s' }}
              >
                {isTitle ? (
                  <p style={{ fontSize: 12, fontWeight: 700, letterSpacing: '0.02em', textTransform: 'uppercase', color: 'var(--color-accent-dark)' }}>
                    {line.body.replace(/^§\s*/, '')}
                  </p>
                ) : (
                  <p style={{ fontSize: 14, color: 'var(--color-text)', lineHeight: 1.6 }}>
                    {line.body}
                    {line.bible_reference && (
                      <>{' '}<span
                        onClick={e => { e.stopPropagation(); onOpenLine(line) }}
                        style={{ fontSize: 11.5, color: 'var(--color-accent-dark)', fontWeight: 600, cursor: 'pointer' }}
                      >{line.bible_reference}</span></>
                    )}
                  </p>
                )}
                {active && <span aria-hidden style={{ position: 'absolute', top: 4, bottom: 4, right: 3, width: 4, borderRadius: 2, backgroundColor: 'var(--color-accent)' }} />}
              </div>
            )
          })}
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
