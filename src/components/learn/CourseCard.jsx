import { ChevronRight, Globe, Users, Heart, Lock, UserCheck, BadgeCheck } from 'lucide-react'
import { useT } from '../../i18n'

const font = 'Lora, serif'

export function VisibilityBadge({ course }) {
  const { t } = useT()
  if (!course.userMade) {
    return <Badge icon={BadgeCheck} accent>{t('Offiziell')}</Badge>
  }
  const v = course.visibility
  if (v === 'public') return <Badge icon={Globe}>{t('Öffentlich')}</Badge>
  if (v === 'community') return <Badge icon={Users}>{course.community_name || course.communityName || t('Community')}</Badge>
  if (v === 'siblings') return <Badge icon={Heart}>{t('Geschwister')}</Badge>
  if (v === 'specific') return <Badge icon={UserCheck}>{t('Ausgewählte')}</Badge>
  return <Badge icon={Lock}>{t('Nur für dich')}</Badge>
}

function Badge({ icon: Icon, accent, children }) {
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: 4, padding: '3px 8px', borderRadius: 10, maxWidth: 160,
      fontFamily: font, fontSize: 11, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
      backgroundColor: accent ? 'var(--color-accent-light)' : 'var(--color-bg)',
      color: accent ? 'var(--color-accent-dark, var(--color-accent))' : 'var(--color-text-secondary)',
    }}>
      <Icon size={11} strokeWidth={2.5} style={{ flexShrink: 0 }} />
      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{children}</span>
    </span>
  )
}

// Listeneintrag für eigene/geteilte Bibelstudien (Zeile aus list_learn_courses
// oder ein voll geladener Kurs).
export default function CourseCard({ course, done = 0, onOpen }) {
  const { t } = useT()
  const count = course.lesson_count ?? course.lessons?.length ?? 0
  const author = course.author_name || course.authorName
  const avatar = course.author_avatar || course.authorAvatar
  return (
    <button
      onClick={() => onOpen(course.id)}
      style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%', textAlign: 'left', padding: 14, borderRadius: 18, cursor: 'pointer', border: '1px solid var(--color-bg-secondary)', backgroundColor: 'var(--color-bg-secondary)' }}
    >
      <span style={{ fontSize: 28, lineHeight: 1, flexShrink: 0 }}>{course.emoji || '📘'}</span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontFamily: font, fontSize: 16, fontWeight: 700, color: 'var(--color-text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t(course.title)}</span>
        {course.subtitle && (
          <span style={{ display: 'block', fontFamily: font, fontSize: 13, color: 'var(--color-text-secondary)', marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t(course.subtitle)}</span>
        )}
        <span style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginTop: 7 }}>
          <VisibilityBadge course={course} />
          {course.userMade && author && (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontFamily: font, fontSize: 12, color: 'var(--color-text-muted)', minWidth: 0 }}>
              {avatar
                ? <img src={avatar} alt="" style={{ width: 16, height: 16, borderRadius: 8, objectFit: 'cover' }} />
                : null}
              {author}
            </span>
          )}
          <span style={{ fontFamily: font, fontSize: 12, color: 'var(--color-text-muted)' }}>
            · {done > 0 ? t('{n} von {m} Lektionen', { n: done, m: count }) : count === 1 ? t('1 Lektion') : t('{n} Lektionen', { n: count })}
          </span>
        </span>
      </span>
      <ChevronRight size={18} style={{ color: 'var(--color-text-tertiary)', flexShrink: 0 }} />
    </button>
  )
}
