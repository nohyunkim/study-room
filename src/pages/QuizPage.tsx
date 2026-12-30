import { ArrowLeft, Loader2, RefreshCw, Sparkles } from 'lucide-react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { AppHeader } from '@/components/layout/AppHeader'
import { Button } from '@/components/ui/button'
import { signOut } from '@/features/auth/signOut'
import { useSession } from '@/features/auth/session'
import { QuizRunner } from '@/features/quiz/components/QuizRunner'
import { useQuiz, useQuizUsage } from '@/features/quiz/quizApi'
import { useGenerateQuiz } from '@/features/quiz/useGenerateQuiz'
import { submitAttempt } from '@/features/quiz/reviewApi'
import { useMyRooms } from '@/features/rooms/useMyRooms'
import { formatDay } from '@/lib/format'
import { useNow } from '@/lib/useNow'

/** 퀴즈 풀기: 내 학습 기록으로 만든 문제를 한 문제씩 푼다 */
export function QuizPage() {
  const { quizId } = useParams()
  const [searchParams] = useSearchParams()
  const reviewParam = searchParams.get('review')
  const reviewMode = reviewParam !== null
  const navigate = useNavigate()
  const { session, nickname } = useSession()
  const userId = session?.user.id
  const myRooms = useMyRooms(userId)
  const state = useQuiz(quizId)
  const quizUsage = useQuizUsage(reviewMode ? undefined : userId)
  const generator = useGenerateQuiz(quizUsage.setUsage, quizUsage.reload)
  const now = useNow(60_000)

  const left = quizUsage.usage ? Math.max(quizUsage.usage.limit - quizUsage.usage.used, 0) : null
  const requestedIndices =
    reviewParam?.split(',').map((part) => (/^(0|[1-9][0-9]*)$/.test(part) ? Number(part) : -1)) ??
    []
  const validReview =
    !reviewMode ||
    (requestedIndices.length > 0 &&
      requestedIndices.length <= 10 &&
      requestedIndices.every(
        (value) =>
          Number.isInteger(value) &&
          value >= 0 &&
          value < (state.status === 'ready' ? state.quiz.questions.length : 10),
      ) &&
      new Set(requestedIndices).size === requestedIndices.length)
  const questionIndices =
    state.status === 'ready'
      ? reviewMode
        ? [...requestedIndices].sort((a, b) => a - b)
        : state.quiz.questions.map((_, index) => index)
      : []

  return (
    <div className="min-h-dvh">
      <AppHeader
        rooms={myRooms.rooms.map((r) => ({ id: r.id, name: r.name }))}
        nickname={nickname}
        email={session?.user.email}
        onSignOut={signOut}
        onCreateRoom={() => navigate('/', { state: { openCreate: true } })}
        current="logs"
      />

      <main className="mx-auto flex max-w-[720px] flex-col gap-5 px-4 py-6 sm:px-8 sm:py-8">
        <Link
          to="/logs"
          className="inline-flex items-center gap-1 self-start text-[14px] font-semibold text-wine-700 underline-offset-4 hover:underline"
        >
          <ArrowLeft className="size-4" aria-hidden />
          학습 기록
        </Link>

        {state.status === 'loading' ? (
          <div className="flex flex-col gap-3" aria-busy>
            <div className="h-9 w-2/3 animate-pulse rounded-lg bg-wine-50" />
            <div className="h-80 animate-pulse rounded-xl bg-wine-50" />
          </div>
        ) : state.status !== 'ready' ? (
          <div
            className="rounded-xl border border-line bg-surface px-5 py-12 text-center"
            role="alert"
          >
            <h1 className="text-[18px] font-semibold text-ink">
              {state.status === 'error' ? '퀴즈를 불러오지 못했어요' : '퀴즈를 찾을 수 없어요'}
            </h1>
            <p className="mt-1 text-[14px] text-ink-muted">
              {state.status === 'error'
                ? '인터넷 연결을 확인하고 다시 시도해 주세요.'
                : '기록과 함께 지워졌거나 내 퀴즈가 아닐 수 있어요.'}
            </p>
            {state.status === 'error' && (
              <Button
                variant="outline"
                size="lg"
                className="mt-4 h-10 px-4"
                onClick={() => window.location.reload()}
              >
                <RefreshCw />
                다시 불러오기
              </Button>
            )}
          </div>
        ) : (
          <>
            <div>
              <h1 className="text-[28px] leading-tight font-bold tracking-[-0.02em] break-words text-ink">
                {state.quiz.subject ? `${state.quiz.subject} 복습 퀴즈` : '복습 퀴즈'}
              </h1>
              <p className="tabular mt-1 text-[14px] text-ink-muted">
                {madeOn(formatDay(Date.parse(state.quiz.createdAt), now))} 만든 문제 ·{' '}
                {state.quiz.questions.length}문제
              </p>
              {!reviewMode && quizUsage.status === 'error' && (
                <div
                  role="alert"
                  className="mt-2 flex flex-wrap items-center gap-2 text-[13px] text-destructive"
                >
                  <span className="tabular">
                    {quizUsage.stale && left !== null
                      ? `이전 기준 오늘 ${left}회 남음 · 최신 사용량을 확인하지 못했어요.`
                      : (quizUsage.errorMessage ?? '오늘 AI 퀴즈 남은 횟수를 확인하지 못했어요.')}
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-7 px-2.5 text-[12px]"
                    onClick={quizUsage.reload}
                  >
                    다시 확인
                  </Button>
                </div>
              )}
            </div>
            {!validReview ? (
              <p role="alert" className="rounded-xl border border-line bg-surface p-5">
                복습할 문제를 찾을 수 없어요. 오답노트에서 다시 선택해 주세요.
              </p>
            ) : (
              <QuizRunner
                key={`${userId}:${state.quiz.id}:${reviewParam ?? 'full'}`}
                questions={questionIndices.map((index) => state.quiz.questions[index])}
                questionIndices={questionIndices}
                onSubmit={(attemptId, answers, durationSeconds) =>
                  submitAttempt({
                    attemptId,
                    quizId: state.quiz.id,
                    mode: reviewMode ? 'review' : 'full',
                    answers,
                    durationSeconds,
                  })
                }
                extraActions={
                  reviewMode ? undefined : (
                    <Button
                      size="lg"
                      className="h-10 px-4"
                      disabled={generator.pendingLogId !== null || (!quizUsage.stale && left === 0)}
                      onClick={() => generator.run(state.quiz.studyLogId)}
                    >
                      {generator.pendingLogId ? (
                        <Loader2 className="animate-spin" aria-hidden />
                      ) : (
                        <Sparkles />
                      )}
                      {generator.pendingLogId
                        ? '새 문제를 만드는 중…'
                        : left === null
                          ? '새 문제 만들기'
                          : quizUsage.stale
                            ? `새 문제 만들기 (이전 기준 ${left}회)`
                            : `새 문제 만들기 (오늘 ${left}회 남음)`}
                    </Button>
                  )
                }
              />
            )}
          </>
        )}
      </main>
    </div>
  )
}

/** "오늘 만든", "어제 만든", "12월 19일 (토)에 만든" */
function madeOn(day: string) {
  return day === '오늘' || day === '어제' ? day : `${day}에`
}
