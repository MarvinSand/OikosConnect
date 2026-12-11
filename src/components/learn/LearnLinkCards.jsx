import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { GraduationCap, ChevronRight } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { findLearnLinks } from '../../lib/shareLinks'
import { findCourse } from '../../lib/learn/courses'
import { isUserCourseId, dbIdOf } from '../../lib/learn/userCourses'
import { useT } from '../../i18n'

// Kleiner Modul-Cache für Vorschauen eigener Bibelstudien (id → Zeile | null)
const cache = new Map()
const pending = new Map()

function loadPreview(id) {
  if (cache.has(id)) return Promise.resolve(cache.get(id))
  if (pending.has(id)) return pending.get(id)
  const p = supabase.rpc('list_learn_courses', { p_scope: 'ids', p_query: null, p_limit: 1, p_offset: 0, p_ids: [dbIdOf(id)] })
    .then(({ data, error }) => {
      const row = error ? null : (data?.[0] || null)
      if (!error) cache.set(id, row)
      pending.delete(id)
      return row
    })
  pending.set(id, p)
  return p
}

function LearnLinkCard({ id, own }) {
  const { t } = useT()
  const navigate = useNavigate()
  const official = findCourse(id)
  const [row, setRow] = useState(() => (official ? null : cache.get(id)))
  useEffect(() => {
    if (official || !isUserCourseId(id)) return
    let off = false
    loadPreview(id).then(r => { if (!off) setRow(r) })
    return () => { off = true }
  }, [id, official])

  if (!official && !row) return null
  const title = official ? t(official.title) : row.title
  const emoji = official ? official.emoji : (row.emoji || '📘')
  const sub = official
    ? `${t('Offiziell')} · ${t('{n} Lektionen', { n: official.lessons.length })}`
    : `${row.author_name ? `${t('von {name}', { name: row.author_name })} · ` : ''}${row.lesson_count === 1 ? t('1 Lektion') : t('{n} Lektionen', { n: row.lesson_count })}`

  return (
    <button
      onClick={e => { e.stopPropagation(); navigate(`/?tab=lernen&kurs=${id}`) }}
      style={{
        display: 'flex', alignItems: 'center', gap: 10, width: '100%', maxWidth: 320, textAlign: 'left', marginTop: 8,
        padding: '10px 12px', borderRadius: 14, cursor: 'pointer',
        border: own ? '1px solid var(--color-bubble-own-text-muted)' : '1px solid var(--color-bg-secondary)',
        backgroundColor: own ? 'transparent' : 'var(--color-bg)',
      }}
    >
      <span style={{ fontSize: 26, lineHeight: 1, flexShrink: 0 }}>{emoji}</span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'flex', alignItems: 'center', gap: 4, fontFamily: 'Lora, serif', fontSize: 10.5, fontWeight: 700, letterSpacing: '0.4px', textTransform: 'uppercase', color: own ? 'var(--color-bubble-own-text-muted)' : 'var(--color-text-muted)' }}>
          <GraduationCap size={12} /> {t('Lernbereich')}
        </span>
        <span style={{ display: 'block', fontFamily: 'Lora, serif', fontSize: 15, fontWeight: 700, color: own ? 'var(--color-bubble-own-text)' : 'var(--color-text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{title}</span>
        <span style={{ display: 'block', fontFamily: 'Lora, serif', fontSize: 12, color: own ? 'var(--color-bubble-own-text-muted)' : 'var(--color-text-secondary)', marginTop: 1 }}>{sub}</span>
      </span>
      <ChevronRight size={16} style={{ color: own ? 'var(--color-bubble-own-text-muted)' : 'var(--color-text-tertiary)', flexShrink: 0 }} />
    </button>
  )
}

// Karten für alle Lernbereich-Links (/lernen/<id>) in einem Text – für Chat,
// Feed-Beiträge und Kommentare. own = eigene Chatblase (Farben der Blase).
export default function LearnLinkCards({ text, own = false }) {
  const ids = findLearnLinks(text).filter(id => findCourse(id) || isUserCourseId(id)).slice(0, 3)
  if (!ids.length) return null
  return <>{ids.map(id => <LearnLinkCard key={id} id={id} own={own} />)}</>
}
