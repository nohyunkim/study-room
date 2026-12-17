// 초대 코드: 서버는 8자리(0/O, 1/I 제외)로 저장하고, 화면에는 읽기 쉽게 "K7PM-Q2XR"로 보여준다.

/** 입력값에서 코드에 쓸 수 있는 글자만 남기고 대문자로 바꾼다 (최대 8자). */
export function normalizeInviteCode(input: string) {
  return input
    .toUpperCase()
    .replace(/[^A-HJ-NP-Z2-9]/g, '')
    .slice(0, 8)
}

/** "K7PMQ2XR" → "K7PM-Q2XR". 입력 중인 코드에도 쓴다. */
export function formatInviteCode(code: string) {
  const c = normalizeInviteCode(code)
  return c.length > 4 ? `${c.slice(0, 4)}-${c.slice(4)}` : c
}

export const MAX_ROOMS_PER_USER = 10
