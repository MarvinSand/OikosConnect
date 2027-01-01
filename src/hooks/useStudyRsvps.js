import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from './useAuth'
import { nextStudyDate } from '../lib/studySchedule'
import { useRefresh } from '../lib/pullRefresh'

// Zusagen („Ich bin dabei“) für den nächsten Termin jedes Bibelstudiums.
// rooms: Zeilen aus call_rooms. Liefert counts[roomId], mine(roomId), toggle(room).
export function useStudyRsvps(rooms) {
  const { user } = useAuth()
  const [rows, setRows] = useState([])
  const ids = useMemo(() => (rooms || []).map(r => r.id).filter(Boolean), [rooms])
  const idsKey = ids.join(',')

  const load = useCallback(async () => {
    if (!idsKey) { setRows([]); return }
    const since = new Date(Date.now() - 3 * 3600 * 1000).toISOString()
    const { data } = await supabase.from('call_room_rsvps')
      .select('room_id, user_id, occurrence_start').in('room_id', idsKey.split(',')).gte('occurrence_start', since)
    if (data) setRows(data)
  }, [idsKey])
  useEffect(() => { load() }, [load])
  useRefresh(load)

  const startOf = room => nextStudyDate(room)?.toISOString() || null
  const same = (a, b) => new Date(a).getTime() === new Date(b).getTime()

  const count = room => {
    const s = startOf(room)
    return s ? rows.filter(r => r.room_id === room.id && same(r.occurrence_start, s)).length : 0
  }
  const mine = room => {
    const s = startOf(room)
    return !!s && rows.some(r => r.room_id === room.id && r.user_id === user?.id && same(r.occurrence_start, s))
  }
  async function toggle(room) {
    const s = startOf(room)
    if (!s || !user) return
    if (mine(room)) {
      setRows(p => p.filter(r => !(r.room_id === room.id && r.user_id === user.id && same(r.occurrence_start, s))))
      await supabase.from('call_room_rsvps').delete().eq('room_id', room.id).eq('user_id', user.id).eq('occurrence_start', s)
    } else {
      setRows(p => [...p, { room_id: room.id, user_id: user.id, occurrence_start: s }])
      const { error } = await supabase.from('call_room_rsvps').insert({ room_id: room.id, user_id: user.id, occurrence_start: s })
      if (error) load()
    }
  }
  return { count, mine, toggle }
}
