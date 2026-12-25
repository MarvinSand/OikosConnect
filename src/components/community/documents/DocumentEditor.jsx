import { useEffect, useMemo, useRef, useState } from 'react'
import * as Y from 'yjs'
import { useEditor, EditorContent } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import Collaboration from '@tiptap/extension-collaboration'
import { X, Bold, Italic, Heading1, Heading2, List, ListOrdered, Quote, Undo2, Redo2 } from 'lucide-react'
import { supabase } from '../../../lib/supabase'
import { connectYSupabase, b64enc, b64dec } from '../../../lib/yjsSupabase'
import { useToast } from '../../../context/ToastContext'
import { useT } from '../../../i18n'

// Textdokument: TipTap + Yjs. Zustand in community_documents.ydoc_b64, Live-Abgleich per Realtime-Broadcast.
// Beim Speichern wird der reine Text für die Volltextsuche mitgeschrieben.
export default function DocumentEditor({ doc, canEdit, onClose, onSaved }) {
  const { t } = useT()
  const { showToast } = useToast()
  const ydoc = useMemo(() => new Y.Doc(), [doc.id])
  const [ready, setReady] = useState(false)
  const [title, setTitle] = useState(doc.title)
  const [saveState, setSaveState] = useState('saved')
  const saveTimer = useRef(null)
  const editorRef = useRef(null)

  const editor = useEditor({
    extensions: [StarterKit.configure({ undoRedo: false }), Collaboration.configure({ document: ydoc })],
    editable: canEdit,
    editorProps: { attributes: { class: 'doc-prose', 'aria-label': doc.title } },
  }, [ydoc, canEdit])
  editorRef.current = editor

  async function persist() {
    const ed = editorRef.current
    if (!ed || !canEdit) return
    setSaveState('saving')
    const { error } = await supabase.from('community_documents').update({
      ydoc_b64: b64enc(Y.encodeStateAsUpdate(ydoc)),
      search_text: ed.getText({ blockSeparator: '\n' }).slice(0, 300000) || null,
      extract_status: 'done',
    }).eq('id', doc.id)
    setSaveState(error ? 'error' : 'saved')
    if (!error) onSaved?.()
  }

  useEffect(() => {
    let off = null
    let cancelled = false
    ;(async () => {
      const { data } = await supabase.from('community_documents').select('ydoc_b64').eq('id', doc.id).maybeSingle()
      if (cancelled) return
      if (data?.ydoc_b64) Y.applyUpdate(ydoc, b64dec(data.ydoc_b64), 'remote')
      setReady(true)
      off = connectYSupabase({ docId: doc.id, ydoc, canEdit })
    })()
    const onUpdate = (_u, origin) => {
      if (!canEdit || origin === 'remote') return
      setSaveState('dirty')
      clearTimeout(saveTimer.current)
      saveTimer.current = setTimeout(persist, 2500)
    }
    ydoc.on('update', onUpdate)
    return () => {
      cancelled = true
      ydoc.off('update', onUpdate)
      off?.()
      if (saveTimer.current) { clearTimeout(saveTimer.current); persist() }
    }
  }, [ydoc, canEdit]) // eslint-disable-line react-hooks/exhaustive-deps

  async function saveTitle() {
    const next = title.trim()
    if (!canEdit || !next || next === doc.title) { setTitle(doc.title); return }
    const { error } = await supabase.from('community_documents').update({ title: next.slice(0, 200) }).eq('id', doc.id)
    if (error) showToast(t('Speichern fehlgeschlagen'), 'error'); else onSaved?.()
  }

  const Btn = ({ onClick, active, label, children }) => (
    <button type="button" aria-label={label} onMouseDown={e => e.preventDefault()} onClick={onClick}
      style={{ width: 34, height: 34, borderRadius: 9, border: 'none', cursor: 'pointer', flexShrink: 0,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        backgroundColor: active ? 'var(--color-accent-light)' : 'transparent',
        color: active ? 'var(--color-accent-dark)' : 'var(--color-text-secondary)' }}>{children}</button>
  )
  const run = fn => () => fn(editor.chain().focus()).run()

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 70, backgroundColor: 'var(--color-bg)', display: 'flex', flexDirection: 'column',
      paddingTop: 'env(safe-area-inset-top, 0px)', maxWidth: 672, margin: '0 auto' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 12px', borderBottom: '1px solid var(--color-border)' }}>
        <button onClick={onClose} aria-label={t('Schließen')} style={{ border: 'none', background: 'none', cursor: 'pointer', padding: 6, color: 'var(--color-text)' }}><X size={20} /></button>
        <input value={title} onChange={e => setTitle(e.target.value)} onBlur={saveTitle} readOnly={!canEdit} maxLength={200}
          style={{ flex: 1, minWidth: 0, border: 'none', outline: 'none', background: 'transparent', fontFamily: 'var(--font-ui)', fontSize: 17, fontWeight: 700, color: 'var(--color-text)' }} />
        <span style={{ fontSize: 11.5, color: saveState === 'error' ? 'var(--color-error, #c0392b)' : 'var(--color-text-muted)', whiteSpace: 'nowrap' }}>
          {!canEdit ? t('Nur lesen') : saveState === 'saved' ? t('Gespeichert') : saveState === 'error' ? t('Fehler beim Speichern') : t('Speichert …')}
        </span>
      </div>
      {canEdit && editor && (
        <div style={{ display: 'flex', gap: 2, padding: '6px 10px', overflowX: 'auto', borderBottom: '1px solid var(--color-border)' }} data-no-swipe-back>
          <Btn label={t('Fett')} active={editor.isActive('bold')} onClick={run(c => c.toggleBold())}><Bold size={17} /></Btn>
          <Btn label={t('Kursiv')} active={editor.isActive('italic')} onClick={run(c => c.toggleItalic())}><Italic size={17} /></Btn>
          <Btn label={t('Überschrift 1')} active={editor.isActive('heading', { level: 1 })} onClick={run(c => c.toggleHeading({ level: 1 }))}><Heading1 size={18} /></Btn>
          <Btn label={t('Überschrift 2')} active={editor.isActive('heading', { level: 2 })} onClick={run(c => c.toggleHeading({ level: 2 }))}><Heading2 size={18} /></Btn>
          <Btn label={t('Liste')} active={editor.isActive('bulletList')} onClick={run(c => c.toggleBulletList())}><List size={18} /></Btn>
          <Btn label={t('Nummerierte Liste')} active={editor.isActive('orderedList')} onClick={run(c => c.toggleOrderedList())}><ListOrdered size={18} /></Btn>
          <Btn label={t('Zitat')} active={editor.isActive('blockquote')} onClick={run(c => c.toggleBlockquote())}><Quote size={17} /></Btn>
          <span style={{ flex: 1 }} />
          <Btn label={t('Rückgängig')} onClick={run(c => c.undo())}><Undo2 size={17} /></Btn>
          <Btn label={t('Wiederholen')} onClick={run(c => c.redo())}><Redo2 size={17} /></Btn>
        </div>
      )}
      <div style={{ flex: 1, overflowY: 'auto', padding: '14px 18px calc(24px + env(safe-area-inset-bottom, 0px))' }}>
        {ready && editor ? <EditorContent editor={editor} /> : <div style={{ height: 80, borderRadius: 12, backgroundColor: 'var(--color-bg-secondary)' }} />}
      </div>
    </div>
  )
}
