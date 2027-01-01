import { useEffect, useRef, useState } from 'react'
import { Bookmark, BookmarkCheck, ChevronLeft, ChevronRight, Lock, MapPin, MessageCircle, Mic, NotebookPen, Pause, Play, Plus, X } from 'lucide-react'
import { useT } from '../../../i18n'
import { useToast } from '../../../context/ToastContext'
import { haptic } from '../../../lib/haptics'
import { burst } from '../../../lib/burst'
import { worshipAvailable } from '../../../lib/worship'
import { versesFromRow } from '../../../lib/bibleLink'
import { KIND_OIKOS, KIND_PERSONAL } from '../../../lib/prayerModel'
import Avatar from '../../common/Avatar'
import WorshipButton from '../../common/WorshipButton'
import VerseInlineText from '../../bible/VerseInlineText'
import AddToListSheet from '../AddToListSheet'
import NoteSheet from './NoteSheet'
import { CommentSheet, RequestSheet, VoicePrayerSheet } from './ModeSheets'
import { clock, whoOf } from './modeOptions'

const LEN = 2 * Math.PI * 59

function Progress({ total, index, prayed, part }) {
  if (total > 30) return <div className="pm-segs" aria-hidden="true"><i><b style={{ width: `${((index + part) / total) * 100}%` }} /></i></div>
  return (
    <div className="pm-segs" aria-hidden="true">
      {Array.from({ length: total }, (_, i) => (
        <i key={i} className={prayed.has(i) ? 'done' : i < index ? 'seen' : i === index ? 'cur' : ''}>{i === index && !prayed.has(i) && <b style={{ width: `${part * 100}%` }} />}</i>
      ))}
    </div>
  )
}

// Das Beten selbst. sheetOpen (Ref) sagt GuidedPrayerMode, ob gerade ein Fenster offen ist.
// onGo(Pfad) verlässt den Gebetsmodus, der Rest lässt sich danach weiterbeten.
export default function ModeSession({ session, prayerOf, extras, userId, sheetOpen, onGo, onClose }) {
  const { t } = useT()
  const { showToast } = useToast()
  const [sheet, setSheet] = useState(null) // note | comment | voice | request | list
  const [snack, setSnack] = useState(null) // { text, action?, onAction? }
  const [dir, setDir] = useState('')
  const stage = useRef(null); const amenRef = useRef(null)
  const pausedBefore = useRef(false)
  const snackId = useRef(null)
  const { card, cardIndex, cards, prayed, timerDuration, timeLeft, expired, elapsed, paused } = session
  sheetOpen.current = !!sheet

  const r = card.request
  const kind = card.type === 'topic' ? null : card.type === 'oikos' ? KIND_OIKOS : KIND_PERSONAL
  const id = r?.id
  const mine = r?.owner_id === userId
  const who = whoOf(card, userId, prayerOf(card))
  // Wer das Anliegen gepostet hat (bei der Oikos Map ist der Name im Ring die Person, für die gebetet wird)
  const poster = who.poster
  // Eigene Oikos Map: Aufnahmen bleiben privat bei der Person
  const ownPerson = kind === KIND_OIKOS && mine ? r.person_id : null
  const savedIn = (kind && extras.saved[id]) || []
  const note = kind ? extras.notes[id] : null
  const prayer = { kind, id, title: r?.title }

  useEffect(() => { stage.current?.scrollTo(0, 0); setSnack(null) }, [cardIndex])
  useEffect(() => () => clearTimeout(snackId.current), [])

  function say(s) { clearTimeout(snackId.current); setSnack(s); snackId.current = setTimeout(() => setSnack(null), 4500) }
  // Lautes Beten zählt als Gebetszeit, alles andere hält die Zeit an
  function open(name) { haptic('light'); pausedBefore.current = paused; if (name !== 'voice') session.setPaused(true); setSnack(null); setSheet(name) }
  function close() { session.setPaused(pausedBefore.current); setSheet(null) }

  async function save() {
    if (savedIn.length) { open('list'); return }
    haptic('success')
    try {
      await extras.remember(kind, id)
      say({ text: t('In „Später beten“ gespeichert'), action: t('Andere Liste'), onAction: () => open('list') })
    } catch { showToast(t('Speichern fehlgeschlagen'), 'error') }
  }
  function amen() { haptic('success'); burst(amenRef.current, 'prayer'); setDir(''); session.amen() }
  function next() { haptic('light'); setDir(''); session.next() }
  function back() { haptic('light'); setDir(' back'); session.back() }

  // Tastatur am Computer
  const keys = useRef(null); keys.current = e => {
    if (sheet || e.defaultPrevented || e.target.closest?.('input, textarea')) return
    if (e.key === 'ArrowRight') next()
    else if (e.key === 'ArrowLeft' && cardIndex > 0) back()
    else if (e.key === 'Escape') onClose()
  }
  useEffect(() => { const f = e => keys.current(e); document.addEventListener('keydown', f); return () => document.removeEventListener('keydown', f) }, [])

  // Wischen: nach links weiter, nach rechts zurück. „Amen“ sagt nur der Knopf.
  const touch = useRef(null)
  const onTouchStart = e => { touch.current = e.touches.length === 1 ? [e.touches[0].clientX, e.touches[0].clientY] : null }
  const onTouchEnd = e => {
    if (!touch.current) return
    const dx = e.changedTouches[0].clientX - touch.current[0]; const dy = e.changedTouches[0].clientY - touch.current[1]
    touch.current = null
    if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.6) return
    if (dx < 0) next(); else if (cardIndex > 0) back()
  }

  const face = window.innerHeight <= 700 ? 72 : 98
  const part = timerDuration ? 1 - timeLeft / timerDuration : 0
  const verses = kind === KIND_PERSONAL ? versesFromRow(r) : []

  return (
    <>
      <Progress total={cards.length} index={cardIndex} prayed={prayed} part={part} />
      <header className="pm-top">
        <button type="button" className="pm-round" onClick={onClose} aria-label={t('Gebetszeit beenden')}><X size={21} /></button>
        <div className="pm-count">{cards.length > 1 ? t('{n} von {total}', { n: cardIndex + 1, total: cards.length }) : t('Gebetszeit')}<small>{clock(elapsed)}</small></div>
        {worshipAvailable ? <WorshipButton className="pm-round" /> : <span style={{ width: 44 }} />}
      </header>

      <div className="pm-stage hide-scrollbar" ref={stage} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
        <div key={cardIndex} className={`pm-card${dir}`} aria-live="polite">
          <button type="button" className="pm-ring" disabled={!timerDuration} onClick={() => { haptic('light'); session.setPaused(!paused) }} aria-label={paused ? t('Weiterbeten') : t('Zeit anhalten')}>
            <svg className="pm-arc" viewBox="0 0 124 124" aria-hidden="true">
              <circle cx="62" cy="62" r="59" fill="none" stroke="rgba(255,255,255,.12)" strokeWidth="4" />
              <circle cx="62" cy="62" r="59" fill="none" stroke="#FFCE73" strokeWidth="4" strokeLinecap="round" strokeDasharray={LEN} strokeDashoffset={LEN * (timerDuration ? part : 1)} />
            </svg>
            {who.person ? <Avatar person={who.person} size={face} /> : <span className="pm-emoji" aria-hidden="true">{who.emoji}</span>}
            {paused && !sheet && <span className="pm-pause"><Play size={34} fill="currentColor" /></span>}
          </button>
          {timerDuration > 0 && <p className="pm-time">{expired ? t('Bete ruhig weiter, so lange du möchtest') : paused && !sheet ? <><Pause size={13} style={{ verticalAlign: '-2px' }} /> {t('Angehalten')}</> : clock(timeLeft)}</p>}
          {who.to
            ? <button type="button" className="pm-kicker link" onClick={() => { haptic('light'); onGo(who.to) }} aria-label={who.map ? t('{who}, in der Oikos Map öffnen', { who: who.kicker }) : t('{who}, Profil ansehen', { who: who.kicker })}>{who.map && <MapPin size={15} />}<span>{who.kicker}</span><ChevronRight size={15} /></button>
            : <p className="pm-kicker">{who.kicker}</p>}
          {who.sub && <p className="pm-by">{who.sub}</p>}
          <h1 className="pm-title">{r?.title || t('Anliegen')}</h1>
          {r?.description && <p className="pm-desc"><VerseInlineText text={r.description} attachments={verses} layer={200} /></p>}
          {note && <button type="button" className="pm-note" onClick={() => open('note')} aria-label={t('Deine Notiz')}><Lock size={13} /><span>{note.text}</span></button>}
        </div>
      </div>

      {kind && (
        <>
          <div className="pm-snack-at">{snack && <div className="pm-snack" role="status"><span>{snack.text}</span>{snack.action && <button type="button" onClick={snack.onAction}>{snack.action}</button>}</div>}</div>
          {(!mine || ownPerson) && <button type="button" className="pm-speak" onClick={() => open('voice')}><Mic size={21} />{t('Gebet einsprechen')}</button>}
          <div className="pm-tools">
            <button type="button" className={`pm-tool${savedIn.length ? ' on' : ''}`} onClick={save}><i>{savedIn.length ? <BookmarkCheck size={21} /> : <Bookmark size={21} />}</i><span>{savedIn.length ? t('Gemerkt') : t('Merken')}</span></button>
            <button type="button" className={`pm-tool${note ? ' on' : ''}`} onClick={() => open('note')}><i><NotebookPen size={21} /></i><span>{t('Notiz')}</span></button>
            <button type="button" className="pm-tool" onClick={() => open('comment')}><i><MessageCircle size={21} /></i><span>{t('Kommentar')}</span></button>
            {ownPerson && <button type="button" className="pm-tool" onClick={() => open('request')}><i><Plus size={22} /></i><span>{t('Anliegen')}</span></button>}
          </div>
        </>
      )}
      <div className="pm-bar">
        <button type="button" className="pm-round" disabled={cardIndex === 0} onClick={back} aria-label={t('Zurück')}><ChevronLeft size={25} /></button>
        <button type="button" className="pm-gold" ref={amenRef} onClick={amen}><span aria-hidden="true">🙏</span>{t('Amen')}</button>
        <button type="button" className="pm-round" onClick={next} aria-label={t('Weiter')}><ChevronRight size={25} /></button>
      </div>

      {sheet === 'note' && <NoteSheet title={r.title} initial={note?.text} onSave={text => extras.writeNote(kind, id, text)} onClose={close} />}
      {sheet === 'comment' && <CommentSheet prayer={prayer} mine={mine} name={poster} userId={userId} onClose={close} onSent={() => { close(); say({ text: t('Kommentar gesendet') }) }} />}
      {sheet === 'voice' && <VoicePrayerSheet prayer={prayer} personId={ownPerson} title={r.title} name={ownPerson ? who.name : poster} userId={userId} onClose={close} onSent={open => { close(); say(ownPerson ? { text: t('Bei {name} gespeichert', { name: who.name }), action: who.to && t('Ansehen'), onAction: () => onGo(who.to) } : { text: open ? t('Dein Gebet steht jetzt in den Kommentaren') : poster ? t('Dein Gebet ist bei {name}', { name: poster }) : t('Dein Gebet ist angekommen') }) }} />}
      {sheet === 'request' && <RequestSheet personId={r.person_id} name={who.name} userId={userId} onClose={close} onSent={() => { close(); say({ text: t('Neues Anliegen gespeichert') }) }} />}
      {sheet === 'list' && <AddToListSheet prayer={prayer} savedIn={savedIn} onSaved={listId => extras.markSaved(id, listId)} night layer={200} onClose={close} />}
    </>
  )
}
