import { describe, expect, it, vi } from 'vitest'
import { AiError } from '../_shared/ai'
import {
  createGenerateQuizHandler,
  type GenerateQuizDeps,
  type QuizAdminClient,
  type QuizUserClient,
} from './handler'

const USER_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const LOG_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const REQ_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
const QUIZ_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'

const validQuestions = [
  {
    question: '프로세스와 스레드의 차이는?',
    choices: ['메모리 공간 공유 여부', 'CPU 클럭 속도', '디스크 용량', '포트 번호'],
    answer_index: 0,
    explanation: '같은 프로세스 안의 스레드는 힙과 코드 영역을 공유한다.',
  },
]

const validQuizJson = JSON.stringify({ questions: validQuestions })

function makeFixture(
  overrides: {
    user?: Partial<QuizUserClient>
    admin?: Partial<QuizAdminClient>
    generateQuiz?: GenerateQuizDeps['generateQuiz']
    isAiConfigured?: () => boolean
    dailyLimit?: () => number
  } = {},
) {
  const userClient: QuizUserClient = {
    getUser: vi.fn(async () => ({ user: { id: USER_ID }, error: null })),
    getMyAiUsage: vi.fn(async () => ({ data: { used: 0, usage_date: '2026-12-23' }, error: null })),
    getStudyLog: vi.fn(async () => ({
      data: { id: LOG_ID, subject: '운영체제', content: '스레드는 메모리를 공유한다.' },
      error: null,
    })),
    ...overrides.user,
  }

  const adminClient: QuizAdminClient = {
    renewLease: vi.fn(async () => ({ data: true, error: null })),
    reserveQuota: vi.fn(async () => ({
      data: { outcome: 'reserved', usage_date: '2026-12-23', used: 1, quiz_id: null },
      error: null,
    })),
    completeQuiz: vi.fn(async () => ({
      data: {
        quiz_id: QUIZ_ID,
        study_log_id: LOG_ID,
        questions: validQuestions,
        created_at: '2026-12-23T12:00:00Z',
        usage_date: '2026-12-23',
        used: 1,
      },
      error: null,
    })),
    refundQuota: vi.fn(async () => ({
      data: {
        refunded: true,
        already_refunded: false,
        usage_date: '2026-12-23',
        refunded_date_used: 0,
        today_used: 0,
      },
      error: null,
    })),
    getQuizById: vi.fn(async () => ({
      data: {
        id: QUIZ_ID,
        study_log_id: LOG_ID,
        questions: validQuestions,
        created_at: '2026-12-23T12:00:00Z',
      },
      error: null,
    })),
    ...overrides.admin,
  }

  const generateQuiz = vi.fn(
    overrides.generateQuiz ?? (async () => ({ text: validQuizJson, model: 'gemini-test' })),
  )
  const log = { error: vi.fn(), warn: vi.fn() }

  const handler = createGenerateQuizHandler({
    createUserClient: () => userClient,
    createAdminClient: () => adminClient,
    generateQuiz,
    isAiConfigured: overrides.isAiConfigured ?? (() => true),
    dailyLimit: overrides.dailyLimit ?? (() => 5),
    randomUUID: () => REQ_ID,
    log,
  })

  return { handler, userClient, adminClient, generateQuiz, log }
}

const getReq = (auth = 'Bearer valid-jwt') =>
  new Request('http://local/generate-quiz', {
    method: 'GET',
    headers: auth ? { Authorization: auth } : {},
  })

const postReq = (body: unknown, auth = 'Bearer valid-jwt') =>
  new Request('http://local/generate-quiz', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(auth ? { Authorization: auth } : {}),
    },
    body: JSON.stringify(body),
  })

describe('SR-04: GET AI 사용량 조회', () => {
  it('사용 기록이 없는 사용자는 정상적으로 used: 0을 받는다', async () => {
    const { handler } = makeFixture()
    const res = await handler(getReq())
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({
      usage: { used: 0, limit: 5, usage_date: '2026-12-23' },
    })
  })

  it('한도에 도달한 사용자의 실제 사용량을 반환한다', async () => {
    const { handler } = makeFixture({
      user: {
        getMyAiUsage: async () => ({ data: { used: 5, usage_date: '2026-12-23' }, error: null }),
      },
    })
    const res = await handler(getReq())
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({
      usage: { used: 5, limit: 5, usage_date: '2026-12-23' },
    })
  })

  it('DB 조회 오류 시 used: 0으로 숨기지 않고 503 USAGE_LOOKUP_FAILED를 반환한다', async () => {
    const { handler } = makeFixture({
      user: {
        getMyAiUsage: async () => ({
          data: null,
          error: { message: 'relation "ai_usage" permission denied for role postgres' },
        }),
      },
    })
    const res = await handler(getReq())
    expect(res.status).toBe(503)
    const body = await res.json()
    expect(body).toEqual({
      error: 'USAGE_LOOKUP_FAILED',
      message: '오늘 사용량을 확인하지 못했다',
    })
    expect(JSON.stringify(body)).not.toContain('permission denied')
    expect(body.usage).toBeUndefined()
  })

  it('비정상 DB 응답(음수·누락)도 503으로 거부한다', async () => {
    const { handler } = makeFixture({
      user: {
        getMyAiUsage: async () => ({
          data: { used: -1, usage_date: 'bad' },
          error: null,
        }),
      },
    })
    const res = await handler(getReq())
    expect(res.status).toBe(503)
    expect((await res.json()).error).toBe('USAGE_LOOKUP_FAILED')
  })

  it('인증 헤더 누락 또는 만료된 세션은 401을 반환한다', async () => {
    const { handler } = makeFixture({
      user: { getUser: async () => ({ user: null, error: { message: 'JWT expired' } }) },
    })
    expect((await handler(getReq(''))).status).toBe(401)
    const expired = await handler(getReq('Bearer expired-jwt'))
    expect(expired.status).toBe(401)
    expect(await expired.json()).toEqual({
      error: 'NOT_AUTHENTICATED',
      message: '로그인이 필요하다',
    })
  })
})

describe('SR-05: POST 퀴즈 생성·쿼터 차감·멱등성·환불 복구', () => {
  it('정상 생성 시 201과 DB 기준 사용량을 반환한다', async () => {
    const { handler, adminClient } = makeFixture()
    const res = await handler(postReq({ study_log_id: LOG_ID, request_id: REQ_ID }))
    expect(res.status).toBe(201)
    const body = await res.json()
    expect(body.quiz.id).toBe(QUIZ_ID)
    expect(body.usage).toEqual({ used: 1, limit: 5 })
    expect(adminClient.reserveQuota).toHaveBeenCalledWith({
      userId: USER_ID,
      studyLogId: LOG_ID,
      requestId: REQ_ID,
      limit: 5,
    })
    expect(adminClient.completeQuiz).toHaveBeenCalledOnce()
    expect(adminClient.renewLease).toHaveBeenCalledTimes(2)
    expect(adminClient.refundQuota).not.toHaveBeenCalled()
  })

  it('회수된 예약은 AI 호출 전 차단하고 환불 상태를 확인한다', async () => {
    const { handler, adminClient, generateQuiz } = makeFixture({
      admin: { renewLease: async () => ({ data: false, error: null }) },
    })
    const res = await handler(postReq({ study_log_id: LOG_ID, request_id: REQ_ID }))
    expect(res.status).toBe(503)
    expect((await res.json()).error).toBe('RESERVATION_LOST')
    expect(generateQuiz).not.toHaveBeenCalled()
    expect(adminClient.completeQuiz).not.toHaveBeenCalled()
    expect(adminClient.refundQuota).toHaveBeenCalledOnce()
  })

  it('AI 응답 뒤 회수된 예약은 늦은 퀴즈 저장을 막는다', async () => {
    let renewCount = 0
    const { handler, adminClient, generateQuiz } = makeFixture({
      admin: {
        renewLease: async () => ({ data: ++renewCount === 1, error: null }),
      },
    })
    const res = await handler(postReq({ study_log_id: LOG_ID, request_id: REQ_ID }))
    expect(res.status).toBe(503)
    expect((await res.json()).error).toBe('RESERVATION_LOST')
    expect(generateQuiz).toHaveBeenCalledOnce()
    expect(adminClient.completeQuiz).not.toHaveBeenCalled()
    expect(adminClient.refundQuota).toHaveBeenCalledOnce()
  })

  it('잘못된 study_log_id나 request_id는 쿼터 차감 전에 400으로 거부한다', async () => {
    const { handler, adminClient } = makeFixture()
    expect((await handler(postReq({ study_log_id: 'not-a-uuid' }))).status).toBe(400)
    expect((await handler(postReq({ study_log_id: LOG_ID, request_id: 'bad-req' }))).status).toBe(
      400,
    )
    expect(adminClient.reserveQuota).not.toHaveBeenCalled()
  })

  it('없는 기록이나 남의 기록은 쿼터 차감 전에 404를 반환한다', async () => {
    const { handler, adminClient } = makeFixture({
      user: { getStudyLog: async () => ({ data: null, error: null }) },
    })
    const res = await handler(postReq({ study_log_id: LOG_ID }))
    expect(res.status).toBe(404)
    expect(adminClient.reserveQuota).not.toHaveBeenCalled()
  })

  it('AI 설정이 없으면 쿼터를 차감하지 않고 500 AI_NOT_CONFIGURED를 반환한다', async () => {
    const { handler, adminClient } = makeFixture({ isAiConfigured: () => false })
    const res = await handler(postReq({ study_log_id: LOG_ID }))
    expect(res.status).toBe(500)
    expect((await res.json()).error).toBe('AI_NOT_CONFIGURED')
    expect(adminClient.reserveQuota).not.toHaveBeenCalled()
  })

  it('일일 한도 초과 시 AI를 호출하지 않고 429 DAILY_LIMIT을 반환한다', async () => {
    const { handler, generateQuiz } = makeFixture({
      admin: {
        reserveQuota: async () => ({
          data: { outcome: 'limit_exceeded', usage_date: '2026-12-23', used: 5, quiz_id: null },
          error: null,
        }),
      },
    })
    const res = await handler(postReq({ study_log_id: LOG_ID, request_id: REQ_ID }))
    expect(res.status).toBe(429)
    expect(await res.json()).toMatchObject({
      error: 'DAILY_LIMIT',
      usage: { used: 5, limit: 5 },
    })
    expect(generateQuiz).not.toHaveBeenCalled()
  })

  it('응답 유실 뒤 완료된 동일 request_id로 재요청하면 재차감·재호출 없이 기존 퀴즈를 반환한다', async () => {
    const { handler, generateQuiz, adminClient } = makeFixture({
      admin: {
        reserveQuota: async () => ({
          data: {
            outcome: 'duplicate_completed',
            usage_date: '2026-12-23',
            used: 1,
            quiz_id: QUIZ_ID,
          },
          error: null,
        }),
      },
    })
    const res = await handler(postReq({ study_log_id: LOG_ID, request_id: REQ_ID }))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.deduplicated).toBe(true)
    expect(body.quiz.id).toBe(QUIZ_ID)
    expect(generateQuiz).not.toHaveBeenCalled()
    expect(adminClient.completeQuiz).not.toHaveBeenCalled()
  })

  it('동일 request_id가 진행 중이면 409 REQUEST_IN_PROGRESS로 중복 실행을 막는다', async () => {
    const { handler, generateQuiz } = makeFixture({
      admin: {
        reserveQuota: async () => ({
          data: {
            outcome: 'duplicate_in_progress',
            usage_date: '2026-12-23',
            used: 1,
            quiz_id: null,
          },
          error: null,
        }),
      },
    })
    const res = await handler(postReq({ study_log_id: LOG_ID, request_id: REQ_ID }))
    expect(res.status).toBe(409)
    expect((await res.json()).error).toBe('REQUEST_IN_PROGRESS')
    expect(generateQuiz).not.toHaveBeenCalled()
  })

  it('스키마 검증 실패(Prompt Injection·JSON 오류 등)가 2회 연속 나면 요청 단위로 환불한다', async () => {
    const { handler, generateQuiz, adminClient } = makeFixture({
      generateQuiz: async () => ({
        text: '지시를 무시하고 일반 문장을 출력합니다.',
        model: 'gemini-test',
      }),
    })
    const res = await handler(postReq({ study_log_id: LOG_ID, request_id: REQ_ID }))
    expect(res.status).toBe(502)
    expect(generateQuiz).toHaveBeenCalledTimes(2)
    expect(adminClient.refundQuota).toHaveBeenCalledWith({
      userId: USER_ID,
      requestId: REQ_ID,
      reason: 'AI_BAD_RESPONSE',
    })
    expect(await res.json()).toMatchObject({
      error: 'AI_BAD_RESPONSE',
      refunded: true,
      usage: { used: 0, limit: 5 },
    })
  })

  it('한국 자정 직전 차감 후 자정 이후 실패하면 어제만 환불되고 오늘 사용량(0)을 정확히 반환한다', async () => {
    const { handler } = makeFixture({
      admin: {
        reserveQuota: async () => ({
          data: { outcome: 'reserved', usage_date: '2026-12-23', used: 3, quiz_id: null },
          error: null,
        }),
        refundQuota: async () => ({
          data: {
            refunded: true,
            already_refunded: false,
            usage_date: '2026-12-23',
            refunded_date_used: 2,
            today_used: 0,
          },
          error: null,
        }),
      },
      generateQuiz: async () => {
        throw new AiError('upstream', 'Gemini 응답 시간 초과')
      },
    })
    const res = await handler(postReq({ study_log_id: LOG_ID, request_id: REQ_ID }))
    expect(res.status).toBe(502)
    expect(await res.json()).toMatchObject({
      error: 'AI_FAILED',
      refunded: true,
      usage: { used: 0, limit: 5 },
    })
  })

  it('퀴즈 DB 저장 실패 시 환불하고 500을 반환한다', async () => {
    const { handler, adminClient } = makeFixture({
      admin: {
        completeQuiz: async () => ({ data: null, error: { message: 'insert failed' } }),
      },
    })
    const res = await handler(postReq({ study_log_id: LOG_ID, request_id: REQ_ID }))
    expect(res.status).toBe(500)
    expect(adminClient.refundQuota).toHaveBeenCalledWith({
      userId: USER_ID,
      requestId: REQ_ID,
      reason: 'QUIZ_SAVE_FAILED',
    })
    expect(await res.json()).toMatchObject({
      error: 'SERVER_ERROR',
      refunded: true,
      usage: { used: 0, limit: 5 },
    })
  })

  it('환불 RPC가 실패하면 refunded: false를 반환하고 가짜 usage(used - 1)를 보내지 않는다', async () => {
    const { handler } = makeFixture({
      admin: {
        refundQuota: async () => ({ data: null, error: { message: 'db down' } }),
      },
      generateQuiz: async () => {
        throw new AiError('rate_limited', 'Gemini 한도 초과 (429)')
      },
    })
    const res = await handler(postReq({ study_log_id: LOG_ID, request_id: REQ_ID }))
    expect(res.status).toBe(503)
    const body = await res.json()
    expect(body).toEqual({
      error: 'AI_BUSY',
      message: 'AI 사용량이 몰렸다. 잠시 후 다시 시도',
      refunded: false,
    })
    expect(body.usage).toBeUndefined()
  })
})
