import { useEffect, useState } from 'react'
import ShareSheet from '../common/ShareSheet'
import { useAuth } from '../../hooks/useAuth'
import { supabase } from '../../lib/supabase'
import { profileLink } from '../../lib/qrLinks'
import { creedDesign } from '../../lib/shareDesigns'
import { useT } from '../../i18n'

// Teilen-Fenster für ein Bekenntnis: Titel + Zeilen als Text; der Link führt (bei
// öffentlichen Bekenntnissen) zum Profil der Person.
export default function CreedShareSheet({ creed, lines: initialLines, onClose }) {
  const { t } = useT()
  const { user } = useAuth()
  const [lines, setLines] = useState(initialLines || null)

  useEffect(() => {
    if (lines) return
    let stop = false
    supabase.from('creed_lines').select('order_index, body, bible_reference').eq('creed_id', creed.id).order('order_index')
      .then(({ data }) => { if (!stop) setLines(data || []) })
    return () => { stop = true }
  }, [creed.id])

  if (!lines) return null

  const body = lines.map(l => {
    const txt = (l.body || '').trim()
    if (!l.bible_reference && txt.startsWith('§')) return `\n${txt.replace(/^§\s*/, '')}`
    return `• ${txt}${l.bible_reference ? ` (${l.bible_reference})` : ''}`
  }).join('\n').trim()
  const text = `📜 ${creed.title}${body ? `\n\n${body}` : ''}`.slice(0, 1800)
  const isPublic = creed.visibility ? creed.visibility === 'public' : true
  const url = isPublic ? profileLink(creed.user_id || user?.id) : undefined
  const author = creed.profiles?.full_name || creed.profiles?.username

  return (
    <ShareSheet
      heading={t('Bekenntnis teilen')}
      preview={{ title: creed.title, subtitle: author || t('{n} Zeilen', { n: lines.length }), emoji: '📜' }}
      url={url}
      text={text}
      design={isPublic || creed.user_id === user?.id ? creedDesign(creed, lines, url) : undefined}
      onClose={onClose}
    />
  )
}
