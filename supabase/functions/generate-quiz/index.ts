// generate-quiz: 내 학습 기록 하나로 AI 복습 퀴즈를 만든다 (#20)
//
// POST { study_log_id }  → 201 { quiz, usage }
// GET                    → 200 { usage }  (오늘 쓴 횟수와 하루 한도, 화면 표시용)
//
// 흐름 (docs/plan.md 5장)
// 1. Authorization 헤더의 사용자 JWT로 로그인한 사람을 확인한다.
// 2. 사용자 권한(RLS)으로 기록을 읽는다. 남의 기록이면 없는 것과 같다 → 404.
// 3. consume_ai_quota로 하루 한도를 원자적으로 차감한다. 한도에 닿았으면 → 429.
// 4. ai.ts로 퀴즈를 만들고 quizSchema로 검사한다. 형식이 틀리면 한 번 더 요청한다.
// 5. 끝내 실패하면 차감한 1회를 되돌린다. 성공하면 quizzes에 저장한다 (service role).
//
// 오류 응답은 { error: 코드, message } 모양이다. 화면은 코드를 보고 안내 문장을 고른다.

import { createClient } from 'npm:@supabase/supabase-js@2'
import { AiError, generateQuiz } from '../_shared/ai.ts'
import { corsHeaders, json } from '../_shared/cors.ts'
import { parseQuizResponse, type QuizQuestion } from '../_shared/quizSchema.ts'
import { buildQuizPrompt } from './prompt.ts'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? ''
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
const DEFAULT_DAILY_LIMIT = 5
const MAX_ATTEMPTS = 2

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function dailyLimit() {
  const n = Number(Deno.env.get('AI_DAILY_LIMIT') ?? DEFAULT_DAILY_LIMIT)
  return Number.isInteger(n) && n >= 1 ? n : DEFAULT_DAILY_LIMIT
}

/** 한국 날짜 "2026-12-19" (ai_usage.usage_date와 같은 기준) */
function kstToday() {
  return new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10)
}

const fail = (status: number, error: string, message: string, extra: object = {}) =>
  json({ error, message, ...extra }, status)

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'GET' && req.method !== 'POST') {
    return fail(405, 'METHOD_NOT_ALLOWED', 'GET 또는 POST만 받는다')
  }

  // 1. 로그인 확인 --------------------------------------------------------------
  const authorization = req.headers.get('Authorization') ?? ''
  const token = authorization.replace(/^Bearer\s+/i, '')
  if (!token) return fail(401, 'NOT_AUTHENTICATED', '로그인이 필요하다')

  const userClient = createClient(SUPABASE_URL, ANON_KEY, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data: userData } = await userClient.auth.getUser(token)
  const user = userData.user
  if (!user) return fail(401, 'NOT_AUTHENTICATED', '로그인이 필요하다')

  const limit = dailyLimit()

  // 오늘 사용량 (본인 것만 읽히는 RLS) ------------------------------------------------
  if (req.method === 'GET') {
    const { data } = await userClient
      .from('ai_usage')
      .select('count')
      .eq('usage_date', kstToday())
      .maybeSingle()
    return json({ usage: { used: data?.count ?? 0, limit } })
  }

  // 2. 요청 확인, 기록 읽기 ------------------------------------------------------------
  const body = await req.json().catch(() => null)
  const studyLogId = body?.study_log_id
  if (typeof studyLogId !== 'string' || !UUID.test(studyLogId)) {
    return fail(400, 'INVALID_REQUEST', 'study_log_id(uuid)가 필요하다')
  }

  const { data: log, error: logError } = await userClient
    .from('study_logs')
    .select('id, subject, content')
    .eq('id', studyLogId)
    .maybeSingle()
  if (logError) {
    console.error('기록 조회 실패', logError.message)
    return fail(500, 'SERVER_ERROR', '기록을 읽지 못했다')
  }
  if (!log) return fail(404, 'LOG_NOT_FOUND', '기록이 없거나 내 기록이 아니다')

  // 3. 하루 한도 차감 (service role 전용 함수) -------------------------------------------
  const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const usageDate = kstToday()
  const { data: used, error: quotaError } = await admin.rpc('consume_ai_quota', {
    p_user_id: user.id,
    p_limit: limit,
  })
  if (quotaError) {
    console.error('한도 차감 실패', quotaError.message)
    return fail(500, 'SERVER_ERROR', '사용량을 확인하지 못했다')
  }
  if (used === null) {
    return fail(429, 'DAILY_LIMIT', '오늘 퀴즈를 만들 수 있는 횟수를 다 썼다', {
      usage: { used: limit, limit },
    })
  }

  const refund = async () => {
    const { error } = await admin.rpc('refund_ai_quota', {
      p_user_id: user.id,
      p_usage_date: usageDate,
    })
    if (error) console.error('한도 되돌리기 실패', error.message)
  }

  // 4. 퀴즈 만들기 -----------------------------------------------------------------
  try {
    const prompt = buildQuizPrompt(log)
    let questions: QuizQuestion[] | null = null
    let model = ''
    for (let attempt = 1; attempt <= MAX_ATTEMPTS && !questions; attempt++) {
      const result = await generateQuiz(prompt)
      model = result.model
      const parsed = parseQuizResponse(result.text)
      if (parsed.ok) questions = parsed.questions
      else console.warn(`퀴즈 형식 오류 (${attempt}/${MAX_ATTEMPTS}): ${parsed.error}`)
    }
    if (!questions) {
      await refund()
      return fail(502, 'AI_BAD_RESPONSE', 'AI 응답 형식이 맞지 않았다', {
        usage: { used: used - 1, limit },
      })
    }

    // 5. 저장 ---------------------------------------------------------------------
    const { data: quiz, error: saveError } = await admin
      .from('quizzes')
      .insert({ user_id: user.id, study_log_id: log.id, questions, model })
      .select('id, study_log_id, questions, created_at')
      .single()
    if (saveError || !quiz) {
      console.error('퀴즈 저장 실패', saveError?.message)
      await refund()
      return fail(500, 'SERVER_ERROR', '퀴즈를 저장하지 못했다', {
        usage: { used: used - 1, limit },
      })
    }
    return json({ quiz, usage: { used, limit } }, 201)
  } catch (e) {
    await refund()
    const usage = { used: used - 1, limit }
    if (e instanceof AiError) {
      // 메시지에 키는 들어 있지 않다 (ai.ts)
      console.error(`AI 호출 실패 [${e.kind}]`, e.message)
      if (e.kind === 'rate_limited') {
        return fail(503, 'AI_BUSY', 'AI 사용량이 몰렸다. 잠시 후 다시 시도', { usage })
      }
      if (e.kind === 'config') return fail(500, 'AI_NOT_CONFIGURED', 'AI 설정이 없다', { usage })
      return fail(502, 'AI_FAILED', 'AI가 응답하지 않았다', { usage })
    }
    console.error('알 수 없는 오류', e instanceof Error ? e.message : e)
    return fail(500, 'SERVER_ERROR', '퀴즈를 만들지 못했다', { usage })
  }
})
