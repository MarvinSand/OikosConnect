import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from './useAuth'
import { userTimeZone } from '../lib/prayerDays'
import { isRefreshing, useRefresh } from '../lib/pullRefresh'

const ENCOURAGEMENTS = [
  (stats) => `Du hast diesen Monat ${stats.thisMonthPrayers} Mal gebetet – jedes Gebet zählt.`,
  (stats) => `${stats.peopleCount} Menschen wissen nicht, dass du für sie betest – Gott weiß es.`,
  (stats) => `Dein längster Streak war ${stats.longestStreak} Tage – du weißt wie es geht.`,
  (stats) => `${stats.answeredCount} erhörte Gebete erinnern dich: Gott hört.`,
  () => 'Gebet verändert Dinge – und es verändert dich.',
  () => 'Jedes Gebet ist ein Akt des Vertrauens.',
  (stats) => `Du hast insgesamt ${stats.totalPrayers} Gebete gesprochen. Das ist Treue in Aktion.`,
]

function getDayOfYear() {
  const now = new Date()
  const start = new Date(now.getFullYear(), 0, 0)
  return Math.floor((now - start) / 86400000)
}

function getToday() {
  return new Date().toISOString().split('T')[0]
}

function getLastMonday() {
  const d = new Date()
  const day = d.getDay()
  const diff = day === 0 ? -6 : 1 - day
  d.setDate(d.getDate() + diff)
  d.setHours(0, 0, 0, 0)
  return d.toISOString().split('T')[0]
}

export function usePrayerStats() {
  const { user } = useAuth()
  const [stats, setStats] = useState(null)
  const [weeklyActivity, setWeeklyActivity] = useState([])
  const [categoryBreakdown, setCategoryBreakdown] = useState([])
  const [monthlyAnswered, setMonthlyAnswered] = useState([])
  const [totalPrayerTime, setTotalPrayerTime] = useState(0)
  const [weekPrayerTime, setWeekPrayerTime] = useState(0)
  const [monthPrayerTime, setMonthPrayerTime] = useState(0)
  const [peopleCount, setPeopleCount] = useState(0)
  const [answeredCount, setAnsweredCount] = useState(0)
  const [monthPrayerCount, setMonthPrayerCount] = useState(0)
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    if (!user) return
    if (!isRefreshing()) setLoading(true)

    const today = getToday()
    const sevenDaysAgo = new Date(Date.now() - 7 * 86400000).toISOString()
    const thirtyDaysAgo = new Date(Date.now() - 30 * 86400000).toISOString()
    const monday = getLastMonday()
    const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString()
    // Logs must cover both the weekly chart and the month total
    const logsSince = monthStart < sevenDaysAgo ? monthStart : sevenDaysAgo

    const [
      { data: streak },
      { data: myLogs },
      { data: sessions },
      { data: personalAnswered },
      { data: oikosAnswered },
      { data: categoryData },
      { count: peopleCnt },
    ] = await Promise.all([
      supabase.rpc('get_my_streak', { p_tz: userTimeZone() }),
      supabase.from('personal_prayer_logs').select('created_at').eq('user_id', user.id).gte('created_at', logsSince),
      supabase.from('prayer_sessions').select('duration_seconds, started_at').eq('user_id', user.id),
      supabase.from('personal_prayer_requests').select('answered_at, created_at, id').eq('owner_id', user.id).eq('is_answered', true),
      supabase.from('prayer_requests').select('answered_at, created_at, id').eq('owner_id', user.id).eq('is_answered', true),
      supabase.from('personal_prayer_requests').select('category_id, prayer_categories(name, emoji, color)').eq('owner_id', user.id).not('category_id', 'is', null),
      supabase.from('oikos_people').select('*', { count: 'exact', head: true }).eq('user_id', user.id),
    ])

    // Serie und Gesamtzahl rechnet der Server (get_my_streak, phase150)
    setStats(streak && !Array.isArray(streak) ? {
      current_streak: streak.current, longest_streak: streak.longest,
      total_prayers: streak.total_prayers, last_prayer_date: streak.last_day,
    } : null)

    // ── Weekly activity (last 7 days) ────────────────────────────
    const days = []
    const dayNames = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa']
    for (let i = 6; i >= 0; i--) {
      const d = new Date(Date.now() - i * 86400000)
      const key = d.toISOString().split('T')[0]
      const isToday = key === today
      const count = (myLogs || []).filter(l => l.created_at.split('T')[0] === key).length
      days.push({ date: key, day: dayNames[d.getDay()], count, isToday })
    }
    setWeeklyActivity(days)
    setMonthPrayerCount((myLogs || []).filter(l => l.created_at >= monthStart).length)

    // ── Prayer time ──────────────────────────────────────────────
    const allSessions = sessions || []
    const total = allSessions.reduce((s, x) => s + (x.duration_seconds || 0), 0)
    const weekSessions = allSessions.filter(x => x.started_at >= monday)
    const monthSessions = allSessions.filter(x => x.started_at >= monthStart)
    setTotalPrayerTime(total)
    setWeekPrayerTime(weekSessions.reduce((s, x) => s + (x.duration_seconds || 0), 0))
    setMonthPrayerTime(monthSessions.reduce((s, x) => s + (x.duration_seconds || 0), 0))

    // ── Category breakdown ───────────────────────────────────────
    const catMap = {}
    for (const r of (categoryData || [])) {
      if (!r.prayer_categories) continue
      const key = r.category_id
      if (!catMap[key]) {
        catMap[key] = {
          name: r.prayer_categories.name,
          emoji: r.prayer_categories.emoji,
          color: r.prayer_categories.color || '#7A9E7E',
          count: 0,
        }
      }
      catMap[key].count++
    }
    setCategoryBreakdown(Object.values(catMap).sort((a, b) => b.count - a.count))

    // ── Monthly answered ─────────────────────────────────────────
    const allAnswered = [
      ...(personalAnswered || []),
      ...(oikosAnswered || []),
    ]
    const monthMap = {}
    for (const r of allAnswered) {
      const d = new Date(r.answered_at || r.created_at)
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
      const label = d.toLocaleDateString('de-DE', { month: 'long', year: 'numeric' })
      if (!monthMap[key]) monthMap[key] = { key, label, count: 0 }
      monthMap[key].count++
    }
    const sorted = Object.values(monthMap).sort((a, b) => b.key.localeCompare(a.key)).slice(0, 6)
    setMonthlyAnswered(sorted)
    setAnsweredCount(allAnswered.length)
    setPeopleCount(peopleCnt || 0)

    setLoading(false)
  }, [user?.id])

  useEffect(() => { load() }, [load])
  useRefresh(load)

  // Derived values for encouragement card
  const statsCtx = {
    longestStreak: stats?.longest_streak || 0,
    answeredCount,
    totalPrayers: stats?.total_prayers || 0,
    peopleCount,
    thisMonthPrayers: monthPrayerCount,
  }
  const encouragementIndex = getDayOfYear() % ENCOURAGEMENTS.length
  const encouragement = ENCOURAGEMENTS[encouragementIndex](statsCtx)

  return {
    stats,
    weeklyActivity,
    categoryBreakdown,
    monthlyAnswered,
    totalPrayerTime,
    weekPrayerTime,
    monthPrayerTime,
    peopleCount,
    answeredCount,
    encouragement,
    loading,
    reload: load,
  }
}
