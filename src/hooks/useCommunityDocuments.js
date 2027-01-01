import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useRefresh } from '../lib/pullRefresh'

const DOC_COLS = 'id, community_id, call_room_id, folder_id, title, kind, mime_type, size_bytes, extract_status, visibility, members_can_edit, created_by, created_at, updated_at, updated_by'

// Bereich = Community (communityId) ODER Bibelstudium (roomId)
export function useCommunityDocuments(communityId, enabled, roomId = null) {
  const scopeCol = roomId ? 'call_room_id' : 'community_id'
  const scopeId = roomId || communityId
  const scopeRow = roomId ? { call_room_id: roomId } : { community_id: communityId }
  const [docs, setDocs] = useState([])
  const [folders, setFolders] = useState([])
  const [loading, setLoading] = useState(true)

  const reload = useCallback(async () => {
    if (!scopeId || !enabled) { setLoading(false); return }
    const [d, f] = await Promise.all([
      supabase.from('community_documents').select(DOC_COLS).eq(scopeCol, scopeId).order('updated_at', { ascending: false }),
      supabase.from('community_document_folders').select('id, community_id, call_room_id, name, visibility, created_by').eq(scopeCol, scopeId).order('name'),
    ])
    if (!d.error) setDocs(d.data || [])
    if (!f.error) setFolders(f.data || [])
    setLoading(false)
  }, [scopeCol, scopeId, enabled])

  useEffect(() => { reload() }, [reload])
  useRefresh(reload)

  const createFolder = async (name, userId) => {
    const { error } = await supabase.from('community_document_folders').insert({ ...scopeRow, name, created_by: userId })
    if (error) throw error
    await reload()
  }
  const createTextDocument = async (title, userId, folderId) => {
    const { data, error } = await supabase.from('community_documents')
      .insert({ ...scopeRow, folder_id: folderId || null, title, kind: 'text', created_by: userId, extract_status: 'done' })
      .select(DOC_COLS).single()
    if (error) throw error
    await reload()
    return data
  }
  const updateDocument = async (id, patch) => {
    const { error } = await supabase.from('community_documents').update(patch).eq('id', id)
    if (error) throw error
    await reload()
  }
  const deleteDocument = async doc => {
    if (doc.kind === 'file') {
      const { data } = await supabase.from('community_documents').select('storage_path').eq('id', doc.id).maybeSingle()
      if (data?.storage_path) await supabase.storage.from('community-docs').remove([data.storage_path])
    }
    const { error } = await supabase.from('community_documents').delete().eq('id', doc.id)
    if (error) throw error
    await reload()
  }
  const updateFolder = async (id, patch) => {
    const { error } = await supabase.from('community_document_folders').update(patch).eq('id', id)
    if (error) throw error
    await reload()
  }
  const deleteFolder = async id => {
    const { error } = await supabase.from('community_document_folders').delete().eq('id', id)
    if (error) throw error
    await reload()
  }
  const search = async query => {
    const { data, error } = roomId
      ? await supabase.rpc('search_study_documents', { p_room: roomId, p_query: query })
      : await supabase.rpc('search_community_documents', { p_community: communityId, p_query: query })
    if (error) throw error
    return data || []
  }

  return { docs, folders, loading, reload, createFolder, createTextDocument, updateDocument, deleteDocument, updateFolder, deleteFolder, search }
}
