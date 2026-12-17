import { useCallback, useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'

export type MyRoom = {
  id: string
  name: string
  maxMembers: number
  inviteCode: string
  memberCount: number
  ownerNickname: string | null
  isOwner: boolean
}

type State = { status: 'loading' | 'ready' | 'error'; rooms: MyRoom[] }

/** 내가 참여한 방 목록. 최근에 들어간 방이 먼저 온다. */
export function useMyRooms(userId: string | undefined) {
  const [state, setState] = useState<State>({ status: 'loading', rooms: [] })
  const [version, setVersion] = useState(0)

  useEffect(() => {
    if (!userId) return
    let cancelled = false
    supabase
      .from('room_members')
      .select(
        'role, joined_at, room:rooms!inner(id, name, max_members, invite_code, owner:profiles!rooms_owner_id_fkey(nickname), room_members(count))',
      )
      .eq('user_id', userId)
      .order('joined_at', { ascending: false })
      .then(({ data, error }) => {
        if (cancelled) return
        if (error || !data) {
          setState((s) => ({ status: 'error', rooms: s.rooms }))
          return
        }
        setState({
          status: 'ready',
          rooms: data.map((row) => ({
            id: row.room.id,
            name: row.room.name,
            maxMembers: row.room.max_members,
            inviteCode: row.room.invite_code,
            memberCount: row.room.room_members[0]?.count ?? 1,
            ownerNickname: row.room.owner?.nickname ?? null,
            isOwner: row.role === 'owner',
          })),
        })
      })
    return () => {
      cancelled = true
    }
  }, [userId, version])

  const reload = useCallback(() => setVersion((v) => v + 1), [])
  return { ...state, reload }
}
