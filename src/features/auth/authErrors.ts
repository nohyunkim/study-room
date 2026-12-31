import { isAuthError } from '@supabase/supabase-js'

const MESSAGES: Record<string, string> = {
  invalid_credentials: '이메일 또는 비밀번호가 맞지 않아요.',
  user_already_exists: '이미 가입된 이메일이에요. 로그인해 주세요.',
  email_exists: '이미 가입된 이메일이에요. 로그인해 주세요.',
  weak_password: '비밀번호는 8자 이상이어야 해요.',
  email_address_invalid: '이메일 주소를 다시 확인해 주세요.',
  email_not_confirmed: '메일함에서 인증 링크를 먼저 눌러 주세요.',
  over_request_rate_limit: '요청이 많아요. 잠시 후 다시 시도해 주세요.',
  over_email_send_rate_limit: '요청이 많아요. 잠시 후 다시 시도해 주세요.',
  signup_disabled: '지금은 새로 가입할 수 없어요.',
}

/** Supabase Auth 오류를 사용자에게 보여줄 한국어 문장으로 바꾼다. */
export function authErrorMessage(error: unknown) {
  if (isAuthError(error)) {
    if (error.code && MESSAGES[error.code]) return MESSAGES[error.code]
    if (error.status === 0 || error.name === 'AuthRetryableFetchError') {
      return '서버에 연결할 수 없어요. 잠시 후 다시 시도해 주세요.'
    }
  }
  return '문제가 생겼어요. 잠시 후 다시 시도해 주세요.'
}

/** Account existence must not be inferred from recovery request responses. */
export function recoveryRequestErrorMessage(error: unknown): string | null {
  if (!isAuthError(error)) return '서버에 연결할 수 없어요. 잠시 후 다시 시도해 주세요.'
  if (
    error.status === 0 ||
    (error.status !== undefined && error.status >= 500) ||
    error.name === 'AuthRetryableFetchError'
  )
    return '서버에 연결할 수 없어요. 잠시 후 다시 시도해 주세요.'
  if (
    error.status === 429 ||
    error.code === 'over_request_rate_limit' ||
    error.code === 'over_email_send_rate_limit'
  )
    return '요청이 많아요. 잠시 후 다시 시도해 주세요.'
  return null
}
