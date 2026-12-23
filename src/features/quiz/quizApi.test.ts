import { beforeEach, describe, expect, it, vi } from 'vitest'
import { FunctionsFetchError, FunctionsHttpError } from '@supabase/supabase-js'

const invokeMock = vi.fn()

vi.mock('@/lib/supabase', () => ({
  supabase: {
    functions: {
      invoke: (...args: unknown[]) => invokeMock(...args),
    },
  },
}))

import { fetchQuizUsage, generateQuiz, parseQuizUsage, quizErrorMessage } from './quizApi'

describe('parseQuizUsage', () => {
  it('정상 사용량 객체를 통과시킨다', () => {
    expect(parseQuizUsage({ used: 0, limit: 5 })).toEqual({ used: 0, limit: 5 })
    expect(parseQuizUsage({ used: 5, limit: 5 })).toEqual({ used: 5, limit: 5 })
  })

  it.each([
    null,
    undefined,
    'bad',
    [],
    {},
    { used: -1, limit: 5 },
    { used: 1.5, limit: 5 },
    { used: '0', limit: 5 },
    { used: 0, limit: 0 },
    { used: Number.NaN, limit: 5 },
  ])('비정상 사용량 형식은 null을 반환한다: %o', (value) => {
    expect(parseQuizUsage(value)).toBeNull()
  })
})

describe('fetchQuizUsage (SR-04)', () => {
  beforeEach(() => {
    invokeMock.mockReset()
  })

  it('사용 기록 없음(0회)과 한도 도달(5회)을 정상 반환한다', async () => {
    invokeMock.mockResolvedValueOnce({ data: { usage: { used: 0, limit: 5 } }, error: null })
    expect(await fetchQuizUsage()).toEqual({ ok: true, usage: { used: 0, limit: 5 } })

    invokeMock.mockResolvedValueOnce({ data: { usage: { used: 5, limit: 5 } }, error: null })
    expect(await fetchQuizUsage()).toEqual({ ok: true, usage: { used: 5, limit: 5 } })
  })

  it('서버 503 USAGE_LOOKUP_FAILED 오류를 0회로 오인하지 않고 실패로 반환한다', async () => {
    const response = new Response(
      JSON.stringify({ error: 'USAGE_LOOKUP_FAILED', message: '오늘 사용량을 확인하지 못했다' }),
      { status: 503, headers: { 'content-type': 'application/json' } },
    )
    invokeMock.mockResolvedValueOnce({ data: null, error: new FunctionsHttpError(response) })

    const res = await fetchQuizUsage()
    expect(res.ok).toBe(false)
    if (!res.ok) {
      expect(res.code).toBe('USAGE_LOOKUP_FAILED')
      expect(res.message).toContain('확인하지 못했어요')
    }
  })

  it('401 인증 오류는 로그인 만료 메시지로 반환한다', async () => {
    const response = new Response(
      JSON.stringify({ error: 'NOT_AUTHENTICATED', message: '로그인이 필요하다' }),
      { status: 401, headers: { 'content-type': 'application/json' } },
    )
    invokeMock.mockResolvedValueOnce({ data: null, error: new FunctionsHttpError(response) })

    const res = await fetchQuizUsage()
    expect(res).toEqual({
      ok: false,
      code: 'NOT_AUTHENTICATED',
      message: '로그인이 풀렸어요. 다시 로그인해 주세요.',
    })
  })

  it('네트워크 연결 실패 시 네트워크 오류 메시지를 반환한다', async () => {
    invokeMock.mockResolvedValueOnce({
      data: null,
      error: new FunctionsFetchError(new TypeError('Failed to fetch')),
    })

    const res = await fetchQuizUsage()
    expect(res.ok).toBe(false)
    if (!res.ok) {
      expect(res.code).toBeNull()
      expect(res.message).toContain('인터넷 연결')
    }
  })

  it('잘못된 응답 형식은 INVALID_RESPONSE 오류로 처리한다', async () => {
    invokeMock.mockResolvedValueOnce({ data: { usage: { used: '0', limit: 5 } }, error: null })
    const res = await fetchQuizUsage()
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.code).toBe('INVALID_RESPONSE')
  })
})

describe('generateQuiz 및 오류 문구 (SR-05)', () => {
  beforeEach(() => {
    invokeMock.mockReset()
  })

  it('요청 시 request_id를 포함해 호출하고 성공 시 quizId와 usage를 반환한다', async () => {
    invokeMock.mockResolvedValueOnce({
      data: { quiz: { id: 'q-1' }, usage: { used: 1, limit: 5 } },
      error: null,
    })

    const res = await generateQuiz('log-1', '11111111-1111-4111-8111-111111111111')
    expect(invokeMock).toHaveBeenCalledWith('generate-quiz', {
      body: { study_log_id: 'log-1', request_id: '11111111-1111-4111-8111-111111111111' },
    })
    expect(res).toEqual({ ok: true, quizId: 'q-1', usage: { used: 1, limit: 5 } })
  })

  it('환불 실패(refunded: false) 시 거짓으로 차감되지 않았다고 안내하지 않고 사용량 재조회를 요청한다', async () => {
    const response = new Response(
      JSON.stringify({ error: 'AI_BUSY', message: 'busy', refunded: false }),
      { status: 503, headers: { 'content-type': 'application/json' } },
    )
    invokeMock.mockResolvedValueOnce({ data: null, error: new FunctionsHttpError(response) })

    const res = await generateQuiz('log-1', '11111111-1111-4111-8111-111111111112')
    expect(res.ok).toBe(false)
    if (!res.ok) {
      expect(res.refunded).toBe(false)
      expect(res.needsUsageRefresh).toBe(true)
      expect(res.usage).toBeUndefined()
      expect(res.message).not.toContain('차감되지 않았어요')
      expect(res.message).toContain('복구 여부를 확인하지 못했으니')
    }
  })

  it('환불 성공(refunded: true) 시 차감되지 않았다고 안내하고 서버 사용량을 반영한다', () => {
    expect(quizErrorMessage('AI_FAILED', true)).toContain('차감되지 않았어요')
    expect(quizErrorMessage('AI_FAILED', false)).toContain('복구 여부를 확인하지 못했으니')
  })
})
