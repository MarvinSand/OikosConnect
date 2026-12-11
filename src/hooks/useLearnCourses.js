import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../lib/supabase'
import { readCache, writeCache } from '../lib/swrCache'
import { useAuth } from './useAuth'
import { courseFromRow, courseIdOf, dbIdOf, lessonsForDb } from '../lib/learn/userCourses'

const FULL = 'id, author_id, title, emoji, subtitle, audience, lessons, visibility, community_id, shared_user_ids, updated_at, author:profiles!learn_courses_author_id_fkey(full_name, username, avatar_url)'

// Modul-Cache geladener Kurse (vollständig, mit Lektionen): { 'u-<uuid>': course }
const store = { courses: {}, listeners: new Set() }
const emit = () => store.listeners.forEach(fn => fn())
function put(rows) {
  for (const r of rows) {
    const c = courseFromRow(r)
    if (c) store.courses[c.id] = { ...store.courses[c.id], ...c }
  }
  emit()
}

// Kurse mit Lektionen laden (für Player/Kursansicht). ids = ['u-…']
export function useUserCourses(ids) {
  const [, force] = useState(0)
  const key = [...new Set(ids || [])].filter(Boolean).sort().join(',')
  useEffect(() => {
    const fn = () => force(n => n + 1)
    store.listeners.add(fn)
    return () => store.listeners.delete(fn)
  }, [])
  useEffect(() => {
    if (!key) return
    const missing = key.split(',').filter(id => !store.courses[id]?.lessons)
    if (!missing.length) return
    supabase.from('learn_courses').select(FULL).in('id', missing.map(dbIdOf)).then(({ data }) => {
      if (data) put(data)
      // Gelöscht/nicht mehr sichtbar → leer markieren, damit nicht endlos nachgeladen wird
      for (const id of missing) if (!store.courses[id]) store.courses[id] = { id, missing: true }
      emit()
    })
  }, [key])
  return store.courses
}

export async function reloadUserCourse(id) {
  const { data } = await supabase.from('learn_courses').select(FULL).eq('id', dbIdOf(id)).maybeSingle()
  if (data) put([data])
  return data ? store.courses[id] : null
}

// Listen (Karten ohne Lektionen): scope 'mine' | 'discover' | 'community' | 'shared'
export function useLearnCourseList(scope, query = '') {
  const { user } = useAuth()
  const cacheKey = `learn:list:${scope}`
  const [items, setItems] = useState(() => (query ? undefined : readCache(user?.id, cacheKey)))
  const [loading, setLoading] = useState(items === undefined)

  const load = useCallback(async () => {
    if (!user) return
    const { data, error } = await supabase.rpc('list_learn_courses', { p_scope: scope, p_query: query || null, p_limit: 50, p_offset: 0 })
    setLoading(false)
    if (error) return
    const list = (data || []).map(r => ({ ...r, id: courseIdOf(r.id), dbId: r.id, userMade: true }))
    setItems(list)
    if (!query) writeCache(user.id, cacheKey, list)
  }, [user?.id, scope, query]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const tm = setTimeout(load, query ? 300 : 0)
    return () => clearTimeout(tm)
  }, [load, query])

  return { items: items || [], loading: loading && !items, reload: load }
}

// Speichern (neu oder Update). course: { dbId?, title, emoji, subtitle, audience, lessons, visibility, communityId, sharedUserIds }
export async function saveUserCourse(userId, course) {
  const row = {
    title: course.title.trim().slice(0, 120),
    emoji: course.emoji || '📘',
    subtitle: course.subtitle?.trim() || null,
    audience: course.audience?.trim() || null,
    lessons: lessonsForDb(course.lessons),
    visibility: course.visibility || 'private',
    community_id: course.visibility === 'community' ? course.communityId || null : null,
    shared_user_ids: course.visibility === 'specific' ? course.sharedUserIds || [] : [],
    updated_at: new Date().toISOString(),
  }
  const q = course.dbId
    ? supabase.from('learn_courses').update(row).eq('id', course.dbId)
    : supabase.from('learn_courses').insert({ ...row, author_id: userId })
  const { data, error } = await q.select(FULL).single()
  if (error) return { error: error.message }
  put([data])
  return { course: store.courses[courseIdOf(data.id)] }
}

export async function deleteUserCourse(dbId) {
  const { error } = await supabase.from('learn_courses').delete().eq('id', dbId)
  if (!error) { delete store.courses[courseIdOf(dbId)]; emit() }
  return !error
}
