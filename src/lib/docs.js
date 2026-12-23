import { supabase } from './supabase'
import { compressImage } from './image'

export const MAX_DOC_BYTES = 25 * 1024 * 1024

export function formatSize(bytes) {
  if (!bytes && bytes !== 0) return ''
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB`
}

export function fileKind(name = '', mime = '') {
  const n = name.toLowerCase()
  if (mime.startsWith('image/')) return 'image'
  if (mime === 'application/pdf' || n.endsWith('.pdf')) return 'pdf'
  if (n.endsWith('.docx') || n.endsWith('.doc') || mime.includes('word')) return 'word'
  if (n.endsWith('.xlsx') || n.endsWith('.xls') || mime.includes('sheet') || mime.includes('excel')) return 'sheet'
  if (mime.startsWith('text/') || /\.(txt|md|csv)$/.test(n)) return 'text'
  return 'other'
}

function safeName(name) {
  return name.normalize('NFKD').replace(/[^\w.\-]+/g, '_').replace(/^_+|_+$/g, '').slice(-80) || 'datei'
}

// OCR im Browser (Tesseract.js, Deutsch + Englisch) – nur für Bilder, nur bei Bedarf geladen.
// Hinweis: Sprachdaten lädt tesseract.js beim ersten Mal von seinem CDN nach.
async function ocrImage(file) {
  const { createWorker } = await import('tesseract.js')
  const worker = await createWorker(['deu', 'eng'])
  try {
    const { data } = await worker.recognize(file)
    return (data.text || '').trim()
  } finally {
    await worker.terminate()
  }
}

// Lädt eine Datei hoch, legt den Dokument-Eintrag an und stößt die Textextraktion an.
// Bereich = communityId ODER roomId (Bibelstudium)
export async function uploadCommunityDocument({ communityId, roomId = null, userId, file, folderId }) {
  if (file.size > MAX_DOC_BYTES) throw new Error('too_large')
  const id = crypto.randomUUID()
  const isImage = file.type.startsWith('image/')
  let body = file
  let contentType = file.type || 'application/octet-stream'
  let name = file.name
  let ocrText = null
  if (isImage) {
    try { ocrText = await ocrImage(file) } catch { ocrText = null }
    // Dauerregel „Bilder komprimieren“; Dokument-Scans etwas größer (1600 px), damit sie lesbar bleiben
    const c = await compressImage(file, 1600, 0.8)
    body = c.blob; contentType = c.contentType
    name = name.replace(/\.[^.]+$/, '') + '.' + c.ext
  }
  const path = `${roomId || communityId}/${id}/${safeName(name)}`
  const { error: upErr } = await supabase.storage.from('community-docs').upload(path, body, { contentType, upsert: false })
  if (upErr) throw upErr

  const title = file.name.replace(/\.[^.]+$/, '').slice(0, 200) || 'Dokument'
  const extractable = !isImage && fileKind(file.name, file.type) !== 'other' && fileKind(file.name, file.type) !== 'sheet'
  const { data, error } = await supabase.from('community_documents').insert({
    id, community_id: roomId ? null : communityId, call_room_id: roomId || null, folder_id: folderId || null, title, kind: 'file',
    storage_path: path, mime_type: contentType, size_bytes: body.size, created_by: userId,
    search_text: ocrText ? ocrText.slice(0, 300000) : null,
    extract_status: isImage ? (ocrText ? 'done' : 'empty') : extractable ? 'pending' : 'none',
  }).select().single()
  if (error) {
    await supabase.storage.from('community-docs').remove([path])
    throw error
  }
  if (extractable) {
    // Fehler hier sind unkritisch: Dokument ist da, nur die Suche findet den Inhalt (noch) nicht
    supabase.functions.invoke('extract-document', { body: { documentId: id } }).catch(() => {})
  }
  return data
}

export async function openCommunityDocument(doc) {
  const { data, error } = await supabase.storage.from('community-docs').createSignedUrl(doc.storage_path, 3600)
  if (error) throw error
  window.open(data.signedUrl, '_blank', 'noopener')
}
