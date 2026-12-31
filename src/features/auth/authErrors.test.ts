import { AuthApiError } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import { recoveryRequestErrorMessage } from './authErrors'

describe('recovery request errors', () => {
  it('uses the same account-neutral result for unknown users', () => {
    expect(
      recoveryRequestErrorMessage(new AuthApiError('Not found', 404, 'user_not_found')),
    ).toBeNull()
  })
  it('shows rate limits and service failures without account details', () => {
    expect(
      recoveryRequestErrorMessage(new AuthApiError('Limit', 429, 'over_email_send_rate_limit')),
    ).toContain('요청')
    expect(
      recoveryRequestErrorMessage(new AuthApiError('Unavailable', 503, 'server_error')),
    ).toContain('연결')
  })
})
