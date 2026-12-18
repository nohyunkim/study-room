import { useCallback, useEffect, useState } from 'react'
import { FunctionsHttpError } from '@supabase/supabase-js'
import { isNetworkError, NETWORK_MESSAGE } from '@/lib/networkError'
import { supabase } from '@/lib/supabase'

// AI 퀴즈: 만들기는 Edge Function(generate-quiz)으로, 읽기는 quizzes 테이블(RLS: 본인만)에서 한다.
// AI 제공사나 모델 이름은 여기서 다루지 않는다 (서버의 _shared/ai.ts만 안다).

export type QuizQuestion = {
  question: string
  choices: [string, string, string, string]
  answer_index: number
  explanation: string
}

export type Quiz = {
  id: string
  studyLogId: string
  subject: string | null
  questions: QuizQuestion[]
  createdAt: string
}

export type QuizUsage = { used: number; limit: number }

/** 서버 오류 코드 → 화면 문장 (generate-quiz/index.ts, docs/plan.md 5장) */
const MESSAGES: Record<string, string> = {
  NOT_AUTHENTICATED: '로그인이 풀렸어요. 다시 로그인해 주세요.',
  LOG_NOT_FOUND: '기록을 찾을 수 없어요. 지워진 기록일 수 있어요.',
  DAILY_LIMIT:
    '오늘 만들 수 있는 퀴즈를 모두 만들었어요. 한국 시간 자정이 지나면 다시 만들 수 있어요.',
  AI_BUSY: '지금 AI 사용량이 몰려 있어요. 1분쯤 뒤에 다시 시도해 주세요. 횟수는 차감되지 않았어요.',
  AI_BAD_RESPONSE:
    'AI가 문제를 제대로 만들지 못했어요. 다시 시도해 주세요. 횟수는 차감되지 않았어요.',
  AI_FAILED: 'AI가 응답하지 않았어요. 잠시 후 다시 시도해 주세요. 횟수는 차감되지 않았어요.',
  AI_NOT_CONFIGURED: '퀴즈 기능이 아직 준비되지 않았어요. 관리자에게 알려 주세요.',
}
const UNKNOWN = '퀴즈를 만들지 못했어요. 잠시 후 다시 시도해 주세요.'

type FnError = { error?: string; message?: string; usage?: QuizUsage }

/** 함수 오류 응답 본문을 읽는다 (4xx·5xx는 supabase-js가 FunctionsHttpError로 준다) */
async function readError(error: unknown): Promise<FnError> {
  if (error instanceof FunctionsHttpError) {
    const body = await (error.context as Response).json().catch(() => null)
    if (body && typeof body === 'object') return body as FnError
  }
  return {}
}

export type GenerateResult =
  | { ok: true; quizId: string; usage: QuizUsage }
  | { ok: false; code: string | null; message: string; usage?: QuizUsage }

/** 기록 하나로 퀴즈를 만든다. 2~10초쯤 걸린다. */
export async function generateQuiz(studyLogId: string): Promise<GenerateResult> {
  const { data, error } = await supabase.functions.invoke<{
    quiz: { id: string }
    usage: QuizUsage
  }>('generate-quiz', { body: { study_log_id: studyLogId } })
  if (isNetworkError(error)) return { ok: false, code: null, message: NETWORK_MESSAGE }
  if (error || !data) {
    const body = await readError(error)
    const code = body.error ?? null
    return { ok: false, code, message: (code && MESSAGES[code]) || UNKNOWN, usage: body.usage }
  }
  return { ok: true, quizId: data.quiz.id, usage: data.usage }
}

/** 오늘 쓴 횟수와 하루 한도. 한도는 서버 설정(AI_DAILY_LIMIT)이라 함수에 물어본다. */
export function useQuizUsage(userId: string | undefined) {
  const [usage, setUsage] = useState<QuizUsage | null>(null)
  useEffect(() => {
    if (!userId) return
    let cancelled = false
    void supabase.functions
      .invoke<{ usage: QuizUsage }>('generate-quiz', { method: 'GET' })
      .then(({ data }) => {
        if (!cancelled && data) setUsage(data.usage)
      })
    return () => {
      cancelled = true
    }
  }, [userId])
  return { usage, setUsage }
}

/** 내 퀴즈 목록 (기록별로 묶어 "지난 퀴즈"를 보여줄 때) */
export function useMyQuizzes(userId: string | undefined) {
  const [byLog, setByLog] = useState<Record<string, { id: string; createdAt: string }[]>>({})
  const [version, setVersion] = useState(0)
  const reload = useCallback(() => setVersion((v) => v + 1), [])
  useEffect(() => {
    if (!userId) return
    let cancelled = false
    void supabase
      .from('quizzes')
      .select('id, study_log_id, created_at')
      .order('created_at', { ascending: false })
      .then(({ data }) => {
        if (cancelled || !data) return
        const next: Record<string, { id: string; createdAt: string }[]> = {}
        for (const q of data)
          (next[q.study_log_id] ??= []).push({ id: q.id, createdAt: q.created_at })
        setByLog(next)
      })
    return () => {
      cancelled = true
    }
  }, [userId, version])
  return { byLog, reload }
}

/** 퀴즈 하나 (풀기 화면) */
export function useQuiz(quizId: string | undefined) {
  const [state, setState] = useState<
    { status: 'loading' } | { status: 'ready'; quiz: Quiz } | { status: 'not-found' | 'error' }
  >({ status: 'loading' })
  useEffect(() => {
    if (!quizId) return
    let cancelled = false
    void supabase
      .from('quizzes')
      .select('id, study_log_id, questions, created_at, study_log:study_logs(subject)')
      .eq('id', quizId)
      .maybeSingle()
      .then(({ data, error }) => {
        if (cancelled) return
        if (error) setState({ status: error.code === '22P02' ? 'not-found' : 'error' })
        else if (!data) setState({ status: 'not-found' })
        else
          setState({
            status: 'ready',
            quiz: {
              id: data.id,
              studyLogId: data.study_log_id,
              subject: (data.study_log as { subject: string } | null)?.subject ?? null,
              questions: data.questions as QuizQuestion[],
              createdAt: data.created_at,
            },
          })
      })
    return () => {
      cancelled = true
    }
  }, [quizId])
  return state
}
