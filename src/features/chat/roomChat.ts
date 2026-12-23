import { useCallback, useEffect, useState } from 'react'
import { roomErrorMessage } from '@/features/rooms/roomErrors'
import { supabase } from '@/lib/supabase'
import type { Database } from '@/types/database'

// 방 채팅: 읽기는 room_messages(RLS: 방 멤버만), 쓰기는 send_room_message RPC로만 한다.
// 새 메시지는 방 채널의 postgres_changes(useRoomPresence의 onMessage)로 받는다.

export type RoomMessageRow = Database['public']['Tables']['room_messages']['Row']

export const MESSAGE_MAX = 300
/** 처음 들어왔을 때 불러오는 최근 메시지 수 */
const PAGE = 50

type State = { status: 'loading' | 'ready' | 'error'; messages: RoomMessageRow[] }

/** 방의 최근 메시지. 실시간으로 받은 메시지는 receive로 더한다 (같은 id는 한 번만). */
export function useRoomMessages(roomId: string | undefined, enabled: boolean) {
  const [state, setState] = useState<State>({ status: 'loading', messages: [] })
  const [version, setVersion] = useState(0)
  const reload = useCallback(() => setVersion((v) => v + 1), [])

  useEffect(() => {
    if (!enabled || !roomId) return
    let cancelled = false
    void supabase
      .from('room_messages')
      .select('id, room_id, user_id, nickname, body, created_at')
      .eq('room_id', roomId)
      .order('id', { ascending: false })
      .limit(PAGE)
      .then(({ data, error }) => {
        if (cancelled) return
        if (error || !data) setState((s) => ({ status: 'error', messages: s.messages }))
        // 다시 불러오는 사이 실시간으로 받은 메시지도 잃지 않게 합친다.
        else
          setState((s) => ({
            status: 'ready',
            messages: mergeRoomMessages(roomId, s.messages, data),
          }))
      })
    return () => {
      cancelled = true
    }
  }, [roomId, enabled, version])

  const receive = useCallback(
    (row: RoomMessageRow) => {
      if (!enabled || !roomId || row.room_id !== roomId) return
      setState((s) => ({ ...s, messages: mergeRoomMessages(roomId, s.messages, [row]) }))
    },
    [enabled, roomId],
  )

  return { ...state, reload, receive }
}

/** 현재 방의 메시지만 id 순으로 합친다. 화면에는 최근 PAGE*2개까지만 둔다. */
export function mergeRoomMessages(
  roomId: string,
  current: RoomMessageRow[],
  incoming: RoomMessageRow[],
) {
  const byId = new Map(current.filter((m) => m.room_id === roomId).map((m) => [m.id, m]))
  for (const m of incoming) if (m.room_id === roomId) byId.set(m.id, m)
  return [...byId.values()].sort((a, b) => a.id - b.id).slice(-PAGE * 2)
}

/** 보내기. 성공하면 저장된 메시지, 실패하면 화면에 보여줄 문장 */
export async function sendRoomMessage(
  roomId: string,
  body: string,
): Promise<{ ok: true; message: RoomMessageRow } | { ok: false; error: string }> {
  const { data, error } = await supabase.rpc('send_room_message', {
    p_room_id: roomId,
    p_body: body,
  })
  if (error || !data) return { ok: false, error: roomErrorMessage(error) }
  return { ok: true, message: data }
}
