// Löscht Dateien, die in der App nirgends mehr vorkommen, endgültig aus dem Speicher.
//
// Aufgerufen wird die Function nur vom täglichen Job `oikos-storage-cleanup` (queue_storage_cleanup(), phase149).
// Der sucht die Dateien und trägt sie in `storage_cleanup` ein. Hier wird ausschließlich gelöscht, was dort in den
// letzten 15 Minuten eingetragen wurde, der Aufruf selbst kann keine Dateien nennen.
// Zugang wie bei send-push: gemeinsames Webhook-Secret im Header, verify_jwt = false.
import { createClient } from 'jsr:@supabase/supabase-js@2'

const WEBHOOK_SECRET = (Deno.env.get('PUSH_WEBHOOK_SECRET') ?? '').trim()
const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
})

Deno.serve(async req => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 })
  if (!WEBHOOK_SECRET) return new Response('Webhook secret not configured', { status: 503 })
  if ((req.headers.get('X-Webhook-Secret') ?? '').trim() !== WEBHOOK_SECRET) return new Response('Unauthorized', { status: 401 })

  const { data: files, error } = await admin.from('storage_cleanup').select('id, bucket_id, name')
    .is('deleted_at', null).gte('found_at', new Date(Date.now() - 15 * 60_000).toISOString())
  if (error) return Response.json({ error: error.message }, { status: 500 })

  const result = { deleted: 0, failed: 0 }
  for (const bucket of new Set(files.map(f => f.bucket_id))) {
    const wanted = files.filter(f => f.bucket_id === bucket)
    // Die Antwort nennt nur die wirklich gelöschten Dateien, alles andere bleibt offen und kommt morgen wieder dran
    const { data: removed, error: removeError } = await admin.storage.from(bucket).remove(wanted.map(f => f.name))
    const names = new Set((removed ?? []).map(o => o.name))
    const gone = wanted.filter(f => names.has(f.name)).map(f => f.id)
    const left = wanted.filter(f => !names.has(f.name)).map(f => f.id)
    if (gone.length) await admin.from('storage_cleanup').update({ deleted_at: new Date().toISOString() }).in('id', gone)
    if (left.length) await admin.from('storage_cleanup').update({ error: removeError?.message ?? 'nicht gelöscht' }).in('id', left)
    result.deleted += gone.length
    result.failed += left.length
  }
  return Response.json(result)
})
