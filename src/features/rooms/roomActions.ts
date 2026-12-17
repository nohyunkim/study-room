import { supabase } from '@/lib/supabase'
import { roomErrorMessage } from './roomErrors'

// 방 화면의 동작들. 성공하면 null, 실패하면 화면에 보여줄 문장을 돌려준다.
// RLS에 막힌 삭제·수정은 오류 없이 0행이 되므로 count로 확인한다.

const NOTHING_CHANGED = '권한이 없거나 이미 바뀐 상태예요. 화면을 새로고침해 주세요.'

export async function leaveRoom(roomId: string, userId: string) {
  const { error, count } = await supabase
    .from('room_members')
    .delete({ count: 'exact' })
    .eq('room_id', roomId)
    .eq('user_id', userId)
  if (error) return roomErrorMessage(error)
  return count === 0 ? '방장은 다른 멤버에게 방장을 넘긴 뒤 나갈 수 있어요.' : null
}

export async function kickMember(roomId: string, userId: string) {
  const { error, count } = await supabase
    .from('room_members')
    .delete({ count: 'exact' })
    .eq('room_id', roomId)
    .eq('user_id', userId)
  if (error) return roomErrorMessage(error)
  return count === 0 ? NOTHING_CHANGED : null
}

export async function transferOwnership(roomId: string, newOwnerId: string) {
  const { error } = await supabase.rpc('transfer_ownership', {
    p_room_id: roomId,
    p_new_owner_id: newOwnerId,
  })
  return error ? roomErrorMessage(error) : null
}

export async function regenerateInviteCode(roomId: string) {
  const { error } = await supabase.rpc('regenerate_invite_code', { p_room_id: roomId })
  return error ? roomErrorMessage(error) : null
}

export async function updateRoom(roomId: string, values: { name: string; maxMembers: number }) {
  const { error, count } = await supabase
    .from('rooms')
    .update({ name: values.name, max_members: values.maxMembers }, { count: 'exact' })
    .eq('id', roomId)
  if (error) return roomErrorMessage(error)
  return count === 0 ? NOTHING_CHANGED : null
}

export async function deleteRoom(roomId: string) {
  const { error, count } = await supabase.from('rooms').delete({ count: 'exact' }).eq('id', roomId)
  if (error) return roomErrorMessage(error)
  return count === 0 ? NOTHING_CHANGED : null
}
