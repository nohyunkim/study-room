import { useCallback, useEffect, useRef, useState } from 'react'
import type { RealtimeChannel } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'
import type { RoomMessageRow } from '@/features/chat/roomChat'
import type { TimerRowFull } from '@/features/timer/useRoomTimer'
import { STATUS_PRIORITY, type PresenceStatus, type SelectableStatus } from './status'

/** Presence로 주고받는 값. DB에는 저장하지 않는다. */
type PresencePayload = {
  user_id: string
  status: PresenceStatus
  /** 이 상태가 된 시각 (ms). 자리비움이 몇 분째인지 보여줄 때 쓴다 */
  since: number
}

export type PresenceInfo = { status: PresenceStatus; since: number }
export type Connection = 'connecting' | 'live' | 'error'

const MEMBERS_CHANGED = 'members_changed'

/**
 * 방 private 채널("room:<id>")에 들어가 내 상태를 알리고 다른 멤버의 상태를 받는다.
 * - 직접 고른 상태(집중/휴식)를 보내고, 화면을 떠나면(탭 숨김) 자리비움으로 바꾼다.
 * - 방 타이머 행이 바뀌면 onTimerChange로, 새 채팅 메시지는 onMessage로 넘긴다.
 *   같은 이름의 채널은 하나만 둘 수 있어 이 채널에 함께 붙인다.
 * - 누군가 멤버 구성을 바꾸면(입장·나가기·강퇴·방장 넘기기 등) 알림을 보내 다른 화면이 다시 불러오게 한다.
 * 채널 권한은 realtime.messages의 RLS(방 멤버만)가 확인한다.
 */
export function useRoomPresence({
  roomId,
  userId,
  enabled,
  onMembersChanged,
  onTimerChange,
  onMessage,
}: {
  roomId: string | undefined
  userId: string | undefined
  enabled: boolean
  onMembersChanged: () => void
  /** 방 타이머 행이 바뀌면 불린다. 같은 채널의 postgres_changes로 받는다 (room_timers의 RLS 적용). */
  onTimerChange?: (row: TimerRowFull) => void
  /** 방에 새 채팅 메시지가 저장되면 불린다 (room_messages INSERT, RLS 적용) */
  onMessage?: (row: RoomMessageRow) => void
}) {
  const [present, setPresent] = useState<Record<string, PresenceInfo>>({})
  const [connection, setConnection] = useState<Connection>('connecting')
  const [chosen, setChosen] = useState<SelectableStatus>('focus')
  const [hidden, setHidden] = useState(() => document.visibilityState === 'hidden')
  const channelRef = useRef<RealtimeChannel | null>(null)
  const onMembersChangedRef = useRef(onMembersChanged)
  const onTimerChangeRef = useRef(onTimerChange)
  const onMessageRef = useRef(onMessage)
  useEffect(() => {
    onMembersChangedRef.current = onMembersChanged
    onTimerChangeRef.current = onTimerChange
    onMessageRef.current = onMessage
  }, [onMembersChanged, onTimerChange, onMessage])

  const myStatus: PresenceStatus = hidden ? 'away' : chosen

  useEffect(() => {
    const onVisibility = () => setHidden(document.visibilityState === 'hidden')
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [])

  // 채널 연결: 방이나 사용자가 바뀔 때만 다시 연결한다.
  useEffect(() => {
    if (!enabled || !roomId || !userId) return
    let cancelled = false
    const channel = supabase.channel(`room:${roomId}`, {
      config: { private: true, presence: { key: userId } },
    })
    channelRef.current = channel
    const active = () => !cancelled && channelRef.current === channel

    channel
      .on('presence', { event: 'sync' }, () => {
        if (!active()) return
        const next: Record<string, PresenceInfo> = {}
        for (const [key, metas] of Object.entries(channel.presenceState<PresencePayload>())) {
          // 여러 탭으로 접속했으면 가장 적극적인 상태(집중 > 휴식 > 자리비움)를 대표로 쓴다.
          const best = [...metas].sort(
            (a, b) => STATUS_PRIORITY[a.status] - STATUS_PRIORITY[b.status],
          )[0]
          if (best) next[key] = { status: best.status, since: best.since }
        }
        setPresent(next)
      })
      .on('broadcast', { event: MEMBERS_CHANGED }, () => {
        if (active()) onMembersChangedRef.current()
      })
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'room_timers', filter: `room_id=eq.${roomId}` },
        (change) => {
          const row = change.new as TimerRowFull
          if (active() && row.room_id === roomId) onTimerChangeRef.current?.(row)
        },
      )
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'room_messages',
          filter: `room_id=eq.${roomId}`,
        },
        (change) => {
          const row = change.new as RoomMessageRow
          if (active() && row.room_id === roomId) onMessageRef.current?.(row)
        },
      )

    // private 채널은 로그인 토큰으로 권한을 확인한다.
    supabase.realtime
      .setAuth()
      .then(() => {
        if (!active()) return
        channel.subscribe((status) => {
          if (!active()) return
          if (status === 'SUBSCRIBED') setConnection('live')
          else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') setConnection('error')
          else if (status === 'CLOSED') setConnection('connecting')
        })
      })
      .catch(() => {
        if (active()) setConnection('error')
      })

    return () => {
      cancelled = true
      if (channelRef.current === channel) channelRef.current = null
      setConnection('connecting')
      setPresent({})
      supabase.removeChannel(channel)
    }
  }, [enabled, roomId, userId])

  // 내 상태가 바뀌거나 (다시) 연결되면 알린다.
  const sinceRef = useRef<{ status: PresenceStatus; since: number } | null>(null)
  useEffect(() => {
    const channel = channelRef.current
    if (connection !== 'live' || !channel || !userId) return
    if (sinceRef.current?.status !== myStatus) {
      sinceRef.current = { status: myStatus, since: Date.now() }
    }
    const payload: PresencePayload = {
      user_id: userId,
      status: myStatus,
      since: sinceRef.current.since,
    }
    void channel.track(payload)
  }, [connection, myStatus, userId])

  /** 멤버 구성을 바꾼 뒤 부른다. 같은 방의 다른 화면들이 멤버 목록을 다시 불러온다. */
  const notifyMembersChanged = useCallback(() => {
    void channelRef.current?.send({ type: 'broadcast', event: MEMBERS_CHANGED, payload: {} })
  }, [])

  return { present, connection, myStatus, chosen, setStatus: setChosen, notifyMembersChanged }
}
