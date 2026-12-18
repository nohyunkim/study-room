import { FunctionsFetchError } from '@supabase/supabase-js'

export const NETWORK_MESSAGE =
  '서버에 연결하지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.'

/**
 * 요청이 서버에 닿지 못한 경우(오프라인, 끊김)인지 본다.
 * PostgREST·RPC는 실패를 `{ message: 'TypeError: Failed to fetch', code: '' }`처럼 돌려주고,
 * Edge Function 호출은 FunctionsFetchError를 준다. 브라우저마다 문구가 달라서 몇 가지를 함께 본다.
 */
export function isNetworkError(error: unknown) {
  if (!error) return false
  if (error instanceof FunctionsFetchError || error instanceof TypeError) return true
  const message = (error as { message?: unknown }).message
  return (
    typeof message === 'string' &&
    /Failed to fetch|NetworkError|Load failed|fetch failed|FetchError/i.test(message)
  )
}
