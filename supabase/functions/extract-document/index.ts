// Extrahiert Text aus einem Dokument der Bibliothek (PDF, DOCX, TXT/MD/CSV) für die Volltextsuche.
// Läuft mit dem JWT des aufrufenden Nutzers (kein Service-Role-Key): Lesen/Schreiben prüft die RLS,
// der Aufrufer muss das Dokument also bearbeiten dürfen (Uploader/Admin). Bilder/Scans: OCR im Client.
import { createClient } from 'jsr:@supabase/supabase-js@2'
import { getDocumentProxy, extractText } from 'npm:unpdf@0.12.1'
import JSZip from 'npm:jszip@3.10.1'
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const MAX_CHARS = 300000
const MAX_BYTES = 25 * 1024 * 1024

function decodeXml(s: string) {
  return s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&')
}

async function docxText(buf: ArrayBuffer): Promise<string> {
  const zip = await JSZip.loadAsync(buf)
  const file = zip.file('word/document.xml')
  if (!file) return ''
  const xml = await file.async('string')
  return decodeXml(
    xml.replace(/<w:tab\/>/g, '\t').replace(/<\/w:p>/g, '\n').replace(/<w:br\/>/g, '\n').replace(/<[^>]+>/g, '')
  )
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
  try {
    const auth = req.headers.get('Authorization') || ''
    if (!auth) return json({ error: 'unauthorized' }, 401)
    const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: auth } },
    })
    const { documentId } = await req.json()
    if (typeof documentId !== 'string') return json({ error: 'documentId fehlt' }, 400)

    const { data: doc, error } = await sb.from('community_documents')
      .select('id, kind, storage_path, mime_type, title, size_bytes').eq('id', documentId).maybeSingle()
    if (error || !doc) return json({ error: 'not found' }, 404)
    if (doc.kind !== 'file' || !doc.storage_path) return json({ status: 'none' })
    if ((doc.size_bytes ?? 0) > MAX_BYTES) return json({ status: 'failed', reason: 'too large' })

    const { data: blob, error: dlErr } = await sb.storage.from('community-docs').download(doc.storage_path)
    if (dlErr || !blob) return json({ error: 'download failed' }, 500)
    const buf = await blob.arrayBuffer()

    const name = (doc.storage_path as string).toLowerCase()
    const mime = (doc.mime_type || '').toLowerCase()
    let text = ''
    let status: 'done' | 'empty' | 'failed' = 'done'
    try {
      if (mime === 'application/pdf' || name.endsWith('.pdf')) {
        const pdf = await getDocumentProxy(new Uint8Array(buf))
        const res = await extractText(pdf, { mergePages: true })
        text = Array.isArray(res.text) ? res.text.join('\n') : res.text
      } else if (name.endsWith('.docx') || mime.includes('wordprocessingml')) {
        text = await docxText(buf)
      } else if (mime.startsWith('text/') || /\.(txt|md|csv)$/.test(name)) {
        text = new TextDecoder().decode(buf)
      } else {
        return json({ status: 'none' })
      }
    } catch (e) {
      console.error('extract failed', e)
      status = 'failed'
    }
    text = text.replace(/\u0000/g, '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, MAX_CHARS)
    if (status === 'done' && !text) status = 'empty'

    const { error: upErr } = await sb.from('community_documents')
      .update({ search_text: text || null, extract_status: status }).eq('id', documentId)
    if (upErr) return json({ error: upErr.message }, 403)
    return json({ status, chars: text.length })
  } catch (e) {
    return json({ error: String(e) }, 500)
  }
})
