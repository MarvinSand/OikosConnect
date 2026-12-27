import { Mic, MicOff, PhoneOff } from 'lucide-react'
import { useT } from '../../i18n'
import { haptic } from '../../lib/haptics'
import Avatar, { firstName } from '../common/Avatar'

// Leiste des Sprachraums: wer dabei ist, wer spricht, eigenes Mikrofon
export default function LiveVoice({ voice }) {
  const { t } = useT()
  if (!voice.joined) return null
  // Wer spricht, steht vorn
  const people = [...voice.people].sort((a, b) => (b.speaking - a.speaking) || (b.mic - a.mic))
  return (
    <div className="lv-voice" role="group" aria-label={t('Sprachraum')}>
      <div className="lv-talkers hide-scrollbar" data-no-pager-swipe>
        {voice.connecting ? <span style={{ fontSize: 13.5 }}>{t('Verbinde …')}</span> : people.map(p => (
          <span key={p.id} className={`lv-talker${p.speaking ? ' speaks' : ''}`} title={firstName(p)} role="img" aria-label={p.speaking ? t('{name} spricht', { name: firstName(p) }) : firstName(p)}>
            <Avatar person={p} size={36} />
            {!p.mic && <i><MicOff size={10} strokeWidth={2.6} /></i>}
          </span>
        ))}
      </div>
      <button type="button" className={`lv-mic${voice.mic ? ' on' : ''}`} disabled={voice.connecting} aria-pressed={voice.mic} aria-label={voice.mic ? t('Mikrofon ausschalten') : t('Mikrofon einschalten')}
        onClick={() => { if (!voice.mic) haptic('medium'); voice.toggleMic() }}>
        {voice.mic ? <Mic size={17} /> : <MicOff size={17} />}<span>{voice.mic ? t('Du sprichst') : t('Sprechen')}</span>
      </button>
      <button type="button" className="lv-hang" onClick={voice.leave} aria-label={t('Sprachraum verlassen')}><PhoneOff size={17} /></button>
    </div>
  )
}
