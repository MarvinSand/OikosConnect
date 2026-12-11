import { useEffect, useState } from 'react'
import { Navigate, useNavigate, useParams } from 'react-router-dom'
import { BadgeCheck, BookOpen } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../hooks/useAuth'
import { rememberReturnTo } from '../lib/returnTo'
import { APP_STORE_URL, PLAY_STORE_URL } from '../lib/stores'
import { isNativeApp } from '../lib/platform'
import { learnCourseIdFromSlug } from '../lib/shareLinks'
import { findCourse } from '../lib/learn/courses'
import { isUserCourseId, dbIdOf } from '../lib/learn/userCourses'
import { useT } from '../i18n'

// Ziel der Teilen-Links /lernen/:id (offizieller Kurs oder eigenes Bibelstudium).
// Eingeloggt: direkt in den Lernbereich. Ohne Login: Vorschau (nur öffentliche
// Bibelstudien, per RPC) mit Registrieren/Anmelden + Store-Links.
export default function LearnLink() {
  const { id: slug } = useParams()
  const { user } = useAuth()
  const { t } = useT()
  const navigate = useNavigate()
  const courseId = learnCourseIdFromSlug(slug || '')
  const official = findCourse(courseId)
  const target = `/?tab=lernen&kurs=${courseId}`
  const [data, setData] = useState(() => (official
    ? { title: t(official.title), emoji: official.emoji, subtitle: t(official.subtitle), audience: t(official.audience), official: true, lessons: official.lessons.map(l => ({ title: t(l.title), teaser: t(l.teaser) })) }
    : isUserCourseId(courseId) ? undefined : null))

  useEffect(() => {
    if (user || official || !isUserCourseId(courseId)) return
    supabase.rpc('get_public_learn_preview', { p_id: dbIdOf(courseId) })
      .then(({ data: d }) => setData(d || null), () => setData(null))
  }, [courseId, official, user])

  if (user) return <Navigate to={target} replace />

  function signup() { rememberReturnTo(target); navigate('/auth?mode=register') }
  function login() { rememberReturnTo(target); navigate('/auth') }

  const card = { background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 20, padding: 18, marginTop: 16 }
  const primary = { width: '100%', padding: '14px 0', borderRadius: 14, border: 'none', background: 'var(--color-accent)', color: '#000', fontWeight: 700, fontSize: 15, cursor: 'pointer' }
  const ghost = { ...primary, background: 'var(--color-bg)', color: 'var(--color-text)', border: '1.5px solid var(--color-border)' }
  const storeBtn = { flex: 1, textAlign: 'center', padding: '10px 0', borderRadius: 12, border: '1.5px solid var(--color-border)', color: 'var(--color-text)', fontSize: 13, fontWeight: 600, textDecoration: 'none', background: 'var(--color-bg)' }
  const lessons = Array.isArray(data?.lessons) ? data.lessons : []

  return (
    <div className="bg-bg h-full overflow-y-auto">
      <div style={{ maxWidth: 520, margin: '0 auto', padding: '28px 18px 40px' }}>
        <p style={{ fontFamily: 'Lora, serif', fontWeight: 700, fontSize: 18, color: 'var(--color-text)', margin: 0 }}>Oikos Connect</p>
        <p style={{ fontSize: 13, color: 'var(--color-text-secondary)', margin: '2px 0 0' }}>{t('Jemand hat ein Bibelstudium mit dir geteilt')}</p>

        {data === undefined && <p style={{ color: 'var(--color-text-tertiary)', marginTop: 24 }}>{t('Lade…')}</p>}

        {data === null && (
          <div style={card}>
            <p style={{ margin: 0, color: 'var(--color-text-secondary)', fontSize: 14 }}>
              {t('Dieses Bibelstudium ist nicht öffentlich. Melde dich an, um es zu öffnen – falls es mit dir geteilt wurde.')}
            </p>
          </div>
        )}

        {data && (
          <div style={card}>
            <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
              <div style={{ width: 60, height: 60, borderRadius: 16, flexShrink: 0, background: 'var(--color-accent-light)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 30 }}>
                {data.emoji || '📘'}
              </div>
              <div style={{ minWidth: 0 }}>
                <p style={{ display: 'flex', alignItems: 'center', gap: 4, margin: 0, fontSize: 11, fontWeight: 700, letterSpacing: '0.4px', textTransform: 'uppercase', color: 'var(--color-text-secondary)' }}>
                  {data.official ? <><BadgeCheck size={12} /> {t('Offiziell')}</> : <><BookOpen size={12} /> {data.author_name ? t('von {name}', { name: data.author_name }) : t('Bibelstudium')}</>}
                </p>
                <h1 style={{ fontFamily: 'Lora, serif', fontSize: 22, fontWeight: 700, margin: '2px 0 0', color: 'var(--color-text)' }}>{data.title}</h1>
              </div>
            </div>
            {data.subtitle && <p style={{ fontSize: 14, lineHeight: 1.6, color: 'var(--color-text)', margin: '14px 0 0' }}>{data.subtitle}</p>}
            {lessons.length > 0 && (
              <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <p style={{ margin: 0, fontSize: 11, fontWeight: 700, letterSpacing: '0.4px', textTransform: 'uppercase', color: 'var(--color-text-secondary)' }}>{t('{n} Lektionen', { n: lessons.length })}</p>
                {lessons.slice(0, 8).map((l, i) => (
                  <div key={i} style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                    <span style={{ width: 24, height: 24, borderRadius: 12, flexShrink: 0, background: 'var(--color-bg-secondary)', color: 'var(--color-text-secondary)', fontSize: 12, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{i + 1}</span>
                    <span style={{ fontSize: 14, color: 'var(--color-text)', lineHeight: 1.4 }}>
                      <strong>{l.title}</strong>{l.teaser ? <span style={{ color: 'var(--color-text-secondary)' }}> – {l.teaser}</span> : null}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {data !== undefined && (
          <div style={{ marginTop: 20, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <button style={primary} onClick={signup}>{t('Kostenlos registrieren & loslegen')}</button>
            <button style={ghost} onClick={login}>{t('Ich habe schon ein Konto')}</button>
            <p style={{ fontSize: 12, color: 'var(--color-text-tertiary)', textAlign: 'center', margin: '2px 0 0' }}>
              {t('Nach der Anmeldung kommst du direkt zum Bibelstudium zurück.')}
            </p>
            {!isNativeApp && (
              <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
                {APP_STORE_URL && <a href={APP_STORE_URL} style={storeBtn}>App Store</a>}
                {PLAY_STORE_URL && <a href={PLAY_STORE_URL} style={storeBtn}>Google Play</a>}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
