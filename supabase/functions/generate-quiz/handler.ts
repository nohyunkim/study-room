// generate-quiz 순수 요청 핸들러 (Deno Edge Runtime과 Vitest에서 함께 사용한다)
//
// GET                    → 200 { usage: { used, limit, usage_date } } | 503 USAGE_LOOKUP_FAILED
// POST { study_log_id, request_id? }
//                        → 201 { quiz, usage } | 200 { quiz, usage, deduplicated: true }
//                        → 400 / 401 / 404 / 409 / 429 / 500 / 502 / 503

import { AiError } from '../_shared/ai.ts'
import { corsHeaders, json } from '../_shared/cors.ts'
import { parseQuizResponse, type QuizQuestion } from '../_shared/quizSchema.ts'
import { buildQuizPrompt } from './prompt.ts'

export const DEFAULT_DAILY_LIMIT = 5
export const MAX_ATTEMPTS = 2
const MAX_SUBJECT_LEN = 40
const MAX_CONTENT_LEN = 4000
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export type UsageRow = { used: number; usage_date: string }
export type StudyLogRow = { id: string; subject: string; content: string }
export type SavedQuizRow = {
  id: string
  study_log_id: string
  questions: QuizQuestion[]
  created_at: string
}

export type ReserveOutcome =
  | 'reserved'
  | 'limit_exceeded'
  | 'duplicate_completed'
  | 'duplicate_in_progress'
  | 'duplicate_refunded'

export type ReserveRow = {
  outcome: ReserveOutcome
  usage_date: string
  used: number
  quiz_id: string | null
}

export type CompleteRow = {
  quiz_id: string
  study_log_id: string
  questions: QuizQuestion[]
  created_at: string
  usage_date: string
  used: number
}

export type RefundRow = {
  refunded: boolean
  already_refunded: boolean
  usage_date: string | null
  refunded_date_used: number | null
  today_used: number
}

export type DbResult<T> = { data: T | null; error: { message: string } | null }

export type QuizUserClient = {
  getUser: (
    token: string,
  ) => Promise<{ user: { id: string } | null; error: { message: string } | null }>
  getMyAiUsage: () => Promise<DbResult<UsageRow>>
  getStudyLog: (studyLogId: string) => Promise<DbResult<StudyLogRow>>
}

export type QuizAdminClient = {
  renewLease: (args: { userId: string; requestId: string }) => Promise<DbResult<boolean>>
  reserveQuota: (args: {
    userId: string
    studyLogId: string
    requestId: string
    limit: number
  }) => Promise<DbResult<ReserveRow>>
  completeQuiz: (args: {
    userId: string
    requestId: string
    questions: QuizQuestion[]
    model: string
  }) => Promise<DbResult<CompleteRow>>
  refundQuota: (args: {
    userId: string
    requestId: string
    reason: string
  }) => Promise<DbResult<RefundRow>>
  getQuizById: (userId: string, quizId: string) => Promise<DbResult<SavedQuizRow>>
}

export type GenerateQuizDeps = {
  createUserClient: (authorization: string) => QuizUserClient
  createAdminClient: () => QuizAdminClient
  generateQuiz: (prompt: string) => Promise<{ text: string; model: string }>
  isAiConfigured: () => boolean
  dailyLimit: () => number
  randomUUID?: () => string
  log?: Pick<Console, 'error' | 'warn'>
}

const fail = (
  status: number,
  error: string,
  message: string,
  extra: Record<string, unknown> = {},
) => json({ error, message, ...extra }, status)

function isValidUsageRow(row: UsageRow | null): row is UsageRow {
  return (
    row !== null &&
    typeof row.used === 'number' &&
    Number.isInteger(row.used) &&
    row.used >= 0 &&
    typeof row.usage_date === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(row.usage_date)
  )
}

export function createGenerateQuizHandler(deps: GenerateQuizDeps) {
  const log = deps.log ?? console
  const randomUUID = deps.randomUUID ?? (() => crypto.randomUUID())

  return async function handleGenerateQuiz(req: Request): Promise<Response> {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
    if (req.method !== 'GET' && req.method !== 'POST') {
      return fail(405, 'METHOD_NOT_ALLOWED', 'GET 또는 POST만 받는다')
    }

    // 1. 로그인 확인 --------------------------------------------------------------
    const authorization = req.headers.get('Authorization') ?? ''
    const match = /^Bearer\s+(.+)$/i.exec(authorization.trim())
    const token = match?.[1]?.trim() ?? ''
    if (!token) return fail(401, 'NOT_AUTHENTICATED', '로그인이 필요하다')

    const userClient = deps.createUserClient(authorization)
    const { user, error: authError } = await userClient.getUser(token)
    if (authError || !user) return fail(401, 'NOT_AUTHENTICATED', '로그인이 필요하다')

    const limit = deps.dailyLimit()

    // 2. GET: 오늘 사용량 조회 (SR-04: DB 오류와 0회 사용을 명확히 구분) -------------
    if (req.method === 'GET') {
      const { data: usageRow, error: usageError } = await userClient.getMyAiUsage()
      if (usageError || !isValidUsageRow(usageRow)) {
        log.error('AI 사용량 조회 실패', usageError?.message ?? 'invalid usage payload')
        return fail(503, 'USAGE_LOOKUP_FAILED', '오늘 사용량을 확인하지 못했다')
      }
      return json({
        usage: { used: usageRow.used, limit, usage_date: usageRow.usage_date },
      })
    }

    // 3. POST: 입력 검증 ----------------------------------------------------------
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null
    const studyLogId = body?.study_log_id
    if (typeof studyLogId !== 'string' || !UUID.test(studyLogId)) {
      return fail(400, 'INVALID_REQUEST', 'study_log_id(uuid)가 필요하다')
    }

    const rawRequestId = body?.request_id
    if (
      rawRequestId !== undefined &&
      (typeof rawRequestId !== 'string' || !UUID.test(rawRequestId))
    ) {
      return fail(400, 'INVALID_REQUEST', 'request_id는 uuid 형식이어야 한다')
    }
    const requestId = typeof rawRequestId === 'string' ? rawRequestId : randomUUID()

    // 4. 기록 읽기 (RLS 본인 확인, 쿼터 차감 전) -----------------------------------
    const { data: studyLog, error: logError } = await userClient.getStudyLog(studyLogId)
    if (logError) {
      log.error('기록 조회 실패', logError.message)
      return fail(500, 'SERVER_ERROR', '기록을 읽지 못했다')
    }
    if (!studyLog) return fail(404, 'LOG_NOT_FOUND', '기록이 없거나 내 기록이 아니다')

    const subject = studyLog.subject.trim()
    const content = studyLog.content.trim()
    if (
      subject.length < 1 ||
      subject.length > MAX_SUBJECT_LEN ||
      content.length < 1 ||
      content.length > MAX_CONTENT_LEN
    ) {
      return fail(400, 'INVALID_REQUEST', '퀴즈를 만들 수 없는 학습 기록 형식이다')
    }

    // 5. AI 설정 사전 점검 (미설정 시 쿼터를 차감하지 않는다) ------------------------
    if (!deps.isAiConfigured()) {
      return fail(500, 'AI_NOT_CONFIGURED', 'AI 설정이 없다')
    }

    // 6. 요청 단위 쿼터 예약·차감 (SR-05: DB가 한국 날짜 결정, 멱등성 보장) ----------
    const admin = deps.createAdminClient()
    const { data: reserved, error: reserveError } = await admin.reserveQuota({
      userId: user.id,
      studyLogId: studyLog.id,
      requestId,
      limit,
    })
    if (reserveError || !reserved) {
      const msg = reserveError?.message ?? 'empty reserve response'
      log.error('한도 차감 실패', msg)
      if (msg.includes('REQUEST_ID_CONFLICT')) {
        return fail(409, 'REQUEST_CONFLICT', '이미 사용된 요청 식별자다')
      }
      return fail(500, 'SERVER_ERROR', '사용량을 확인하지 못했다')
    }

    if (reserved.outcome === 'limit_exceeded') {
      return fail(429, 'DAILY_LIMIT', '오늘 퀴즈를 만들 수 있는 횟수를 다 썼다', {
        usage: { used: reserved.used, limit },
      })
    }
    if (reserved.outcome === 'duplicate_in_progress') {
      return fail(409, 'REQUEST_IN_PROGRESS', '이미 같은 요청으로 퀴즈를 만들고 있다', {
        usage: { used: reserved.used, limit },
      })
    }
    if (reserved.outcome === 'duplicate_refunded') {
      return fail(
        409,
        'REQUEST_ALREADY_REFUNDED',
        '이미 취소된 요청이다. 새로 다시 시도해 주세요',
        {
          usage: { used: reserved.used, limit },
        },
      )
    }
    if (reserved.outcome === 'duplicate_completed') {
      if (reserved.quiz_id) {
        const { data: existingQuiz } = await admin.getQuizById(user.id, reserved.quiz_id)
        if (existingQuiz) {
          return json(
            { quiz: existingQuiz, usage: { used: reserved.used, limit }, deduplicated: true },
            200,
          )
        }
      }
      return fail(409, 'REQUEST_ALREADY_COMPLETED', '이미 완료된 요청이다', {
        usage: { used: reserved.used, limit },
      })
    }

    // 7. 요청 단위 멱등 환불 (실제 차감된 DB 날짜 기준, 실패 은폐 금지) ---------------
    const refund = async (reason: string) => {
      const { data: refundRow, error: refundError } = await admin.refundQuota({
        userId: user.id,
        requestId,
        reason,
      })
      if (
        refundError ||
        !refundRow ||
        (!refundRow.refunded && !refundRow.already_refunded) ||
        !Number.isInteger(refundRow.today_used) ||
        refundRow.today_used < 0
      ) {
        log.error('한도 되돌리기 실패', refundError?.message ?? 'refund not confirmed')
        return { refunded: false as const, usage: undefined }
      }
      return {
        refunded: true as const,
        usage: { used: refundRow.today_used, limit },
      }
    }

    const ensureLease = async () => {
      const { data: renewed, error } = await admin.renewLease({
        userId: user.id,
        requestId,
      })
      if (error || renewed !== true) {
        log.error('AI 예약 연장 실패', error?.message ?? 'reservation no longer active')
        const r = await refund('LEASE_LOST')
        return fail(503, 'RESERVATION_LOST', '퀴즈 요청 예약이 만료됐어요. 다시 시도해 주세요', {
          refunded: r.refunded,
          ...(r.usage ? { usage: r.usage } : {}),
        })
      }
      return null
    }

    // 8. AI 퀴즈 생성 및 스키마 검증 ------------------------------------------------
    try {
      const prompt = buildQuizPrompt({ subject, content })
      let questions: QuizQuestion[] | null = null
      let model = ''
      for (let attempt = 1; attempt <= MAX_ATTEMPTS && !questions; attempt++) {
        const leaseFailure = await ensureLease()
        if (leaseFailure) return leaseFailure
        const result = await deps.generateQuiz(prompt)
        model = result.model
        const parsed = parseQuizResponse(result.text)
        if (parsed.ok) questions = parsed.questions
        else log.warn(`퀴즈 형식 오류 (${attempt}/${MAX_ATTEMPTS}): ${parsed.error}`)
      }
      if (!questions) {
        const r = await refund('AI_BAD_RESPONSE')
        return fail(502, 'AI_BAD_RESPONSE', 'AI 응답 형식이 맞지 않았다', {
          refunded: r.refunded,
          ...(r.usage ? { usage: r.usage } : {}),
        })
      }

      // 9. 퀴즈 저장 및 요청 완료 원자 처리 ----------------------------------------
      const leaseFailure = await ensureLease()
      if (leaseFailure) return leaseFailure
      const { data: saved, error: saveError } = await admin.completeQuiz({
        userId: user.id,
        requestId,
        questions,
        model,
      })
      if (saveError || !saved) {
        log.error('퀴즈 저장 실패', saveError?.message ?? 'empty complete response')
        const r = await refund('QUIZ_SAVE_FAILED')
        return fail(500, 'SERVER_ERROR', '퀴즈를 저장하지 못했다', {
          refunded: r.refunded,
          ...(r.usage ? { usage: r.usage } : {}),
        })
      }

      return json(
        {
          quiz: {
            id: saved.quiz_id,
            study_log_id: saved.study_log_id,
            questions: saved.questions,
            created_at: saved.created_at,
          },
          usage: { used: saved.used, limit },
        },
        201,
      )
    } catch (e) {
      let status = 500
      let code = 'SERVER_ERROR'
      let message = '퀴즈를 만들지 못했다'

      if (e instanceof AiError) {
        log.error(`AI 호출 실패 [${e.kind}]`, e.message)
        if (e.kind === 'rate_limited') {
          status = 503
          code = 'AI_BUSY'
          message = 'AI 사용량이 몰렸다. 잠시 후 다시 시도'
        } else if (e.kind === 'config') {
          status = 500
          code = 'AI_NOT_CONFIGURED'
          message = 'AI 설정이 없다'
        } else {
          status = 502
          code = 'AI_FAILED'
          message = 'AI가 응답하지 않았다'
        }
      } else {
        log.error('알 수 없는 오류', e instanceof Error ? e.message : e)
      }

      const r = await refund(code)
      return fail(status, code, message, {
        refunded: r.refunded,
        ...(r.usage ? { usage: r.usage } : {}),
      })
    }
  }
}
