import { useEffect, useRef, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { getCallRoom, joinCall, leaveCall, toggleMic, useCallSession } from '../../lib/callSession'

const avatarOf = meta => { try { return JSON.parse(meta || '{}').avatar || null } catch { return null } }

// Sprachraum des Live-Gebets (LiveKit): Man kommt stumm dazu und schaltet das Mikrofon
// selbst ein. Beim Verlassen der Seite ist man auch aus dem Sprachraum raus.
export function useLiveVoice(room) {
  const s = useCallSession()
  const mine = !!room && s.roomId === room && s.status !== 'idle'
  const [count, setCount] = useState(0)

  // Vor dem Beitritt: Wie viele sprechen gerade?
  useEffect(() => {
    if (!room || mine) return undefined
    let stop = false
    const ask = async () => {
      if (document.hidden) return
      const { data } = await supabase.functions.invoke('livekit-token', { body: { rooms: [room] } })
      if (!stop && data?.presence) setCount((data.presence[room] || []).length)
    }
    ask()
    const id = setInterval(ask, 30000)
    return () => { stop = true; clearInterval(id) }
  }, [room, mine])

  const inside = useRef(false); inside.current = mine
  useEffect(() => () => { if (inside.current) leaveCall() }, [])

  const r = mine ? getCallRoom() : null
  const people = r ? [r.localParticipant, ...r.remoteParticipants.values()].filter(p => p.identity).map(p => ({
    id: p.identity, name: p.name || '', avatar_url: avatarOf(p.metadata), speaking: p.isSpeaking, mic: p.isMicrophoneEnabled, me: p === r.localParticipant,
  })) : []
  return {
    joined: mine, connecting: mine && s.status === 'connecting', error: s.error, count, people,
    mic: !!r?.localParticipant?.isMicrophoneEnabled,
    other: !mine && s.status !== 'idle' ? s.meta?.name || '' : null, // läuft noch ein anderer Anruf?
    join: () => joinCall(room, { mic: false }), leave: leaveCall, toggleMic,
  }
}
