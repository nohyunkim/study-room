import { useCallback, useEffect, useState } from 'react'
import { FunctionsHttpError } from '@supabase/supabase-js'
import { kstDayStart } from '@/lib/format'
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

/** 서버 오류 코드 → 화면 문장 (환불 성공 또는 차감 전 실패 기준) */
const MESSAGES: Record<string, string> = {
  NOT_AUTHENTICATED: '로그인이 풀렸어요. 다시 로그인해 주세요.',
  INVALID_REQUEST: '퀴즈를 만들 수 없는 기록이에요. 내용을 확인해 주세요.',
  LOG_NOT_FOUND: '기록을 찾을 수 없어요. 지워진 기록일 수 있어요.',
  DAILY_LIMIT:
    '오늘 만들 수 있는 퀴즈를 모두 만들었어요. 한국 시간 자정이 지나면 다시 만들 수 있어요.',
  REQUEST_IN_PROGRESS: '이미 이 기록으로 퀴즈를 만들고 있어요. 잠시 후 다시 확인해 주세요.',
  REQUEST_ALREADY_REFUNDED: '이전 요청이 취소되었어요. 다시 눌러 시도해 주세요.',
  REQUEST_CONFLICT: '요청이 충돌했어요. 다시 눌러 시도해 주세요.',
  USAGE_LOOKUP_FAILED: '오늘 AI 퀴즈 남은 횟수를 확인하지 못했어요.',
  AI_BUSY: '지금 AI 사용량이 몰려 있어요. 1분쯤 뒤에 다시 시도해 주세요. 횟수는 차감되지 않았어요.',
  AI_BAD_RESPONSE:
    'AI가 문제를 제대로 만들지 못했어요. 다시 시도해 주세요. 횟수는 차감되지 않았어요.',
  AI_FAILED: 'AI가 응답하지 않았어요. 잠시 후 다시 시도해 주세요. 횟수는 차감되지 않았어요.',
  AI_NOT_CONFIGURED: '퀴즈 기능이 아직 준비되지 않았어요. 관리자에게 알려 주세요.',
}

/** 환불 확인에 실패했을 때 거짓으로 "차감되지 않았다"고 안내하지 않는다 */
const UNCONFIRMED_REFUND_MESSAGES: Record<string, string> = {
  AI_BUSY:
    '지금 AI 사용량이 몰려 있어요. 횟수 복구 여부를 확인하지 못했으니 남은 횟수를 다시 확인해 주세요.',
  AI_BAD_RESPONSE:
    'AI가 문제를 제대로 만들지 못했어요. 횟수 복구 여부를 확인하지 못했으니 남은 횟수를 다시 확인해 주세요.',
  AI_FAILED:
    'AI가 응답하지 않았어요. 횟수 복구 여부를 확인하지 못했으니 남은 횟수를 다시 확인해 주세요.',
}

const UNKNOWN = '퀴즈를 만들지 못했어요. 잠시 후 다시 시도해 주세요.'
const UNKNOWN_UNCONFIRMED_REFUND =
  '퀴즈를 만들지 못했어요. 횟수 복구 여부를 확인하지 못했으니 남은 횟수를 다시 확인해 주세요.'

type FnError = { error?: string; message?: string; usage?: unknown; refunded?: boolean }

/** 서버가 돌려준 usage 모양을 검증한다. 비정상 값이면 null을 반환해 0회로 오인하지 않는다. */
export function parseQuizUsage(value: unknown): QuizUsage | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const record = value as Record<string, unknown>
  const { used, limit } = record
  if (
    typeof used !== 'number' ||
    !Number.isInteger(used) ||
    used < 0 ||
    typeof limit !== 'number' ||
    !Number.isInteger(limit) ||
    limit < 1
  ) {
    return null
  }
  return { used, limit }
}

export function quizErrorMessage(code: string | null, refunded?: boolean): string {
  if (refunded === false) {
    return (code && UNCONFIRMED_REFUND_MESSAGES[code]) || UNKNOWN_UNCONFIRMED_REFUND
  }
  return (code && MESSAGES[code]) || UNKNOWN
}

/** 함수 오류 응답 본문을 읽는다 (4xx·5xx는 supabase-js가 FunctionsHttpError로 준다) */
async function readError(error: unknown): Promise<FnError> {
  if (error instanceof FunctionsHttpError) {
    const body = await (error.context as Response).json().catch(() => null)
    if (body && typeof body === 'object') return body as FnError
  }
  return {}
}

export type UsageFetchResult =
  { ok: true; usage: QuizUsage } | { ok: false; code: string | null; message: string }

/** 오늘 사용량 조회 (SR-04: 사용 기록 없음 0회와 DB·네트워크·형식 오류를 구분한다) */
export async function fetchQuizUsage(): Promise<UsageFetchResult> {
  const { data, error } = await supabase.functions.invoke<{ usage?: unknown }>('generate-quiz', {
    method: 'GET',
  })
  if (isNetworkError(error)) {
    return { ok: false, code: null, message: NETWORK_MESSAGE }
  }
  if (error) {
    const body = await readError(error)
    const code = typeof body.error === 'string' ? body.error : null
    const message =
      code === 'NOT_AUTHENTICATED' ? MESSAGES.NOT_AUTHENTICATED : MESSAGES.USAGE_LOOKUP_FAILED
    return { ok: false, code, message }
  }
  const usage = parseQuizUsage(data?.usage)
  if (!usage) {
    return { ok: false, code: 'INVALID_RESPONSE', message: MESSAGES.USAGE_LOOKUP_FAILED }
  }
  return { ok: true, usage }
}

export type GenerateResult =
  | { ok: true; quizId: string; usage: QuizUsage }
  | {
      ok: false
      code: string | null
      message: string
      usage?: QuizUsage
      refunded?: boolean
      needsUsageRefresh?: boolean
    }

/** 기록 하나로 퀴즈를 만든다. 요청마다 고유 request_id를 보내 중복 차감·환불을 막는다. */
export async function generateQuiz(
  studyLogId: string,
  requestId: string = crypto.randomUUID(),
): Promise<GenerateResult> {
  const { data, error } = await supabase.functions.invoke<{
    quiz?: { id?: unknown }
    usage?: unknown
  }>('generate-quiz', {
    body: { study_log_id: studyLogId, request_id: requestId },
  })
  if (isNetworkError(error)) {
    return { ok: false, code: null, message: NETWORK_MESSAGE, needsUsageRefresh: true }
  }
  if (error || !data) {
    const body = await readError(error)
    const code = typeof body.error === 'string' ? body.error : null
    const usage = parseQuizUsage(body.usage) ?? undefined
    const refunded = typeof body.refunded === 'boolean' ? body.refunded : undefined
    return {
      ok: false,
      code,
      message: quizErrorMessage(code, refunded),
      usage,
      refunded,
      needsUsageRefresh: refunded === false || (!usage && code !== 'LOG_NOT_FOUND'),
    }
  }
  const quizId = typeof data.quiz?.id === 'string' ? data.quiz.id : null
  const usage = parseQuizUsage(data.usage)
  if (!quizId || !usage) {
    return {
      ok: false,
      code: 'INVALID_RESPONSE',
      message: UNKNOWN,
      needsUsageRefresh: true,
    }
  }
  return { ok: true, quizId, usage }
}

type UsageHookState = {
  userId: string | undefined
  usage: QuizUsage | null
  status: 'loading' | 'ready' | 'error'
  stale: boolean
  errorMessage: string | null
}

/** 오늘 쓴 횟수와 하루 한도. 실패 시 0회로 속이지 않고 오류·오래된 값·재시도 상태를 노출한다. */
export function useQuizUsage(userId: string | undefined) {
  const [state, setState] = useState<UsageHookState>({
    userId,
    usage: null,
    status: 'loading',
    stale: false,
    errorMessage: null,
  })
  const [version, setVersion] = useState(0)
  const reload = useCallback(() => setVersion((v) => v + 1), [])

  const setUsage = useCallback(
    (next: QuizUsage) => {
      setState({
        userId,
        usage: next,
        status: 'ready',
        stale: false,
        errorMessage: null,
      })
    },
    [userId],
  )

  useEffect(() => {
    if (!userId) return
    let cancelled = false
    void fetchQuizUsage().then((result) => {
      if (cancelled) return
      if (result.ok) {
        setState({
          userId,
          usage: result.usage,
          status: 'ready',
          stale: false,
          errorMessage: null,
        })
      } else {
        setState((prev) => {
          const cached = prev.userId === userId ? prev.usage : null
          return {
            userId,
            usage: cached,
            status: 'error',
            stale: cached !== null,
            errorMessage: result.message,
          }
        })
      }
    })
    return () => {
      cancelled = true
    }
  }, [userId, version])

  // 한국 시간 자정이 지나면 새 날짜 사용량을 자동으로 다시 확인한다.
  useEffect(() => {
    if (!userId) return
    const nextMidnight = kstDayStart(Date.now()).getTime() + 86_400_000
    const timer = window.setTimeout(() => reload(), Math.max(1, nextMidnight - Date.now() + 100))
    return () => window.clearTimeout(timer)
  }, [userId, version, reload])

  const sameUser = state.userId === userId
  return {
    usage: sameUser ? state.usage : null,
    status: sameUser ? state.status : 'loading',
    stale: sameUser ? state.stale : false,
    errorMessage: sameUser ? state.errorMessage : null,
    setUsage,
    reload,
  }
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

type QuizState =
  | { quizId: string | undefined; status: 'loading' }
  | { quizId: string | undefined; status: 'ready'; quiz: Quiz }
  | { quizId: string | undefined; status: 'not-found' | 'error' }

/** 퀴즈 하나 (풀기 화면) */
export function useQuiz(quizId: string | undefined) {
  const [state, setState] = useState<QuizState>({ quizId, status: 'loading' })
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
        if (error) setState({ quizId, status: error.code === '22P02' ? 'not-found' : 'error' })
        else if (!data) setState({ quizId, status: 'not-found' })
        else
          setState({
            quizId,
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
  return state.quizId === quizId ? state : ({ quizId, status: 'loading' } as const)
}
