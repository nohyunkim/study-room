import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { kstDateKey } from '@/lib/format'
import { mergePage } from './logPage'
import type { StudyLog } from './studyLogs'

export type LogPeriod = 'all' | 'today' | '7days' | '30days' | 'month' | 'custom'
export type LogSort = 'newest' | 'oldest' | 'longest' | 'shortest'
export type LogFlag = 'all' | 'yes' | 'no'
export type LogFilters = {
  query: string
  period: LogPeriod
  start: string
  end: string
  subject: string
  quiz: LogFlag
  plan: LogFlag
  sort: LogSort
}
export const EMPTY_FILTERS: LogFilters = {
  query: '',
  period: 'all',
  start: '',
  end: '',
  subject: '',
  quiz: 'all',
  plan: 'all',
  sort: 'newest',
}
export const PAGE_SIZE = 30
export const EXPORT_PAGE_SIZE = 100
export const EXPORT_MAX = 5000

export type ManagedLog = StudyLog & { planTitle: string | null; hasQuiz: boolean }
type SearchRow = {
  id: string
  room_id: string | null
  plan_id: string | null
  subject: string
  content: string
  duration_min: number
  created_at: string
  room_name: string | null
  plan_title: string | null
  has_quiz: boolean
}
export type LogCursor = { id: string; createdAt: string; durationMin: number }
type SearchPage = {
  rows: ManagedLog[]
  count: number
  minutes: number
  hasMore: boolean
  cursor: LogCursor | null
}

export function normalizeQuery(value: string) {
  return value.trim().slice(0, 100)
}
export function dateRange(
  filters: LogFilters,
  now = Date.now(),
): { start: string | null; end: string | null } {
  const today = kstDateKey(now)
  if (filters.period === 'all') return { start: null, end: null }
  if (filters.period === 'custom') {
    const valid = (v: string) =>
      /^\d{4}-\d{2}-\d{2}$/.test(v) &&
      v >= '2000-01-01' &&
      v <= '2100-12-31' &&
      !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) &&
      new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v
    if (!valid(filters.start) || !valid(filters.end) || filters.start > filters.end)
      throw new Error('시작일과 종료일을 확인해 주세요.')
    return { start: filters.start, end: filters.end }
  }
  if (filters.period === 'today') return { start: today, end: today }
  if (filters.period === 'month') return { start: `${today.slice(0, 7)}-01`, end: today }
  if (filters.period === '7days' || filters.period === '30days') {
    const days = filters.period === '7days' ? 6 : 29
    return { start: kstDateKey(now - days * 86_400_000), end: today }
  }
  throw new Error('지원하지 않는 기간입니다.')
}

export function validateFilters(f: LogFilters): string | null {
  if (
    f.query.trim().length > 100 ||
    f.subject.length > 40 ||
    !['all', 'yes', 'no'].includes(f.quiz) ||
    !['all', 'yes', 'no'].includes(f.plan) ||
    !['newest', 'oldest', 'longest', 'shortest'].includes(f.sort)
  )
    return '검색 조건을 확인해 주세요.'
  try {
    dateRange(f)
  } catch (error) {
    return (error as Error).message
  }
  return null
}

function toLog(row: SearchRow): ManagedLog {
  return {
    id: row.id,
    roomId: row.room_id,
    planId: row.plan_id,
    roomName: row.room_name,
    subject: row.subject,
    content: row.content,
    durationMin: row.duration_min,
    createdAt: row.created_at,
    planTitle: row.plan_title,
    hasQuiz: row.has_quiz,
  }
}

export async function searchLogs(
  filters: LogFilters,
  cursor: LogCursor | null = null,
  limit = PAGE_SIZE,
): Promise<SearchPage> {
  const problem = validateFilters(filters)
  if (problem) throw new Error(problem)
  if (!Number.isInteger(limit) || limit < 1 || limit > 100)
    throw new Error('잘못된 페이지 크기입니다.')
  const range = dateRange(filters)
  const { data, error } = await supabase.rpc('study_log_search', {
    p_query: normalizeQuery(filters.query),
    p_start: range.start,
    p_end: range.end,
    p_subject: filters.subject || null,
    p_quiz: filters.quiz,
    p_plan: filters.plan,
    p_sort: filters.sort,
    p_cursor_at: cursor && ['newest', 'oldest'].includes(filters.sort) ? cursor.createdAt : null,
    p_cursor_minutes:
      cursor && ['longest', 'shortest'].includes(filters.sort) ? cursor.durationMin : null,
    p_cursor_id: cursor?.id ?? null,
    p_limit: limit,
  })
  if (error) throw new Error('학습 기록을 불러오지 못했습니다.')
  const result = data as { rows?: SearchRow[]; count?: number; minutes?: number } | null
  if (
    !result ||
    !Array.isArray(result.rows) ||
    !Number.isSafeInteger(Number(result.count)) ||
    !Number.isSafeInteger(Number(result.minutes))
  )
    throw new Error('학습 기록 응답을 확인할 수 없습니다.')
  const rows = result.rows.slice(0, limit).map(toLog)
  const last = rows.at(-1)
  return {
    rows,
    count: Number(result.count),
    minutes: Number(result.minutes),
    hasMore: result.rows.length > limit,
    cursor: last ? { id: last.id, createdAt: last.createdAt, durationMin: last.durationMin } : null,
  }
}

export function useManagedLogs(userId: string | undefined, filters: LogFilters) {
  const [version, setVersion] = useState(0)
  const [state, setState] = useState<{
    requestKey?: string
    owner?: string
    rows: ManagedLog[]
    count: number | null
    minutes: number | null
    status: 'loading' | 'ready' | 'error'
    hasMore: boolean
  }>({ rows: [], count: null, minutes: null, status: 'loading', hasMore: false })
  const [loadingMore, setLoadingMore] = useState(false)
  const cursor = useRef<LogCursor | null>(null)
  const generation = useRef(0)
  const busy = useRef(false)
  const key = JSON.stringify(filters)
  const requestKey = `${userId ?? ''}:${key}:${version}`
  const reload = useCallback(() => setVersion((v) => v + 1), [])
  useEffect(() => {
    const request = ++generation.current
    cursor.current = null
    busy.current = false
    setLoadingMore(false)
    setState({
      requestKey,
      owner: userId,
      rows: [],
      count: null,
      minutes: null,
      status: 'loading',
      hasMore: false,
    })
    if (!userId) return
    void searchLogs(filters)
      .then((page) => {
        if (generation.current !== request) return
        cursor.current = page.cursor
        setState({
          requestKey,
          owner: userId,
          rows: page.rows,
          count: page.count,
          minutes: page.minutes,
          status: 'ready',
          hasMore: page.hasMore,
        })
      })
      .catch(() => {
        if (generation.current === request)
          setState({
            requestKey,
            owner: userId,
            rows: [],
            count: null,
            minutes: null,
            status: 'error',
            hasMore: false,
          })
      })
    // key captures a complete, immutable search request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, key, version])
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') reload()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [reload])
  const loadMore = useCallback(async () => {
    if (
      busy.current ||
      state.owner !== userId ||
      state.requestKey !== requestKey ||
      state.status !== 'ready' ||
      !state.hasMore ||
      !cursor.current
    )
      return null
    busy.current = true
    setLoadingMore(true)
    const request = generation.current
    try {
      const page = await searchLogs(filters, cursor.current)
      if (generation.current !== request) return null
      cursor.current = page.cursor
      setState((prev) => ({
        ...prev,
        rows: mergePage(prev.rows, page.rows),
        count: page.count,
        minutes: page.minutes,
        hasMore: page.hasMore,
      }))
      return null
    } catch {
      return '다음 기록을 불러오지 못했습니다.'
    } finally {
      if (generation.current === request) {
        busy.current = false
        setLoadingMore(false)
      }
    }
  }, [filters, requestKey, state, userId])
  const visible =
    state.owner === userId && state.requestKey === requestKey
      ? state
      : { rows: [], count: null, minutes: null, status: 'loading' as const, hasMore: false }
  return {
    logs: visible.rows,
    count: visible.count,
    minutes: visible.minutes,
    status: visible.status,
    hasMore: visible.hasMore,
    loadingMore,
    loadMore,
    reload,
  }
}

export function csvCell(value: string | number | boolean | null): string {
  let text = String(value ?? '')
    .replace(/^[\u0000-\u001f\u007f]+/, '')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
  if (/^[\s]*[=+\-@]/u.test(text)) text = `'${text}`
  return `"${text.replaceAll('"', '""')}"`
}
export function csvContent(rows: ManagedLog[]): string {
  const head = [
    '학습 날짜',
    '과목',
    '학습 기록 내용',
    '학습 시간(분)',
    '연결된 학습 계획',
    'AI 퀴즈 생성 여부',
  ]
  return (
    '\uFEFF' +
    [
      head,
      ...rows.map((row) => [
        kstDateKey(Date.parse(row.createdAt)),
        row.subject,
        row.content,
        row.durationMin,
        row.planTitle,
        row.hasQuiz ? '예' : '아니요',
      ]),
    ]
      .map((cells) => cells.map(csvCell).join(','))
      .join('\r\n') +
    '\r\n'
  )
}
export async function collectExport(
  filters: LogFilters,
  signal?: AbortSignal,
  onProgress?: (count: number) => void,
): Promise<ManagedLog[]> {
  const rows: ManagedLog[] = []
  const ids = new Set<string>()
  let cursor: LogCursor | null = null
  let expected: number | null = null
  for (;;) {
    if (signal?.aborted) throw new Error('다운로드가 취소되었습니다.')
    const page = await searchLogs(filters, cursor, EXPORT_PAGE_SIZE)
    if (signal?.aborted) throw new Error('다운로드가 취소되었습니다.')
    if (expected === null) expected = page.count
    if (page.count !== expected)
      throw new Error('다운로드 중 기록이 변경되었습니다. 다시 시도해 주세요.')
    if (expected > EXPORT_MAX)
      throw new Error(
        `한 번에 최대 ${EXPORT_MAX.toLocaleString()}개까지 내보낼 수 있습니다. 필터로 범위를 좁혀 주세요.`,
      )
    for (const row of page.rows) {
      if (ids.has(row.id)) throw new Error('다운로드 중 기록이 변경되었습니다. 다시 시도해 주세요.')
      ids.add(row.id)
      rows.push(row)
    }
    onProgress?.(rows.length)
    if (!page.hasMore) break
    if (!page.cursor || rows.length >= EXPORT_MAX)
      throw new Error('다운로드 결과가 완전하지 않습니다.')
    cursor = page.cursor
  }
  if (rows.length !== expected)
    throw new Error('다운로드 중 기록이 변경되었습니다. 다시 시도해 주세요.')
  return rows
}
export function downloadCsv(rows: ManagedLog[], scope: 'filtered' | 'all') {
  const blob = new Blob([csvContent(rows)], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `studyroom-logs-${scope}-${kstDateKey(Date.now())}.csv`
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
