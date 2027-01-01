import { useEffect, useRef, useState } from 'react'
import { Bookmark, BookmarkCheck, ChevronRight, RefreshCw } from 'lucide-react'
import { useT } from '../../i18n'
import { LIVE_TOPICS } from '../../lib/liveTopics'
import Avatar, { firstName } from '../common/Avatar'

const LEN = 2 * Math.PI * 39

// Sekunden der laufenden Minute (Serverzeit)
function useElapsed(elapsed) {
  const get = useRef(elapsed); get.current = elapsed
  const [sec, setSec] = useState(() => Math.floor(elapsed()))
  useEffect(() => {
    const id = setInterval(() => setSec(Math.floor(get.current())), 250)
    return () => clearInterval(id)
  }, [])
  return sec
}

function Ring({ sec, children }) {
  return (
    <div className="lv-ring">
      <svg viewBox="0 0 84 84" width="100%" height="100%" aria-hidden="true">
        <circle cx="42" cy="42" r="39" fill="none" stroke="rgba(255,255,255,.14)" strokeWidth="4" />
        <circle cx="42" cy="42" r="39" fill="none" stroke="#FFCE73" strokeWidth="4" strokeLinecap="round" strokeDasharray={LEN} strokeDashoffset={LEN * Math.min(1, (sec + 1) / 60)} />
      </svg>
      {children}
    </div>
  )
}

const topicOf = s => LIVE_TOPICS[(s?.topic ?? 0) % LIVE_TOPICS.length]

// Das Anliegen dieser Minute: Ring mit Restzeit, Text, Amen-Knopf, Vorschau auf das nächste
export default function LiveCard({ live, onAmen, onThanks, onAsk, onProfile, saved, onSave }) {
  const { t } = useT()
  const sec = useElapsed(live.elapsed)
  const { cur, next, amens, state } = live

  if (state !== 'on' || !cur) {
    const failed = state === 'offline' || state === 'banned'
    return (
      <div className="lv-cardwrap">
        <div className="lv-card">
          <Ring sec={0}><span>{failed ? '🌙' : '🙏'}</span></Ring>
          <h1 className="lv-title">{state === 'banned' ? t('Du kannst gerade nicht mitbeten') : failed ? t('Keine Verbindung') : t('Gleich geht es los')}</h1>
          <p className="lv-desc">{state === 'banned' ? t('Dein Konto ist eingeschränkt. Schreib uns über Kontakt & Hilfe, wenn das ein Irrtum ist.') : failed ? t('Prüfe dein Internet und versuche es noch einmal.') : t('Du wirst mit den anderen verbunden.')}</p>
          {state === 'offline' && <button className="lv-amen" onClick={live.retry}><RefreshCw size={18} />{t('Erneut versuchen')}</button>}
        </div>
      </div>
    )
  }

  const r = cur.request
  const [emoji, title, text] = topicOf(cur)
  const left = 60 - Math.min(59, Math.max(0, sec))
  const hint = sec < 12 ? t('Lies in Ruhe mit') : left > 10 ? t('Bete jetzt mit') : t('Gleich kommt das nächste Anliegen')
  return (
    <div className="lv-cardwrap">
      <div className="lv-card">
        <Ring sec={sec}>{r ? <Avatar person={r.owner} size={68} style={{ maxWidth: '81%', maxHeight: '81%' }} /> : <span aria-hidden="true">{emoji}</span>}</Ring>
        {r && !r.mine && (
          <button type="button" className={`lv-save${saved?.has(r.id) ? ' on' : ''}`} disabled={saved?.has(r.id)} onClick={() => onSave(r.id)} aria-label={saved?.has(r.id) ? t('Gemerkt') : t('Anliegen merken')}>
            {saved?.has(r.id) ? <BookmarkCheck size={21} /> : <Bookmark size={21} />}
          </button>
        )}
        <div key={cur.slot} className="lv-swap" aria-live="polite">
          {r && !r.mine
            ? <button type="button" className="lv-kicker link" onClick={() => onProfile(r.owner.id)}>{t('{name} bittet um Gebet', { name: firstName(r.owner) })}<ChevronRight size={14} /></button>
            : <p className="lv-kicker">{r ? t('Dein Anliegen: Gerade beten alle für dich') : t('Wir beten gemeinsam')}</p>}
          <h1 className="lv-title">{r ? r.title : t(title)}</h1>
          {(r ? r.description : text) && <p className="lv-desc hide-scrollbar">{r ? r.description : t(text)}</p>}
        </div>
        <p className="lv-hint"><span>{hint}</span><b>{left} s</b></p>
        {r?.mine ? (
          <button className="lv-amen" onClick={onThanks}>{t('Danke euch')} ❤️ {amens.n > 0 && <em><span key={amens.n} className="lv-pop">{amens.n}</span> 🙏</em>}</button>
        ) : (
          <button className={`lv-amen${amens.mine ? ' done' : ''}`} onClick={onAmen} aria-pressed={amens.mine}>
            🙏 {amens.mine ? t('Amen gesagt') : t('Amen')}
            {amens.n > 0 && <em aria-label={t('{n} haben Amen gesagt', { n: amens.n })}><span key={amens.n} className="lv-pop">{amens.n}</span></em>}
          </button>
        )}
        {next && (r || next.request
          ? <p className="lv-next">{t('Als Nächstes')}: <b>{next.request ? next.request.title : t(topicOf(next)[1])}</b></p>
          : <button className="lv-next" onClick={onAsk}>{t('Dein Anliegen hier zeigen')}</button>)}
      </div>
    </div>
  )
}
