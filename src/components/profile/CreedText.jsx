import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Check, Mic, Trash2 } from 'lucide-react'
import VoicePlayer from '../common/VoicePlayer'
import CreedAudioPlayer from './CreedAudioPlayer'
import { useAuth } from '../../hooks/useAuth'
import { creedCues, lineKey } from '../../lib/creedCues'
import { useCreedTicks } from '../../lib/creedTicks'
import { loadCreedVoice, saveCreedVoice, deleteCreedVoice } from '../../lib/creedVoice'
import { isTitle, plain } from '../../lib/speech/creedMatch'
import { mediaUrl } from '../../lib/media'
import { haptic } from '../../lib/haptics'
import { useT } from '../../i18n'
import './creedRow.css'

const SpeakMode = lazy(() => import('../creed/SpeakMode'))

// Aufgeklapptes Bekenntnis: vorlesen lassen (mitgelieferte, geteilte oder eigene Stimme),
// laut bekennen und jede Zeile abhaken.
export default function CreedText({ creed, lines, confessionCount, onConfess, onOpenLine }) {
  const { t } = useT()
  const { user } = useAuth()
  const ticks = useCreedTicks(user?.id, creed.id, lines, onConfess)
  const [popped, setPopped] = useState(null)
  const [speak, setSpeak] = useState(false)
  const [voice, setVoice] = useState(undefined) // undefined = lädt noch
  const [mine, setMine] = useState(false)
  const [ask, setAsk] = useState(false)

  useEffect(() => {
    let off = false
    if (user) loadCreedVoice(user.id, creed.id).then(v => { if (!off) { setVoice(v); setMine(!!v) } }).catch(() => {})
    return () => { off = true }
  }, [user?.id, creed.id]) // eslint-disable-line

  // Mitlesen: nur für Aufnahmen mit Startzeiten je Zeile (lib/creedCues.js, eigene Aufnahme).
  const shared = useMemo(() => (creed.audio_path ? creedCues(creed.audio_path, creed.audio_duration) : null), [creed.audio_path, creed.audio_duration])
  const own = mine && voice
  const src = own ? voice.url : creed.audio_path ? mediaUrl(creed.audio_path) : null
  const cues = own ? voice.cues : shared
  const [cue, setCue] = useState(-1)
  const playerRef = useRef(null)
  const reading = cues && cue >= 0
  const cueOfLine = line => cues?.items.find(it => it.key === lineKey(line.body))?.i ?? -1

  function toggle(line) {
    if (ticks.ticked.has(line.id)) { ticks.untick(line.id); setPopped(null); return }
    haptic(ticks.have + 1 === ticks.need ? 'success' : 'light')
    setPopped(line.id)
    ticks.tick([line.id])
  }
  async function save(rec) {
    const v = await saveCreedVoice(user.id, creed.id, lines, rec, voice)
    setVoice(v); setMine(!!v)
  }
  async function removeVoice() {
    setAsk(false)
    const old = voice
    setVoice(null); setMine(false)
    try { await deleteCreedVoice(old) } catch { setVoice(old); setMine(true) }
  }
  const sectionDone = i => { let b = i + 1; while (b < lines.length && !isTitle(lines[b])) { if (!ticks.ticked.has(lines[b].id)) return false; b++ } return b > i + 1 }

  return (
    <div className="px-4 pb-4">
      {lines?.length > 0 && (
        <button type="button" className="cr-speak" onClick={() => setSpeak(true)}>
          <i aria-hidden="true"><Mic size={20} /></i>
          <span><b>{t('Laut bekennen')}</b><small>{t('Sprich es aus, deine Stimme hakt die Zeilen ab')}</small></span>
        </button>
      )}
      {voice && !ask && (
        <div className="cr-voices">
          {creed.audio_path
            ? <div role="group" aria-label={t('Stimme')}>
                <button type="button" aria-pressed={!mine} className={mine ? '' : 'on'} onClick={() => setMine(false)}>{creed.audio_path.startsWith('/') ? t('Sprecher') : t('Aufnahme')}</button>
                <button type="button" aria-pressed={mine} className={mine ? 'on' : ''} onClick={() => setMine(true)}>{t('Meine Stimme')}</button>
              </div>
            : <p>{t('Meine Stimme')}</p>}
          {mine && <button type="button" aria-label={t('Eigene Aufnahme löschen')} title={t('Eigene Aufnahme löschen')} onClick={() => setAsk(true)}><Trash2 size={17} /></button>}
        </div>
      )}
      {ask && (
        <div className="cr-ask" role="alertdialog" aria-label={t('Eigene Aufnahme löschen')}>
          <span>{t('Deine Aufnahme löschen?')}</span>
          <button type="button" onClick={() => setAsk(false)}>{t('Abbrechen')}</button>
          <button type="button" className="red" onClick={removeVoice}>{t('Löschen')}</button>
        </div>
      )}
      {src && cues && <CreedAudioPlayer key={src} ref={playerRef} src={src} cues={cues} linesReady={!!lines} onCue={setCue} />}
      {src && !cues && (
        <div className="mb-3 rounded-xl px-3 py-2" style={{ backgroundColor: 'var(--color-bg)', color: 'var(--color-text)' }}>
          <p style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--color-text-tertiary)' }}>{t('Vorlesen lassen')}</p>
          <VoicePlayer key={src} src={src} duration={own ? voice.duration : creed.audio_duration} maxWidth="100%" />
        </div>
      )}
      {!lines && <p style={{ fontSize: 13, color: 'var(--color-text-tertiary)' }}>{t('Lädt…')}</p>}
      {lines?.map((line, i) => {
        const ci = cues ? cueOfLine(line) : -1
        const active = reading && ci === cue
        const title = isTitle(line)
        // Während des Vorlesens springt ein Tipp auf die Zeile dorthin, die Stelle öffnet weiter die Bibel.
        const jump = reading && ci >= 0
        const onTap = jump ? () => playerRef.current?.seekLine(ci) : line.bible_reference ? () => onOpenLine(line) : null
        const on = ticks.ticked.has(line.id), pop = on && popped === line.id
        return (
          <div
            key={line.id} data-cue={ci >= 0 ? ci : undefined} aria-current={active || undefined}
            onClick={onTap || undefined}
            onKeyDown={onTap ? e => { if (e.key === 'Enter' && e.target === e.currentTarget) onTap() } : undefined}
            role={onTap ? 'button' : undefined} tabIndex={onTap ? 0 : undefined}
            className={`cr-line${title ? ' title' : ''}${i === 0 ? ' first' : ''}${active ? ' active' : ''}${onTap ? ' tap' : ''}${pop ? ' pop' : ''}`}
          >
            {title ? (
              <p className="cr-head">{plain(line.body)}{sectionDone(i) && <Check size={14} strokeWidth={3} aria-label={t('Ganz bekannt')} />}</p>
            ) : (
              <>
                <p className="cr-text">
                  {line.body}
                  {line.bible_reference && (
                    <>{' '}<span
                      onClick={e => { e.stopPropagation(); onOpenLine(line) }}
                      style={{ fontSize: 11.5, color: 'var(--color-accent-dark)', fontWeight: 600, cursor: 'pointer' }}
                    >{line.bible_reference}</span></>
                  )}
                </p>
                <button type="button" className={`cr-tick${on ? ' on' : ''}${pop ? ' pop' : ''}`} role="checkbox" aria-checked={on} aria-label={t('Zeile abhaken')}
                  onClick={e => { e.stopPropagation(); toggle(line) }}><i aria-hidden="true"><Check size={14} strokeWidth={3.2} /></i></button>
              </>
            )}
          </div>
        )
      })}
      {ticks.have > 0 && (
        <div className="cr-sum" role="status">
          <span className={ticks.have === ticks.need ? 'all' : ''}>{ticks.have === ticks.need ? t('Heute ganz bekannt') : t('{n} von {m} heute bekannt', { n: ticks.have, m: ticks.need })}</span>
          <button type="button" onClick={() => { ticks.reset(); setPopped(null) }}>{t('Von vorn')}</button>
        </div>
      )}
      {speak && (
        <Suspense fallback={null}>
          <SpeakMode creed={creed} lines={lines} ticks={ticks} count={confessionCount} hasVoice={!!voice} onSave={voice === undefined ? null : save} onClose={() => setSpeak(false)} />
        </Suspense>
      )}
    </div>
  )
}
