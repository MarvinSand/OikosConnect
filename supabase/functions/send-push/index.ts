// Stellt eine Zeile aus `notifications` als native Push-Nachricht an APNs zu.
//
// Aufgerufen wird die Function ausschließlich vom DB-Trigger
// `on_notification_push_dispatch` (siehe phase68_push_dispatch.sql) mit
// { notification_id } im Body und dem gemeinsamen Webhook-Secret im Header –
// dieselbe Mechanik wie bei send-notification-email.
//
// Auth gegenüber Apple läuft über einen APNs Auth Key (.p8, ES256-JWT). Der
// Key gilt teamweit und läuft nicht ab; das daraus erzeugte JWT schon – Apple
// akzeptiert es maximal 1 Stunde, verlangt aber gleichzeitig, dass man nicht
// öfter als ~alle 20 Minuten ein neues erzeugt. Deshalb wird es im
// Modul-Scope für 30 Minuten zwischengespeichert.

const APNS_KEY_ID = Deno.env.get('APNS_KEY_ID') ?? ''
const APNS_TEAM_ID = Deno.env.get('APNS_TEAM_ID') ?? ''
const APNS_PRIVATE_KEY = Deno.env.get('APNS_PRIVATE_KEY') ?? ''
const APNS_BUNDLE_ID = Deno.env.get('APNS_BUNDLE_ID') ?? 'app.oikos.mobile'
// TestFlight- und App-Store-Builds sprechen beide den Produktions-Host an;
// nur ein per Xcode aufs Gerät geladener Debug-Build braucht die Sandbox.
const APNS_HOST = Deno.env.get('APNS_HOST') ?? 'api.push.apple.com'
// .trim(): beim Einfügen ins Dashboard rutscht leicht ein Zeilenumbruch oder
// Leerzeichen mit – der Vergleich würde dann stillschweigend immer scheitern.
const WEBHOOK_SECRET = (Deno.env.get('PUSH_WEBHOOK_SECRET') ?? '').trim()

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? ''
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''

function base64UrlEncode(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
}

// Wandelt den PEM-Inhalt der .p8-Datei in einen signierfähigen CryptoKey.
async function importApnsKey(pem: string): Promise<CryptoKey> {
  const body = pem
    .replace(/-----BEGIN PRIVATE KEY-----/, '')
    .replace(/-----END PRIVATE KEY-----/, '')
    .replace(/\s+/g, '')
  const der = Uint8Array.from(atob(body), c => c.charCodeAt(0))
  return await crypto.subtle.importKey(
    'pkcs8',
    der,
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  )
}

let cachedToken: { jwt: string; createdAt: number } | null = null

async function getApnsJwt(): Promise<string> {
  const now = Math.floor(Date.now() / 1000)
  if (cachedToken && now - cachedToken.createdAt < 30 * 60) return cachedToken.jwt

  const header = base64UrlEncode(
    new TextEncoder().encode(JSON.stringify({ alg: 'ES256', kid: APNS_KEY_ID })),
  )
  const payload = base64UrlEncode(
    new TextEncoder().encode(JSON.stringify({ iss: APNS_TEAM_ID, iat: now })),
  )
  const signingInput = `${header}.${payload}`

  const key = await importApnsKey(APNS_PRIVATE_KEY)
  // WebCrypto liefert ECDSA bereits als rohes r||s – genau das Format, das
  // JWS für ES256 erwartet (kein DER-Unwrapping nötig).
  const signature = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    key,
    new TextEncoder().encode(signingInput),
  )

  const jwt = `${signingInput}.${base64UrlEncode(new Uint8Array(signature))}`
  cachedToken = { jwt, createdAt: now }
  return jwt
}

// ── Android (FCM HTTP v1) ────────────────────────────────────────────
// Optional: nur aktiv, wenn das Secret FCM_SERVICE_ACCOUNT (JSON des Firebase-
// Dienstkontos) gesetzt ist. Ohne Secret werden Android-Tokens übersprungen.
const FCM_SA_RAW = Deno.env.get('FCM_SERVICE_ACCOUNT') ?? ''
let fcmCache: { token: string; exp: number } | null = null

async function getFcmAccessToken(sa: any): Promise<string> {
  const now = Math.floor(Date.now() / 1000)
  if (fcmCache && fcmCache.exp - 60 > now) return fcmCache.token
  const enc = (o: unknown) => base64UrlEncode(new TextEncoder().encode(JSON.stringify(o)))
  const input = `${enc({ alg: 'RS256', typ: 'JWT' })}.${enc({
    iss: sa.client_email,
    scope: 'https://www.googleapis.com/auth/firebase.messaging',
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600,
  })}`
  const pem = String(sa.private_key).replace(/-----[A-Z ]+-----/g, '').replace(/\s+/g, '')
  const key = await crypto.subtle.importKey(
    'pkcs8', Uint8Array.from(atob(pem), c => c.charCodeAt(0)),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign'],
  )
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(input))
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${input}.${base64UrlEncode(new Uint8Array(sig))}`,
    }),
  })
  const json = await res.json()
  if (!json.access_token) throw new Error('fcm_auth_failed')
  fcmCache = { token: json.access_token, exp: now + (json.expires_in ?? 3600) }
  return json.access_token
}

async function sendFcm(token: string, title: string, body: string, url: string) {
  if (!FCM_SA_RAW) return { status: 0, host: 'fcm', body: 'fcm_not_configured', dead: false }
  const sa = JSON.parse(FCM_SA_RAW)
  const access = await getFcmAccessToken(sa)
  const res = await fetch(`https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`, {
    method: 'POST',
    headers: { authorization: `Bearer ${access}`, 'content-type': 'application/json' },
    body: JSON.stringify({ message: { token, notification: { title, body }, data: { url } } }),
  })
  const text = res.ok ? '' : await res.text()
  return { status: res.status, host: 'fcm', body: text || null, dead: res.status === 404 || /UNREGISTERED/.test(text) }
}

async function db(path: string): Promise<any> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    headers: {
      apikey: SERVICE_ROLE_KEY,
      Authorization: `Bearer ${SERVICE_ROLE_KEY}`,
    },
  })
  if (!res.ok) throw new Error(`DB ${path} -> ${res.status}`)
  return await res.json()
}


// Entfernt ein Token, das der Anbieter als tot meldet.
async function dropToken(token: string) {
  await fetch(`${SUPABASE_URL}/rest/v1/device_tokens?token=eq.${encodeURIComponent(token)}`, {
    method: 'DELETE',
    headers: { apikey: SERVICE_ROLE_KEY, Authorization: `Bearer ${SERVICE_ROLE_KEY}` },
  })
}

type Target = { token: string; platform: string }

// Stellt eine Nachricht an alle Ziele zu (iOS über APNs, Android über FCM).
async function deliver(targets: Target[], title: string, body: string, url: string, extra: Record<string, unknown>, badge?: number) {
  const jwt = await getApnsJwt().catch(() => '')
  const aps: Record<string, unknown> = { alert: { title, body }, sound: 'default' }
  if (badge !== undefined) aps.badge = badge
  // `url` wird beim Tap an die App durchgereicht (siehe src/lib/nativePush.js).
  const payload = JSON.stringify({ aps, url, ...extra })

  const send = (host: string, token: string) => fetch(`https://${host}/3/device/${token}`, {
    method: 'POST',
    headers: {
      authorization: `bearer ${jwt}`,
      'apns-topic': APNS_BUNDLE_ID,
      'apns-push-type': 'alert',
      'apns-priority': '10',
      'content-type': 'application/json',
    },
    body: payload,
  })
  const OTHER_HOST = APNS_HOST.includes('sandbox') ? 'api.push.apple.com' : 'api.sandbox.push.apple.com'

  const one = async ({ token, platform }: Target) => {
    try {
      if (platform === 'android') {
        const r = await sendFcm(token, title, body, url)
        if (r.dead) await dropToken(token)
        return { status: r.status, host: r.host, body: r.body }
      }
      if (!jwt) return { status: 0, host: 'apns', body: 'apns_not_configured' }
      let host = APNS_HOST
      let res = await send(host, token)
      let text = res.ok ? '' : await res.text()

      // „BadDeviceToken“ heißt meist: Token stammt aus der anderen APNs-Umgebung
      // (Sandbox ↔ Produktion). Erst die andere Umgebung probieren, bevor das
      // Token als tot gilt – sonst werden gültige Tokens gelöscht.
      if (res.status === 400 && /BadDeviceToken/.test(text)) {
        const retry = await send(OTHER_HOST, token)
        const retryText = retry.ok ? '' : await retry.text()
        if (retry.ok) { host = OTHER_HOST; res = retry; text = '' }
        else text = `${text} | ${OTHER_HOST}: ${retryText}`
      }

      // Nur Tokens löschen, die Apple wirklich als tot meldet. Andere 400er
      // (BadTopic, PayloadEmpty …) sind Konfigurationsfehler – sonst würden
      // ALLE gültigen Tokens still gelöscht.
      const dead = res.status === 410 || (res.status === 400 && /BadDeviceToken|Unregistered/.test(text))
      if (dead) await dropToken(token)
      return { status: res.status, host, body: res.ok ? null : text }
    } catch (e) {
      return { status: 0, host: platform, body: String(e) }
    }
  }

  // In Blöcken, damit ein Rundruf an viele Geräte nicht alles auf einmal öffnet.
  const results: Array<{ status: number; host: string; body: string | null }> = []
  for (let i = 0; i < targets.length; i += 50) {
    results.push(...await Promise.all(targets.slice(i, i + 50).map(one)))
  }
  return results
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') {
    return new Response('Method not allowed', { status: 405 })
  }
  if (!WEBHOOK_SECRET) {
    return new Response('Webhook secret not configured', { status: 503 })
  }
  if ((req.headers.get('X-Webhook-Secret') ?? '').trim() !== WEBHOOK_SECRET) {
    return new Response('Unauthorized', { status: 401 })
  }
  if (!APNS_KEY_ID && !FCM_SA_RAW) {
    return Response.json({ skipped: 'push_not_configured' })
  }

  const { notification_id, broadcast_id } = await req.json().catch(() => ({}))

  // Rundruf durch Moderatoren (RPC admin_send_push → Tabelle push_broadcasts)
  if (broadcast_id) {
    const [b] = await db(`push_broadcasts?id=eq.${broadcast_id}&select=id,title,body,url`)
    if (!b) return Response.json({ skipped: 'broadcast_not_found' })
    const [tokens, muted]: [Array<Target & { user_id: string }>, Array<{ id: string }>] = await Promise.all([
      db('device_tokens?select=token,platform,user_id'),
      db('profiles?push_disabled_types=cs.%5B%22announcement%22%5D&select=id'),
    ])
    const off = new Set(muted.map(m => m.id))
    const targets = tokens.filter(t => !off.has(t.user_id))
    const results = await deliver(targets, b.title, b.body ?? '', b.url || '/', { type: 'announcement', broadcast_id: b.id })
    const sent = results.filter(r => r.status === 200).length
    await fetch(`${SUPABASE_URL}/rest/v1/push_broadcasts?id=eq.${b.id}`, {
      method: 'PATCH',
      headers: { apikey: SERVICE_ROLE_KEY, Authorization: `Bearer ${SERVICE_ROLE_KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify({ recipients: targets.length, sent }),
    })
    return Response.json({ recipients: targets.length, sent })
  }

  if (!notification_id) return new Response('Missing notification_id', { status: 400 })

  const [notification] = await db(
    `notifications?id=eq.${notification_id}&select=id,user_id,type,title,body,data`,
  )
  if (!notification) return Response.json({ skipped: 'notification_not_found' })

  const tokens: Target[] = await db(
    `device_tokens?user_id=eq.${notification.user_id}&select=token,platform`,
  )
  if (tokens.length === 0) return Response.json({ skipped: 'no_devices' })

  // Ungelesene Benachrichtigungen als Badge-Zahl aufs App-Icon.
  const unread: Array<{ id: string }> = await db(
    `notifications?user_id=eq.${notification.user_id}&is_read=eq.false&select=id`,
  )
  const results = await deliver(
    tokens, notification.title, notification.body ?? '', notification.data?.url ?? '/notifications',
    { notification_id: notification.id, type: notification.type }, unread.length,
  )
  return Response.json({ sent: results.filter(r => r.status === 200).length, results })
})
