import { isNetworkError, NETWORK_MESSAGE } from '@/lib/networkError'

// 방 RPC가 돌려주는 오류 코드(message)를 화면에 보여줄 문장으로 바꾼다.
// 코드 목록은 supabase/migrations의 room_rpcs, transfer_ownership, room_timers, room_messages 주석과 같다.
const MESSAGES: Record<string, string> = {
  NOT_AUTHENTICATED: '로그인이 풀렸어요. 다시 로그인해 주세요.',
  INVALID_NAME: '방 이름은 1~40자로 정해 주세요.',
  INVALID_CAPACITY: '정원은 2~8명 중에서 골라 주세요.',
  ROOM_LIMIT: '방은 10개까지 참여할 수 있어요. 안 쓰는 방에서 나간 뒤 다시 시도해 주세요.',
  ROOM_NOT_FOUND: '이 코드로 들어갈 수 있는 방이 없어요. 코드를 다시 확인해 주세요.',
  ROOM_FULL: '정원이 다 찬 방이에요.',
  NOT_OWNER: '방장만 할 수 있어요.',
  INVALID_TARGET: '다른 멤버를 골라 주세요.',
  NOT_MEMBER: '이 방의 멤버가 아니에요.',
  INVALID_PHASE: '알 수 없는 타이머 단계예요. 화면을 새로고침해 주세요.',
  INVALID_DURATION: '집중은 5~180분, 휴식은 1~60분 사이로 정해 주세요.',
  INVALID_MESSAGE: '메시지는 1~300자로 보내 주세요.',
  TOO_FAST: '메시지를 너무 빨리 보내고 있어요. 잠시 후 다시 보내 주세요.',
}

export function roomErrorMessage(error: { message?: string; code?: string } | null | undefined) {
  if (isNetworkError(error)) return NETWORK_MESSAGE
  if (error?.message && MESSAGES[error.message]) return MESSAGES[error.message]
  // 테이블 제약 조건 위반 (방 설정을 직접 수정할 때)
  if (error?.code === '23514') {
    return error.message?.includes('정원')
      ? '정원은 지금 인원보다 적게 줄일 수 없어요.'
      : '방 이름은 1~40자, 정원은 2~8명으로 정해 주세요.'
  }
  return '문제가 생겼어요. 잠시 후 다시 시도해 주세요.'
}
