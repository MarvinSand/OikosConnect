import { lazy, Suspense, useRef, useState } from 'react'
import { Search, Upload, Plus, FolderPlus, FileText, FileSpreadsheet, Presentation, File as FileIcon, Image as ImageIcon, Folder, MoreVertical, Trash2, Pencil, Share2, Lock, Users, X, Info, ChevronLeft, ChevronRight } from 'lucide-react'
import { supabase } from '../../../lib/supabase'
import BodyPortal from '../../common/BodyPortal'
import { useCommunityDocuments } from '../../../hooks/useCommunityDocuments'
import { blankOfficeFile, NEW_TYPES } from '../../../lib/blankOffice'
import { uploadCommunityDocument, openCommunityDocument, formatSize } from '../../../lib/docs'
import { useToast } from '../../../context/ToastContext'
import { useAuth } from '../../../hooks/useAuth'
import { useT } from '../../../i18n'
import AnchoredMenu, { anchoredMenuItemStyle } from '../../common/AnchoredMenu'
import DocumentAccessSheet from './DocumentAccessSheet'
import DocumentInfoSheet from './DocumentInfoSheet'
const DocumentEditor = lazy(() => import('./DocumentEditor'))
const OfficeEditor = lazy(() => import('./OfficeEditor'))
const OFFICE_EXT = /\.(docx?|xlsx?|pptx?|odt|ods|odp|rtf)$/i

// Symbol + Farbe je Dateityp (feste Farben, im Hell-/Dunkelmodus gleich lesbar)
function typeStyle(d) {
  const n = ((d.storage_path || '') + ' ' + (d.mime_type || '')).toLowerCase()
  if (d.kind === 'text') return { Icon: FileText, color: '#7A5AF8' }
  if (/(\.docx?|\.odt|\.rtf|wordprocessing|msword)/.test(n)) return { Icon: FileText, color: '#2B579A' }
  if (/(\.xlsx?|\.ods|\.csv|spreadsheet|excel|text\/csv)/.test(n)) return { Icon: FileSpreadsheet, color: '#217346' }
  if (/(\.pptx?|\.odp|presentation|powerpoint)/.test(n)) return { Icon: Presentation, color: '#D24726' }
  if (/(\.pdf|application\/pdf)/.test(n)) return { Icon: FileText, color: '#C0392B' }
  if (/(\.(png|jpe?g|webp|gif|heic)|image\/)/.test(n)) return { Icon: ImageIcon, color: '#0E9384' }
  return { Icon: FileIcon, color: '#667085' }
}

// Dokumentenbibliothek einer Community (immer aktiv).
export default function DocumentsPanel({ community, members, isAdmin }) {
  const { t } = useT()
  const { user } = useAuth()
  const { showToast } = useToast()
  const lib = useCommunityDocuments(community.id, true)
  const fileRef = useRef(null)
  const [office, setOffice] = useState(null)
  const [folderId, setFolderId] = useState(null) // null = alle
  const [query, setQuery] = useState('')
  const [results, setResults] = useState(null)
  const [uploading, setUploading] = useState(false)
  const [editing, setEditing] = useState(null)
  const [access, setAccess] = useState(null) // { type, target }
  const [info, setInfo] = useState(null)
  const nameOf = id => { const m = (members || []).find(x => x.user_id === id); return m?.profile?.full_name || m?.profile?.username || '' }
  const [menu, setMenu] = useState(null)     // { doc, anchor }
  const [newSheet, setNewSheet] = useState(false)
  const [prompt, setPrompt] = useState(null) // { kind: 'folder'|'text'|'rename-doc'|'rename-folder', value, target? }

  const canManage = d => d.created_by === user.id || isAdmin
  const shown = lib.docs.filter(d => (d.folder_id || null) === folderId)
  const currentFolder = lib.folders.find(f => f.id === folderId)

  async function runSearch(e) {
    e?.preventDefault()
    const q = query.trim()
    if (!q) { setResults(null); return }
    try { setResults(await lib.search(q)) } catch { showToast(t('Suche fehlgeschlagen'), 'error') }
  }

  async function onFiles(e) {
    const files = [...(e.target.files || [])]
    e.target.value = ''
    if (!files.length) return
    setUploading(true)
    let ok = 0
    for (const file of files) {
      try { await uploadCommunityDocument({ communityId: community.id, userId: user.id, file, folderId }); ok++ }
      catch (err) { showToast(err?.message === 'too_large' ? t('„{name}“ ist größer als 25 MB', { name: file.name }) : t('Hochladen fehlgeschlagen'), 'error') }
    }
    setUploading(false)
    if (ok) { showToast(t('{n} Datei(en) hochgeladen', { n: ok })); lib.reload() }
  }

  async function open(d, justCreated = false) {
    try {
      if (d.kind === 'text') {
        const { data: can } = justCreated ? { data: true } : await supabase.rpc('can_edit_document', { p_doc: d.id })
        setEditing({ doc: d, canEdit: !!can })
      } else {
        const { data: row, error } = await supabase.from('community_documents').select('storage_path').eq('id', d.id).single()
        if (error) throw error
        if (OFFICE_EXT.test(row.storage_path || '')) { setOffice(d); return }
        await openCommunityDocument(row)
      }
    } catch { showToast(t('Öffnen fehlgeschlagen'), 'error') }
  }

  async function submitPrompt() {
    const value = prompt.value.trim()
    if (!value) return
    try {
      if (prompt.kind === 'folder') await lib.createFolder(value, user.id)
      else if (prompt.kind === 'office') {
        setPrompt(null); setUploading(true)
        try {
          const d = await uploadCommunityDocument({ communityId: community.id, userId: user.id, file: blankOfficeFile(prompt.ext, value), folderId })
          await lib.reload(); open(d)
        } finally { setUploading(false) }
        return
      }
      else if (prompt.kind === 'text') { const d = await lib.createTextDocument(value, user.id, folderId); open(d, true) }
      else if (prompt.kind === 'rename-doc') await lib.updateDocument(prompt.target.id, { title: value })
      else if (prompt.kind === 'rename-folder') await lib.updateFolder(prompt.target.id, { name: value })
      setPrompt(null)
    } catch { showToast(t('Speichern fehlgeschlagen'), 'error') }
  }

  async function remove(d) {
    if (!window.confirm(t('„{name}“ endgültig löschen?', { name: d.title }))) return
    try { await lib.deleteDocument(d) } catch { showToast(t('Löschen fehlgeschlagen'), 'error') }
  }
  async function removeFolder(f) {
    if (!window.confirm(t('Ordner „{name}“ löschen? Die Dokumente bleiben erhalten.', { name: f.name }))) return
    try { await lib.deleteFolder(f.id); setFolderId(null) } catch { showToast(t('Löschen fehlgeschlagen'), 'error') }
  }

  const pill = active => ({
    flexShrink: 0, display: 'flex', alignItems: 'center', gap: 6, padding: '6px 12px', borderRadius: 999, cursor: 'pointer',
    fontFamily: 'Lora, serif', fontSize: 12.5, fontWeight: 600,
    border: `1px solid ${active ? 'var(--color-accent)' : 'var(--color-border)'}`,
    backgroundColor: active ? 'var(--color-accent-light)' : 'transparent',
    color: active ? 'var(--color-accent-dark)' : 'var(--color-text-secondary)',
  })
  const action = { flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, padding: '10px 6px', borderRadius: 12, cursor: 'pointer',
    border: '1px solid var(--color-border)', backgroundColor: 'var(--color-bg-secondary)', color: 'var(--color-text)', fontFamily: 'Lora, serif', fontSize: 12.5, fontWeight: 700 }

  function VisBadge({ v, folder }) {
    const eff = v === 'inherit' ? (folder?.visibility || 'community') : v
    if (eff === 'community') return null
    return <span title={t('Eingeschränkt')} style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 11, color: 'var(--color-text-muted)' }}>{eff === 'people' ? <Lock size={11} /> : <Users size={11} />}{eff === 'people' ? t('Ausgewählte') : t('Öffentlich')}</span>
  }

  function Row({ d, snippet }) {
    const { Icon, color } = typeStyle(d)
    const folder = lib.folders.find(f => f.id === d.folder_id)
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '11px 4px', borderBottom: '1px solid var(--color-border)' }}>
        <button onClick={() => open(d)} style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 12, background: 'none', border: 'none', cursor: 'pointer', textAlign: 'left', padding: 0 }}>
          <span style={{ width: 38, height: 38, borderRadius: 11, flexShrink: 0, backgroundColor: color, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon size={19} /></span>
          <span style={{ minWidth: 0 }}>
            <div style={{ fontFamily: 'Lora, serif', fontSize: 14.5, fontWeight: 700, color: 'var(--color-text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{d.title}</div>
            {snippet
              ? <div style={{ fontSize: 12, color: 'var(--color-text-muted)', lineHeight: 1.4 }}>{snippet.replace(/<\/?b>/g, '')}</div>
              : <div style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 12, color: 'var(--color-text-muted)' }}>
                  <span>{d.kind === 'text' ? t('Textdokument') : formatSize(d.size_bytes)} · {new Date(d.updated_at).toLocaleDateString()}{(d.updated_by || d.created_by) && nameOf(d.updated_by || d.created_by) ? ` · ${nameOf(d.updated_by || d.created_by)}` : ''}</span>
                  <VisBadge v={d.visibility} folder={folder} />
                </div>}
          </span>
        </button>
        <button aria-label={t('Mehr')} onClick={e => setMenu({ doc: d, rect: e.currentTarget.getBoundingClientRect() })} style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'var(--color-text-muted)', padding: 6 }}><MoreVertical size={18} /></button>
      </div>
    )
  }

  const list = results
    ? results.map(r => ({ d: lib.docs.find(x => x.id === r.id), snippet: r.snippet })).filter(x => x.d)
    : shown.map(d => ({ d }))

  return (
    <div style={{ flex: 1, overflowY: 'auto', padding: '12px 14px calc(24px + env(safe-area-inset-bottom, 0px))' }}>
      <form onSubmit={runSearch} style={{ position: 'relative', marginBottom: 10 }}>
        <Search size={16} style={{ position: 'absolute', left: 12, top: 12, color: 'var(--color-text-muted)' }} />
        <input value={query} onChange={e => { setQuery(e.target.value); if (!e.target.value) setResults(null) }} placeholder={t('In Dokumenten suchen …')}
          style={{ width: '100%', boxSizing: 'border-box', padding: '10px 36px 10px 34px', borderRadius: 12, border: '1px solid var(--color-border)', backgroundColor: 'var(--color-bg-secondary)', color: 'var(--color-text)', fontSize: 14, outline: 'none' }} />
        {query && <button type="button" aria-label={t('Zurücksetzen')} onClick={() => { setQuery(''); setResults(null) }} style={{ position: 'absolute', right: 8, top: 8, border: 'none', background: 'none', cursor: 'pointer', color: 'var(--color-text-muted)' }}><X size={16} /></button>}
      </form>

      <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
        <button style={{ ...action, flex: 1.3, backgroundColor: 'var(--color-accent)', color: '#fff', border: 'none' }} disabled={uploading} onClick={() => setNewSheet(true)}><Plus size={16} />{uploading ? t('Lädt …') : t('Neu')}</button>
        <button style={action} disabled={uploading} onClick={() => fileRef.current?.click()}><Upload size={15} />{t('Hochladen')}</button>
        <button style={action} onClick={() => setPrompt({ kind: 'folder', value: '' })}><FolderPlus size={15} />{t('Ordner')}</button>
        <input ref={fileRef} type="file" multiple hidden onChange={onFiles}
          accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.odt,.ods,.odp,.rtf,.txt,.md,.csv,image/*" />
      </div>

      {!results && currentFolder && (
        <button onClick={() => setFolderId(null)} style={{ display: 'flex', alignItems: 'center', gap: 6, border: 'none', background: 'none', cursor: 'pointer', padding: '2px 0 8px', fontFamily: 'Lora, serif', fontSize: 14, color: 'var(--color-text-secondary)' }}>
          <ChevronLeft size={18} />{t('Dokumente')} <span style={{ color: 'var(--color-text-muted)' }}>/</span> <b style={{ color: 'var(--color-text)' }}>{currentFolder.name}</b>
        </button>
      )}
      {!results && currentFolder && (currentFolder.created_by === user.id || isAdmin) && (
        <div style={{ display: 'flex', gap: 14, marginBottom: 6 }}>
          <button onClick={() => setAccess({ type: 'folder', target: currentFolder })} style={{ ...pill(false), border: 'none', padding: '4px 0' }}><Share2 size={13} />{t('Freigabe')}</button>
          <button onClick={() => setPrompt({ kind: 'rename-folder', value: currentFolder.name, target: currentFolder })} style={{ ...pill(false), border: 'none', padding: '4px 0' }}><Pencil size={13} />{t('Umbenennen')}</button>
          <button onClick={() => removeFolder(currentFolder)} style={{ ...pill(false), border: 'none', padding: '4px 0' }}><Trash2 size={13} />{t('Löschen')}</button>
        </div>
      )}

      {lib.loading ? (
        <div style={{ height: 90, borderRadius: 16, backgroundColor: 'var(--color-bg-secondary)', animation: 'pulse 1.5s ease-in-out infinite' }} />
      ) : list.length === 0 && !(!results && folderId === null && lib.folders.length > 0) ? (
        <div style={{ textAlign: 'center', padding: '36px 16px' }}>
          <p style={{ fontSize: 34, margin: '0 0 8px' }}>📚</p>
          <p style={{ fontFamily: 'Lora, serif', fontSize: 14, fontWeight: 700, color: 'var(--color-text)', margin: '0 0 4px' }}>{results ? t('Nichts gefunden') : t('Noch keine Dokumente')}</p>
          {!results && <p style={{ fontFamily: 'Lora, serif', fontSize: 12.5, color: 'var(--color-text-secondary)', fontStyle: 'italic', margin: 0 }}>{t('Erstelle mit „Neu“ ein Word-, Excel- oder PowerPoint-Dokument oder lade Dateien hoch.')}</p>}
        </div>
      ) : <div className="doc-grid">
          {!results && folderId === null && lib.folders.map(f => {
            const n = lib.docs.filter(d => d.folder_id === f.id).length
            return (
              <button key={f.id} onClick={() => setFolderId(f.id)} style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%', background: 'none', border: 'none', borderBottom: '1px solid var(--color-border)', cursor: 'pointer', textAlign: 'left', padding: '10px 0' }}>
                <span style={{ width: 38, height: 38, borderRadius: 11, flexShrink: 0, backgroundColor: '#F2B134', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Folder size={19} /></span>
                <span style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontFamily: 'Lora, serif', fontSize: 14.5, fontWeight: 700, color: 'var(--color-text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{f.name}</div>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 12, color: 'var(--color-text-muted)' }}>
                    <span>{n} {t('Dokumente')}</span>
                    {f.visibility !== 'community' && <Lock size={11} />}
                  </div>
                </span>
                <ChevronRight size={18} style={{ color: 'var(--color-text-muted)' }} />
              </button>
            )
          })}
          {list.map(({ d, snippet }) => <Row key={d.id} d={d} snippet={snippet} />)}
        </div>}

      {menu && (
        <AnchoredMenu anchorRect={menu.rect} onClose={() => setMenu(null)}>
          <button style={anchoredMenuItemStyle} onClick={() => { open(menu.doc); setMenu(null) }}><FileText size={14} /> {t('Öffnen')}</button>
          <button style={anchoredMenuItemStyle} onClick={() => { setInfo(menu.doc); setMenu(null) }}><Info size={14} /> {t('Details & Verlauf')}</button>
          {canManage(menu.doc) && <>
            <button style={anchoredMenuItemStyle} onClick={() => { setAccess({ type: 'document', target: menu.doc }); setMenu(null) }}><Share2 size={14} /> {t('Freigabe & Sichtbarkeit')}</button>
            <button style={anchoredMenuItemStyle} onClick={() => { setPrompt({ kind: 'rename-doc', value: menu.doc.title, target: menu.doc }); setMenu(null) }}><Pencil size={14} /> {t('Umbenennen')}</button>
            {lib.folders.length > 0 && (
              <select aria-label={t('In Ordner verschieben')} value={menu.doc.folder_id || ''} onChange={async e => { try { await lib.updateDocument(menu.doc.id, { folder_id: e.target.value || null }) } catch { showToast(t('Speichern fehlgeschlagen'), 'error') } setMenu(null) }}
                style={{ ...anchoredMenuItemStyle, border: 'none' }}>
                <option value="">{t('Kein Ordner')}</option>
                {lib.folders.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
              </select>
            )}
            <button style={{ ...anchoredMenuItemStyle, color: 'var(--color-error, #c0392b)' }} onClick={() => { remove(menu.doc); setMenu(null) }}><Trash2 size={14} /> {t('Löschen')}</button>
          </>}
        </AnchoredMenu>
      )}

      {newSheet && (
        <BodyPortal><div style={{ position: 'fixed', inset: 0, zIndex: 80, display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
          <div onClick={() => setNewSheet(false)} style={{ position: 'absolute', inset: 0, backgroundColor: 'rgba(0,0,0,0.5)' }} />
          <div style={{ position: 'relative', width: '100%', maxWidth: 480, backgroundColor: 'var(--color-bg)', borderRadius: '22px 22px 0 0', padding: '16px 16px calc(20px + env(safe-area-inset-bottom, 0px))' }}>
            <div style={{ fontFamily: 'Lora, serif', fontSize: 17, fontWeight: 700, color: 'var(--color-text)', margin: '2px 4px 12px' }}>{t('Neu erstellen')}</div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              {[
                ...Object.entries(NEW_TYPES).map(([ext, v]) => ({ key: ext, label: v.label, hint: ext === 'docx' ? t('Briefe, Protokolle, Texte') : ext === 'xlsx' ? t('Tabellen, Listen, Rechnen') : t('Folien & Präsentationen'), color: v.color, Icon: ext === 'docx' ? FileText : ext === 'xlsx' ? FileSpreadsheet : Presentation, onPick: () => setPrompt({ kind: 'office', ext, value: '' }) })),
                { key: 'text', label: t('Live-Text'), hint: t('Gemeinsam gleichzeitig schreiben'), color: '#7A5AF8', Icon: FileText, onPick: () => setPrompt({ kind: 'text', value: '' }) },
              ].map(o => (
                <button key={o.key} onClick={() => { setNewSheet(false); o.onPick() }} style={{ textAlign: 'left', display: 'flex', flexDirection: 'column', gap: 8, padding: 14, borderRadius: 16, cursor: 'pointer', border: '1px solid var(--color-border)', backgroundColor: 'var(--color-bg-secondary)' }}>
                  <span style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: o.color, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><o.Icon size={21} /></span>
                  <span style={{ fontFamily: 'Lora, serif', fontSize: 14.5, fontWeight: 700, color: 'var(--color-text)' }}>{o.label}</span>
                  <span style={{ fontSize: 12, color: 'var(--color-text-muted)', lineHeight: 1.35 }}>{o.hint}</span>
                </button>
              ))}
            </div>
          </div>
        </div></BodyPortal>
      )}

      {prompt && (
        <BodyPortal><div style={{ position: 'fixed', inset: 0, zIndex: 80, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
          <div onClick={() => setPrompt(null)} style={{ position: 'absolute', inset: 0, backgroundColor: 'rgba(0,0,0,0.5)' }} />
          <form onSubmit={e => { e.preventDefault(); submitPrompt() }} style={{ position: 'relative', width: '100%', maxWidth: 340, backgroundColor: 'var(--color-bg)', borderRadius: 18, padding: 18 }}>
            <div style={{ fontFamily: 'Lora, serif', fontSize: 16, fontWeight: 700, color: 'var(--color-text)', marginBottom: 10 }}>
              {prompt.kind === 'folder' ? t('Neuer Ordner') : prompt.kind === 'office' ? t(NEW_TYPES[prompt.ext].label) : prompt.kind === 'text' ? t('Neues Dokument') : t('Umbenennen')}
            </div>
            <input autoFocus value={prompt.value} maxLength={prompt.kind === 'folder' || prompt.kind === 'rename-folder' ? 80 : 200} onChange={e => setPrompt({ ...prompt, value: e.target.value })}
              placeholder={prompt.kind === 'folder' ? t('Ordnername') : t('Titel')}
              style={{ width: '100%', boxSizing: 'border-box', padding: '10px 12px', borderRadius: 10, border: '1px solid var(--color-border)', backgroundColor: 'var(--color-bg-secondary)', color: 'var(--color-text)', fontSize: 15, outline: 'none' }} />
            <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
              <button type="button" onClick={() => setPrompt(null)} style={{ ...action, flex: 1 }}>{t('Abbrechen')}</button>
              <button type="submit" style={{ ...action, flex: 1, backgroundColor: 'var(--color-accent)', color: '#fff', border: 'none' }}>{t('Speichern')}</button>
            </div>
          </form>
        </div></BodyPortal>
      )}

      {info && <DocumentInfoSheet doc={info} onClose={() => setInfo(null)} />}
      {access && <DocumentAccessSheet type={access.type} target={access.target} parentVisibility={lib.folders.find(f => f.id === access.target.folder_id)?.visibility || 'community'} members={members} currentUserId={user.id} onClose={() => setAccess(null)} onChanged={lib.reload} />}
      {office && (
        <BodyPortal><Suspense fallback={null}>
          <OfficeEditor doc={office} onClose={() => { setOffice(null); lib.reload() }} />
        </Suspense></BodyPortal>
      )}
      {editing && (
        <BodyPortal><Suspense fallback={null}>
          <DocumentEditor doc={editing.doc} canEdit={editing.canEdit} onClose={() => { setEditing(null); lib.reload() }} onSaved={lib.reload} />
        </Suspense></BodyPortal>
      )}
    </div>
  )
}
