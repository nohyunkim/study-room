import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '@/lib/supabase'
import type { Database } from '@/types/database'
import { roomErrorMessage } from '@/features/rooms/roomErrors'
import { clockOffset, timerFromRow, type TimerPhase, type TimerState } from './timerMath'

export type TimerRowFull = Database['public']['Tables']['room_timers']['Row']

/**
 * 방 공유 타이머.
 * - 입장할 때 행을 한 번 읽고, 이후 변경은 방 채널의 postgres_changes로 받는다 (applyRow).
 * - server_now()로 내 시계와 서버 시계의 차이(offset)를 구해 남은 시간 계산에 쓴다.
 * - 조작은 방장만 RPC로 한다. 서버가 돌려준 행을 바로 반영해 내 화면은 실시간 알림을 기다리지 않는다.
 */
export function useRoomTimer(roomId: string | undefined, enabled: boolean) {
  const [timer, setTimer] = useState<TimerState | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [offset, setOffset] = useState(0)
  // 늦게 도착한 옛 변경이 새 상태를 덮지 않게 마지막 updated_at을 기억한다.
  const lastUpdatedRef = useRef(0)

  const applyRow = useCallback(
    (row: TimerRowFull) => {
      if (row.room_id !== roomId) return
      const updated = Date.parse(row.updated_at)
      if (updated < lastUpdatedRef.current) return
      lastUpdatedRef.current = updated
      setTimer(timerFromRow(row))
      setLoadError(false)
    },
    [roomId],
  )

  // 채널이 다시 연결됐을 때처럼 놓친 변경이 있을 수 있으면 reload로 행을 다시 읽는다.
  const [version, setVersion] = useState(0)
  const reload = useCallback(() => setVersion((v) => v + 1), [])

  useEffect(() => {
    if (!enabled || !roomId) return
    let cancelled = false
    void supabase
      .from('room_timers')
      .select('*')
      .eq('room_id', roomId)
      .maybeSingle()
      .then(({ data, error }) => {
        if (cancelled) return
        if (error || !data) setLoadError(true)
        else applyRow(data)
      })
    return () => {
      cancelled = true
    }
  }, [enabled, roomId, version, applyRow])

  // 방에 들어올 때 한 번 시계 차이를 잰다.
  useEffect(() => {
    if (!enabled || !roomId) return
    let cancelled = false
    void measureOffset().then((ms) => {
      if (!cancelled && ms !== null) setOffset(ms)
    })
    return () => {
      cancelled = true
      // 다른 방으로 옮기면 이전 방 타이머를 보여주지 않는다.
      lastUpdatedRef.current = 0
      setTimer(null)
    }
  }, [enabled, roomId])

  /** RPC를 부르고 돌려받은 행을 반영한다. 실패하면 화면에 보여줄 문장을 돌려준다. */
  const run = useCallback(
    async (call: PromiseLike<{ data: TimerRowFull | null; error: unknown }>) => {
      const { data, error } = await call
      if (error) return roomErrorMessage(error as { message?: string; code?: string })
      if (data) applyRow(data)
      return null
    },
    [applyRow],
  )

  const actions = {
    start: () => run(supabase.rpc('timer_start', { p_room_id: roomId! })),
    pause: () => run(supabase.rpc('timer_pause', { p_room_id: roomId! })),
    reset: () => run(supabase.rpc('timer_reset', { p_room_id: roomId! })),
    setPhase: (phase: TimerPhase) =>
      run(supabase.rpc('timer_set_phase', { p_room_id: roomId!, p_phase: phase })),
    configure: (focusMin: number, breakMin: number) =>
      run(
        supabase.rpc('timer_configure', {
          p_room_id: roomId!,
          p_focus_min: focusMin,
          p_break_min: breakMin,
        }),
      ),
  }

  return { timer, loadError, offset, reload, applyRow, actions }
}

export type RoomTimerActions = ReturnType<typeof useRoomTimer>['actions']

/**
 * server_now()를 세 번 불러 왕복이 가장 짧았던 값으로 시계 차이를 구한다.
 * 왕복이 짧을수록 "요청 중간 시점 = 서버 시각"이라는 가정이 정확하다.
 */
async function measureOffset(): Promise<number | null> {
  let best: { rtt: number; offset: number } | null = null
  for (let i = 0; i < 3; i++) {
    const sent = Date.now()
    const { data, error } = await supabase.rpc('server_now')
    const received = Date.now()
    if (error || !data) continue
    const rtt = received - sent
    if (!best || rtt < best.rtt) {
      best = { rtt, offset: clockOffset(Date.parse(data), sent, received) }
    }
  }
  return best?.offset ?? null
}
