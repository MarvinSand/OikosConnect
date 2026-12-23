// Erzeugt ein kurzlebiges LiveKit-Zugangstoken (JWT, HS256) für einen Raum.
// API-Key/Secret liegen nur hier (Edge-Function-Secrets), nie in der App.
// Secrets: LIVEKIT_URL (wss://…livekit.cloud), LIVEKIT_API_KEY, LIVEKIT_API_SECRET
import { json, corsHeaders } from '../_shared/cors.ts'
import { getUserId, serviceClient } from '../_shared/authUser.ts'

const TTL_SECONDS = 2 * 60 * 60

function b64url(input: ArrayBuffer | string) {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : new Uint8Array(input)
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

async function signJwt(payload: Record<string, unknown>, secret: string) {
  const data = `${b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))}.${b64url(JSON.stringify(payload))}`
  const key = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'],
  )
  return `${data}.${b64url(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(data)))}`
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)

  const apiKey = Deno.env.get('LIVEKIT_API_KEY')
  const apiSecret = Deno.env.get('LIVEKIT_API_SECRET')
  const url = Deno.env.get('LIVEKIT_URL')
  if (!apiKey || !apiSecret || !url) return json({ error: 'not_configured' }, 500)

  const userId = await getUserId(req)
  if (!userId) return json({ error: 'unauthorized' }, 401)

  const { roomId, breakout, rooms, mute, kick } = await req.json().catch(() => ({}))

  // Anwesenheit: wer ist gerade in den Räumen (Vorschau vor dem Beitritt)
  if (Array.isArray(rooms)) {
    const ids = rooms.filter((r) => typeof r === 'string' && /^[0-9a-f-]{36}$/i.test(r)).slice(0, 20)
    const db0 = serviceClient()
    const { data: rs } = await db0.from('call_rooms').select('id, community_id, visibility, member_ids').in('id', ids)
    const { data: ms } = await db0.from('community_members').select('community_id').eq('user_id', userId)
    const mine = new Set((ms || []).map((m: { community_id: string }) => m.community_id))
    const allowed = (rs || []).filter((r: { visibility: string; community_id: string | null; member_ids: string[] | null }) =>
      r.visibility === 'public'
      || (r.visibility === 'private' && (r.member_ids || []).includes(userId))
      || (r.community_id && mine.has(r.community_id)))
    const host = url.replace(/^wss?:/, 'https:').replace(/\/$/, '')
    const out: Record<string, { identity: string; name: string; avatar: string | null }[]> = {}
    const nowS = Math.floor(Date.now() / 1000)
    await Promise.all(allowed.map(async (r: { id: string }) => {
      out[r.id] = []
      try {
        const adm = await signJwt({ iss: apiKey, sub: 'oikos-presence', nbf: nowS - 10, exp: nowS + 60,
          video: { roomAdmin: true, roomList: true, room: r.id } }, apiSecret)
        const res = await fetch(`${host}/twirp/livekit.RoomService/ListParticipants`, {
          method: 'POST', headers: { Authorization: `Bearer ${adm}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ room: r.id }),
        })
        if (!res.ok) return
        const j = await res.json()
        out[r.id] = (j.participants || []).map((p: { identity: string; name?: string; metadata?: string }) => {
          let avatar: string | null = null
          try { avatar = JSON.parse(p.metadata || '{}').avatar || null } catch { /* ignore */ }
          return { identity: p.identity, name: p.name || '', avatar }
        })
      } catch { /* leer lassen */ }
    }))
    return json({ presence: out })
  }
  if (typeof roomId !== 'string' || !/^[0-9a-f-]{36}$/i.test(roomId)) return json({ error: 'bad_room' }, 400)

  if (breakout != null && !/^b[1-9]$/.test(String(breakout))) return json({ error: 'bad_breakout' }, 400)

  const db = serviceClient()
  const { data: room } = await db.from('call_rooms')
    .select('id, community_id, name, kind, visibility, member_ids, is_study, leader_id, leader_ids, created_by').eq('id', roomId).maybeSingle()
  if (!room) return json({ error: 'room_not_found' }, 404)

  // Private Räume (Mentoring, Mentor-Kennenlernen): nur eingetragene Personen
  if (room.visibility === 'private') {
    if (!(room.member_ids || []).includes(userId)) return json({ error: 'not_member' }, 403)
  } else if (room.visibility !== 'public') {
    if (!room.community_id) return json({ error: 'not_member' }, 403)
    const { data: member } = await db.from('community_members').select('user_id')
      .eq('community_id', room.community_id).eq('user_id', userId).maybeSingle()
    if (!member) return json({ error: 'not_member' }, 403)
  }

  // Leitung/Host schaltet andere serverseitig stumm (Mikrofon-Track wird bei LiveKit gemutet).
  if ((mute && typeof mute === 'object') || (kick && typeof kick === 'object')) {
    const isHost = room.created_by === userId || room.leader_id === userId
      || (room.is_study && Array.isArray(room.leader_ids) && room.leader_ids.includes(userId))
    if (!isHost) return json({ error: 'forbidden' }, 403)
    const lkRoom = breakout ? `${room.id}~${breakout}` : room.id
    const host = url.replace(/^wss?:/, 'https:').replace(/\/$/, '')
    const nowS = Math.floor(Date.now() / 1000)
    const adm = await signJwt({ iss: apiKey, sub: 'oikos-mute', nbf: nowS - 10, exp: nowS + 60,
      video: { roomAdmin: true, room: lkRoom } }, apiSecret)
    const call = (m: string, body: unknown) => fetch(`${host}/twirp/livekit.RoomService/${m}`, {
      method: 'POST', headers: { Authorization: `Bearer ${adm}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    if (kick) {
      // Rauswerfen: nicht sich selbst und nicht den Haupt-Leiter/Ersteller
      const k = typeof kick.identity === 'string' ? kick.identity : ''
      if (!k || k === userId || k === room.leader_id || k === room.created_by) return json({ error: 'bad_target' }, 400)
      const rr = await call('RemoveParticipant', { room: lkRoom, identity: k })
      return rr.ok ? json({ ok: true }) : json({ error: 'livekit_failed' }, 502)
    }
    const target = typeof mute.identity === 'string' ? mute.identity : null
    if (!target && mute.all !== true) return json({ error: 'bad_target' }, 400)
    const lr = await call('ListParticipants', { room: lkRoom })
    if (!lr.ok) return json({ error: 'livekit_failed' }, 502)
    const parts = ((await lr.json()).participants || []) as { identity: string; tracks?: { sid: string; source?: string | number; muted?: boolean }[] }[]
    let muted = 0
    for (const p of parts) {
      if (p.identity === userId || (!mute.all && p.identity !== target)) continue
      for (const t of p.tracks || []) {
        if ((t.source === 'MICROPHONE' || t.source === 2) && !t.muted) {
          const r = await call('MutePublishedTrack', { room: lkRoom, identity: p.identity, track_sid: t.sid, muted: true })
          if (r.ok) muted++
        }
      }
    }
    return json({ ok: true, muted })
  }

  const { data: profile } = await db.from('profiles').select('full_name, username, avatar_url').eq('id', userId).maybeSingle()
  const name = profile?.full_name || profile?.username || 'Oikos'

  const now = Math.floor(Date.now() / 1000)
  const token = await signJwt({
    iss: apiKey, sub: userId, name, nbf: now - 10, exp: now + TTL_SECONDS,
    metadata: JSON.stringify({ avatar: profile?.avatar_url || null }),
    video: { room: breakout ? `${room.id}~${breakout}` : room.id, roomJoin: true, canPublish: true, canSubscribe: true, canPublishData: true },
  }, apiSecret)

  return json({ token, url, roomName: room.name, kind: room.kind })
})
