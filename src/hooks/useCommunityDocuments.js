import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'

const DOC_COLS = 'id, community_id, folder_id, title, kind, mime_type, size_bytes, extract_status, visibility, members_can_edit, created_by, created_at, updated_at, updated_by'

export function useCommunityDocuments(communityId, enabled) {
  const [docs, setDocs] = useState([])
  const [folders, setFolders] = useState([])
  const [loading, setLoading] = useState(true)

  const reload = useCallback(async () => {
    if (!communityId || !enabled) { setLoading(false); return }
    const [d, f] = await Promise.all([
      supabase.from('community_documents').select(DOC_COLS).eq('community_id', communityId).order('updated_at', { ascending: false }),
      supabase.from('community_document_folders').select('id, community_id, name, visibility, created_by').eq('community_id', communityId).order('name'),
    ])
    if (!d.error) setDocs(d.data || [])
    if (!f.error) setFolders(f.data || [])
    setLoading(false)
  }, [communityId, enabled])

  useEffect(() => { reload() }, [reload])

  const createFolder = async (name, userId) => {
    const { error } = await supabase.from('community_document_folders').insert({ community_id: communityId, name, created_by: userId })
    if (error) throw error
    await reload()
  }
  const createTextDocument = async (title, userId, folderId) => {
    const { data, error } = await supabase.from('community_documents')
      .insert({ community_id: communityId, folder_id: folderId || null, title, kind: 'text', created_by: userId, extract_status: 'done' })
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
    const { data, error } = await supabase.rpc('search_community_documents', { p_community: communityId, p_query: query })
    if (error) throw error
    return data || []
  }

  return { docs, folders, loading, reload, createFolder, createTextDocument, updateDocument, deleteDocument, updateFolder, deleteFolder, search }
}
