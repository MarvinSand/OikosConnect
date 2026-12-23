// Collabora-Online-Anbindung (WOPI) für die Dokumentenbibliothek.
//  POST /session            (Nutzer-JWT)  → liefert die Editor-URL für ein Dokument
//  GET  /wopi/files/:id            (Token) → CheckFileInfo
//  GET  /wopi/files/:id/contents   (Token) → Datei laden
//  POST /wopi/files/:id/contents   (Token) → Datei speichern
// verify_jwt = false, weil Collabora keinen Supabase-JWT mitschickt: WOPI-Aufrufe sind per HMAC-Token
// (Dokument + Nutzer + Schreibrecht + Ablauf) geschützt, /session prüft das Nutzer-JWT selbst.
import { createClient } from 'jsr:@supabase/supabase-js@2'

// Der Speicherpfad muss zum Dokument gehören (<community|raum>/<dokument-id>/<datei>). Laden/Speichern läuft über
// die Service-Role – ohne diese Prüfung ließe sich über einen fremden Pfad jede Datei im Bucket öffnen.
const pathOk = (d: { storage_path?: string | null; community_id?: string | null; call_room_id?: string | null } | null, id: string) =>
  !!d?.storage_path && d.storage_path.startsWith(`${d.community_id ?? d.call_room_id}/${id}/`) && !d.storage_path.includes('..')

const OFFICE = 'https://office.oikosconnect.net'
const SB_URL = Deno.env.get('SUPABASE_URL')!
const SRV = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const enc = new TextEncoder()
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
}

const b64u = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const unb64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))

let keyP: Promise<CryptoKey> | null = null
function hmacKey() {
  keyP ??= crypto.subtle.digest('SHA-256', enc.encode('wopi:' + SRV)).then(k =>
    crypto.subtle.importKey('raw', k, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']))
  return keyP
}
async function mint(p: { d: string; u: string; w: boolean; e: number }) {
  const body = b64u(enc.encode(JSON.stringify(p)))
  const sig = await crypto.subtle.sign('HMAC', await hmacKey(), enc.encode(body))
  return `${body}.${b64u(sig)}`
}
async function verify(tok: string | null) {
  if (!tok) return null
  const [body, sig] = tok.split('.')
  if (!body || !sig) return null
  const ok = await crypto.subtle.verify('HMAC', await hmacKey(), unb64u(sig), enc.encode(body))
  if (!ok) return null
  const p = JSON.parse(new TextDecoder().decode(unb64u(body)))
  return p.e > Date.now() ? p as { d: string; u: string; w: boolean; e: number } : null
}

const admin = createClient(SB_URL, SRV, { auth: { persistSession: false } })
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

// Discovery ändert sich kaum → 10 Minuten im Speicher halten
let discCache: { t: number; x: string } | null = null
async function discovery(): Promise<string> {
  if (discCache && Date.now() - discCache.t < 600_000) return discCache.x
  const x = await (await fetch(`${OFFICE}/hosting/discovery`)).text()
  discCache = { t: Date.now(), x }
  return x
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  const url = new URL(req.url)
  const path = url.pathname.replace(/^\/(functions\/v1\/)?office-wopi/, '')
  try {
    // ── Editor-Sitzung für den Client ───────────────────────────────
    if (path === '/session' && req.method === 'POST') {
      const auth = req.headers.get('Authorization') || ''
      if (!auth) return json({ error: 'unauthorized' }, 401)
      const sb = createClient(SB_URL, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } })
      const { data: u } = await sb.auth.getUser()
      if (!u?.user) return json({ error: 'unauthorized' }, 401)
      const { documentId } = await req.json()
      // parallel statt nacheinander – spart Round-Trips beim Öffnen
      const [{ data: canRead }, { data: canEdit }, { data: doc }, disc] = await Promise.all([
        sb.rpc('can_read_document', { p_doc: documentId }),
        sb.rpc('can_edit_document', { p_doc: documentId }),
        admin.from('community_documents').select('storage_path, kind, community_id, call_room_id').eq('id', documentId).single(),
        discovery(),
      ])
      if (!canRead) return json({ error: 'forbidden' }, 403)
      if (!doc || doc.kind !== 'file' || !pathOk(doc, documentId)) return json({ error: 'not_a_file' }, 400)
      const ext = doc.storage_path!.split('.').pop()!.toLowerCase()
      if (!/^[a-z0-9]{1,8}$/.test(ext)) return json({ error: 'unsupported' }, 415)
      const action = canEdit ? 'edit' : 'view'
      const find = (a: string) => disc.match(new RegExp(`<action[^>]*\\bext="${ext}"[^>]*\\bname="${a}"[^>]*\\burlsrc="([^"]+)"`))?.[1]
      const urlsrc = find(action) || find('view')
      if (!urlsrc) return json({ error: 'unsupported' }, 415)
      const exp = Date.now() + 8 * 3600 * 1000
      const tok = await mint({ d: documentId, u: u.user.id, w: !!canEdit && !!find('edit'), e: exp })
      const wopiSrc = `${SB_URL}/functions/v1/office-wopi/wopi/files/${documentId}`
      return json({ url: `${urlsrc}WOPISrc=${encodeURIComponent(wopiSrc)}&access_token=${tok}&access_token_ttl=${exp}&lang=de`, canEdit: !!canEdit })
    }

    // ── WOPI ────────────────────────────────────────────────────────
    const m = path.match(/^\/wopi\/files\/([0-9a-f-]{36})(\/contents)?$/)
    if (!m) return json({ error: 'not_found' }, 404)
    const p = await verify(url.searchParams.get('access_token'))
    if (!p || p.d !== m[1]) return json({ error: 'unauthorized' }, 401)
    const { data: doc } = await admin.from('community_documents').select('storage_path, size_bytes, updated_at, created_by, kind, community_id, call_room_id').eq('id', p.d).single()
    if (!doc || doc.kind !== 'file' || !pathOk(doc, p.d)) return json({ error: 'not_found' }, 404)

    if (!m[2] && req.method === 'GET') {
      const { data: prof } = await admin.from('profiles').select('full_name, username').eq('id', p.u).maybeSingle()
      return json({
        BaseFileName: doc.storage_path.split('/').pop(), OwnerId: doc.created_by, Size: doc.size_bytes ?? 0,
        UserId: p.u, UserFriendlyName: prof?.full_name || prof?.username || 'Nutzer', Version: String(doc.updated_at),
        UserCanWrite: p.w, UserCanNotWriteRelative: true, SupportsUpdate: p.w, SupportsLocks: false,
        DisableCopy: false, DisablePrint: false, HidePrintOption: false,
      })
    }
    if (m[2] && req.method === 'GET') {
      const { data, error } = await admin.storage.from('community-docs').download(doc.storage_path)
      if (error || !data) return json({ error: 'not_found' }, 404)
      return new Response(data, { headers: { 'Content-Type': 'application/octet-stream' } })
    }
    if (m[2] && req.method === 'POST') {
      if (!p.w) return json({ error: 'forbidden' }, 403)
      const bytes = new Uint8Array(await req.arrayBuffer())
      if (bytes.byteLength > 25 * 1024 * 1024) return json({ error: 'too_large' }, 413)
      const { error } = await admin.storage.from('community-docs').upload(doc.storage_path, bytes, { upsert: true, contentType: 'application/octet-stream' })
      if (error) return json({ error: 'save_failed' }, 500)
      await admin.from('community_documents').update({ size_bytes: bytes.byteLength, updated_by: p.u }).eq('id', p.d)
      await admin.rpc('log_document_edit', { p_doc: p.d, p_user: p.u })
      return json({ LastModifiedTime: new Date().toISOString() })
    }
    return json({ error: 'not_found' }, 404)
  } catch (e) {
    console.error('office-wopi', e)
    return json({ error: 'internal' }, 500)
  }
})
