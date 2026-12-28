// generate-quiz: 내 학습 기록 하나로 AI 복습 퀴즈를 만든다 (#20, #65)
//
// GET                                → 200 { usage } | 503 USAGE_LOOKUP_FAILED
// POST { study_log_id, request_id? } → 201 { quiz, usage } | 200 { quiz, usage, deduplicated: true }
//
// 실제 요청 처리 로직은 handler.ts에 분리해 Deno Edge Runtime과 Vitest가 동일 코드를 검증한다.

import { createClient } from 'npm:@supabase/supabase-js@2'
import { generateQuiz, isAiConfigured } from '../_shared/ai.ts'
import type { QuizQuestion } from '../_shared/quizSchema.ts'
import {
  createGenerateQuizHandler,
  DEFAULT_DAILY_LIMIT,
  type CompleteRow,
  type RefundRow,
  type ReserveRow,
  type SavedQuizRow,
  type StudyLogRow,
  type UsageRow,
} from './handler.ts'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? ''
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''

function dailyLimit() {
  const n = Number(Deno.env.get('AI_DAILY_LIMIT') ?? DEFAULT_DAILY_LIMIT)
  return Number.isInteger(n) && n >= 1 ? n : DEFAULT_DAILY_LIMIT
}

const handleRequest = createGenerateQuizHandler({
  dailyLimit,
  isAiConfigured: () => isAiConfigured(),
  generateQuiz: (prompt) => generateQuiz(prompt),
  createUserClient: (authorization) => {
    const client = createClient(SUPABASE_URL, ANON_KEY, {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false, autoRefreshToken: false },
    })
    return {
      async getUser(token) {
        const { data, error } = await client.auth.getUser(token)
        return { user: data.user ? { id: data.user.id } : null, error }
      },
      async getMyAiUsage() {
        const { data, error } = await client.rpc('get_my_ai_usage').single()
        return { data: (data as UsageRow | null) ?? null, error }
      },
      async getStudyLog(studyLogId) {
        const { data, error } = await client
          .from('study_logs')
          .select('id, subject, content')
          .eq('id', studyLogId)
          .maybeSingle()
        return { data: (data as StudyLogRow | null) ?? null, error }
      },
    }
  },
  createAdminClient: () => {
    const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    })
    return {
      async renewLease({ userId, requestId }) {
        const { data, error } = await admin.rpc('renew_ai_quota_lease', {
          p_user_id: userId,
          p_request_id: requestId,
        })
        return { data, error }
      },
      async reserveQuota({ userId, studyLogId, requestId, limit }) {
        const { data, error } = await admin
          .rpc('reserve_ai_quota', {
            p_user_id: userId,
            p_study_log_id: studyLogId,
            p_request_id: requestId,
            p_limit: limit,
          })
          .single()
        return { data: (data as ReserveRow | null) ?? null, error }
      },
      async completeQuiz({ userId, requestId, questions, model }) {
        const { data, error } = await admin
          .rpc('complete_ai_quiz_request', {
            p_user_id: userId,
            p_request_id: requestId,
            p_questions: questions as QuizQuestion[],
            p_model: model,
          })
          .single()
        return { data: (data as CompleteRow | null) ?? null, error }
      },
      async refundQuota({ userId, requestId, reason }) {
        const { data, error } = await admin
          .rpc('refund_ai_quota_request', {
            p_user_id: userId,
            p_request_id: requestId,
            p_reason: reason,
          })
          .single()
        return { data: (data as RefundRow | null) ?? null, error }
      },
      async getQuizById(userId, quizId) {
        const { data, error } = await admin
          .from('quizzes')
          .select('id, study_log_id, questions, created_at')
          .eq('id', quizId)
          .eq('user_id', userId)
          .maybeSingle()
        return { data: (data as SavedQuizRow | null) ?? null, error }
      },
    }
  },
})

Deno.serve(handleRequest)
