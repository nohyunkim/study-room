import { useCallback, useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { isNetworkError, NETWORK_MESSAGE } from '@/lib/networkError'
import { kstDayStart } from '@/lib/format'

// 학습 기록 읽기·쓰기. 권한은 study_logs의 RLS(본인만)가 판단한다.

/** DB 제약과 같은 범위 */
export const LOG_LIMITS = {
  subject: 40,
  content: 4000,
  minutes: { min: 1, max: 720 },
} as const

export type StudyLog = {
  id: string
  roomId: string | null
  /** 방에서 나갔거나 방이 지워졌으면 null */
  roomName: string | null
  subject: string
  content: string
  durationMin: number
  createdAt: string
}

export type StudyLogInput = { subject: string; content: string; durationMin: number }

const SELECT = 'id, room_id, subject, content, duration_min, created_at, room:rooms(name)'

type Row = {
  id: string
  room_id: string | null
  subject: string
  content: string
  duration_min: number
  created_at: string
  room: { name: string } | null
}

function toLog(r: Row): StudyLog {
  return {
    id: r.id,
    roomId: r.room_id,
    roomName: r.room?.name ?? null,
    subject: r.subject,
    content: r.content,
    durationMin: r.duration_min,
    createdAt: r.created_at,
  }
}

/** 입력값을 다듬고 확인한다. 문제가 있으면 화면에 보여줄 문장을 돌려준다. */
export function validateLog(input: StudyLogInput): string | null {
  const subject = input.subject.trim()
  if (subject.length < 1 || subject.length > LOG_LIMITS.subject) {
    return `과목은 1~${LOG_LIMITS.subject}자로 적어 주세요.`
  }
  const content = input.content.trim()
  if (content.length < 1) return '공부한 내용을 적어 주세요.'
  if (content.length > LOG_LIMITS.content) {
    return `내용은 ${LOG_LIMITS.content.toLocaleString()}자까지 적을 수 있어요.`
  }
  const m = input.durationMin
  if (!Number.isInteger(m) || m < LOG_LIMITS.minutes.min || m > LOG_LIMITS.minutes.max) {
    return `공부 시간은 ${LOG_LIMITS.minutes.min}~${LOG_LIMITS.minutes.max}분 사이로 적어 주세요.`
  }
  return null
}

const SAVE_FAILED = '기록을 저장하지 못했어요. 잠시 후 다시 시도해 주세요.'
const saveFailed = (error: unknown) => (isNetworkError(error) ? NETWORK_MESSAGE : SAVE_FAILED)

export async function createLog(input: StudyLogInput, roomId?: string) {
  const { error } = await supabase.from('study_logs').insert({
    room_id: roomId ?? null,
    subject: input.subject.trim(),
    content: input.content.trim(),
    duration_min: input.durationMin,
  })
  // 42501: 방에서 내보내진 뒤 그 방 이름으로 쓰려고 한 경우
  if (error?.code === '42501') return '이 방의 멤버가 아니라서 기록을 남길 수 없어요.'
  return error ? saveFailed(error) : null
}

export async function updateLog(id: string, input: StudyLogInput) {
  const { error, count } = await supabase
    .from('study_logs')
    .update(
      {
        subject: input.subject.trim(),
        content: input.content.trim(),
        duration_min: input.durationMin,
      },
      { count: 'exact' },
    )
    .eq('id', id)
  if (error) return saveFailed(error)
  return count === 0 ? '이미 지워진 기록이에요. 목록을 새로고침해 주세요.' : null
}

export async function deleteLog(id: string) {
  const { error } = await supabase.from('study_logs').delete().eq('id', id)
  if (!error) return null
  return isNetworkError(error)
    ? NETWORK_MESSAGE
    : '기록을 지우지 못했어요. 잠시 후 다시 시도해 주세요.'
}

const PAGE_SIZE = 30

/** 내 기록을 최신순으로. 30개씩 더 불러온다. */
export function useStudyLogs(userId: string | undefined) {
  const [logs, setLogs] = useState<StudyLog[]>([])
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [hasMore, setHasMore] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [version, setVersion] = useState(0)
  const reload = useCallback(() => setVersion((v) => v + 1), [])

  useEffect(() => {
    if (!userId) return
    let cancelled = false
    void supabase
      .from('study_logs')
      .select(SELECT)
      .order('created_at', { ascending: false })
      .range(0, PAGE_SIZE - 1)
      .then(({ data, error }) => {
        if (cancelled) return
        if (error) {
          setStatus('error')
          return
        }
        setLogs((data as Row[]).map(toLog))
        setHasMore(data.length === PAGE_SIZE)
        setStatus('ready')
      })
    return () => {
      cancelled = true
    }
  }, [userId, version])

  const loadMore = useCallback(async () => {
    setLoadingMore(true)
    const { data, error } = await supabase
      .from('study_logs')
      .select(SELECT)
      .order('created_at', { ascending: false })
      .range(logs.length, logs.length + PAGE_SIZE - 1)
    setLoadingMore(false)
    if (error) return '기록을 더 불러오지 못했어요.'
    const more = (data as Row[]).map(toLog)
    // 그 사이 새 기록이 생기면 같은 기록이 두 번 올 수 있어 id로 거른다.
    setLogs((prev) => [...prev, ...more.filter((m) => !prev.some((p) => p.id === m.id))])
    setHasMore(data.length === PAGE_SIZE)
    return null
  }, [logs.length])

  return { logs, status, hasMore, loadingMore, loadMore, reload }
}

/** 오늘(한국 시간) 내가 남긴 기록의 합계 */
export function useTodayStudy(userId: string | undefined) {
  const [today, setToday] = useState<{ minutes: number; count: number } | null>(null)
  const [version, setVersion] = useState(0)
  const reload = useCallback(() => setVersion((v) => v + 1), [])

  useEffect(() => {
    if (!userId) return
    let cancelled = false
    void supabase
      .from('study_logs')
      .select('duration_min')
      .gte('created_at', kstDayStart(Date.now()).toISOString())
      .then(({ data, error }) => {
        if (cancelled || error) return
        setToday({
          minutes: data.reduce((sum, r) => sum + r.duration_min, 0),
          count: data.length,
        })
      })
    return () => {
      cancelled = true
    }
  }, [userId, version])

  return { today, reload }
}
