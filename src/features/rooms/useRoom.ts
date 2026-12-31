import { useCallback, useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'

export type RoomMember = {
  userId: string
  nickname: string
  role: 'owner' | 'member'
  joinedAt: string
}

export type RoomDetail = {
  id: string
  name: string
  maxMembers: number
  inviteCode: string
  ownerId: string
  /** 방장이 먼저, 그다음 들어온 순서 */
  members: RoomMember[]
}

type State =
  | { status: 'loading'; room: RoomDetail | null }
  | { status: 'ready'; room: RoomDetail }
  /** 없는 방이거나 멤버가 아님 (RLS 때문에 둘을 구분하지 않는다) */
  | { status: 'not-found'; room: null }
  | { status: 'error'; room: RoomDetail | null }

/**
 * 방 정보와 멤버 목록. 내가 바꾼 뒤에는 reload를 부르고,
 * 다른 사람이 들어오거나 나간 것은 창으로 돌아올 때 다시 불러온다 (실시간 반영은 #11).
 */
export function useRoom(roomId: string | undefined) {
  const [state, setState] = useState<State>({ status: 'loading', room: null })
  const [version, setVersion] = useState(0)
  const reload = useCallback(() => setVersion((v) => v + 1), [])

  useEffect(() => {
    if (!roomId) return
    let cancelled = false
    Promise.all([
      supabase
        .from('rooms')
        .select('id, name, max_members, invite_code, owner_id, is_active')
        .eq('id', roomId)
        .maybeSingle(),
      supabase
        .from('room_members')
        .select('user_id, role, joined_at, profile:profiles!room_members_user_id_fkey(nickname)')
        .eq('room_id', roomId),
    ]).then(([roomRes, membersRes]) => {
      if (cancelled) return
      if (roomRes.error || membersRes.error) {
        setState((s) => ({ status: 'error', room: s.room }))
        return
      }
      if (!roomRes.data || !roomRes.data.is_active || !roomRes.data.owner_id) {
        setState({ status: 'not-found', room: null })
        return
      }
      const members: RoomMember[] = (membersRes.data ?? [])
        .map((m) => ({
          userId: m.user_id,
          nickname: m.profile?.nickname ?? '알 수 없음',
          role: m.role === 'owner' ? ('owner' as const) : ('member' as const),
          joinedAt: m.joined_at,
        }))
        .sort((a, b) =>
          a.role !== b.role ? (a.role === 'owner' ? -1 : 1) : a.joinedAt.localeCompare(b.joinedAt),
        )
      setState({
        status: 'ready',
        room: {
          id: roomRes.data.id,
          name: roomRes.data.name,
          maxMembers: roomRes.data.max_members,
          inviteCode: roomRes.data.invite_code,
          ownerId: roomRes.data.owner_id,
          members,
        },
      })
    })
    return () => {
      cancelled = true
    }
  }, [roomId, version])

  // 다른 탭이나 앱에 갔다가 돌아오면 멤버 변화를 다시 확인한다.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') reload()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [reload])

  useEffect(() => {
    if (!roomId || state.status !== 'ready') return
    const memberIds = new Set(state.room.members.map((member) => member.userId))
    const channel = supabase
      .channel(`room-profile:${roomId}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'profiles' },
        (change) => {
          if (typeof change.new.id === 'string' && memberIds.has(change.new.id)) reload()
        },
      )
      .subscribe()
    return () => {
      void supabase.removeChannel(channel)
    }
  }, [roomId, state, reload])

  return { ...state, reload }
}
