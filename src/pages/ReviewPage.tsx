import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { AppHeader } from '@/components/layout/AppHeader'
import { Button } from '@/components/ui/button'
import { useSession } from '@/features/auth/session'
import { signOut } from '@/features/auth/signOut'
import { kstToday } from '@/features/analytics/analytics'
import { useNow } from '@/lib/useNow'
import {
  completeReview,
  fetchAttemptPage,
  fetchReviewPage,
  fetchReviewSummary,
  PAGE_SIZE,
  type ReviewFilter,
} from '@/features/quiz/reviewApi'
import { reviewStatus } from '@/features/quiz/reviewPolicy'

const card = 'rounded-xl border border-line bg-surface p-4 sm:p-6'
const statusText = {
  today: '오늘 복습',
  overdue: '기한 지남',
  upcoming: '복습 예정',
  completed: '복습 완료',
}
type Data = {
  summary: Awaited<ReturnType<typeof fetchReviewSummary>>
  attempts: Awaited<ReturnType<typeof fetchAttemptPage>>
  reviews: Awaited<ReturnType<typeof fetchReviewPage>>
}

export function ReviewPage() {
  const { session, nickname } = useSession()
  const userId = session?.user.id
  const today = kstToday(new Date(useNow(60_000)))
  const [filter, setFilter] = useState<ReviewFilter>('due')
  const [subject, setSubject] = useState('')
  const [reviewPage, setReviewPage] = useState(0)
  const [attemptPage, setAttemptPage] = useState(0)
  const [version, setVersion] = useState(0)
  const [busy, setBusy] = useState('')
  const [actionError, setActionError] = useState('')
  const key = `${userId}:${today}:${filter}:${subject}:${reviewPage}:${attemptPage}:${version}`
  const [result, setResult] = useState<{ key: string; status: 'ready' | 'error'; data?: Data }>({
    key: '',
    status: 'error',
  })
  const status = result.key === key ? result.status : 'loading'
  const data = status === 'ready' ? result.data : undefined

  useEffect(() => {
    if (!userId) return
    let active = true
    void Promise.all([
      fetchReviewSummary(),
      fetchAttemptPage(attemptPage),
      fetchReviewPage(reviewPage, filter, subject, today),
    ])
      .then(([summary, attempts, reviews]) => {
        if (active) setResult({ key, status: 'ready', data: { summary, attempts, reviews } })
      })
      .catch(() => {
        if (active) setResult({ key, status: 'error' })
      })
    return () => {
      active = false
    }
  }, [userId, today, filter, subject, reviewPage, attemptPage, version, key])

  async function markComplete(quizId: string, questionIndex: number) {
    const itemKey = `${quizId}:${questionIndex}`
    if (busy) return
    setBusy(itemKey)
    setActionError('')
    try {
      await completeReview(quizId, questionIndex)
      setVersion((value) => value + 1)
    } catch (error) {
      setActionError(error instanceof Error ? error.message : '복습 상태를 저장하지 못했어요.')
    } finally {
      setBusy('')
    }
  }

  const summary = data?.summary
  return (
    <div className="min-h-dvh">
      <AppHeader rooms={[]} nickname={nickname} email={session?.user.email} onSignOut={signOut} />
      <main className="mx-auto flex max-w-[1100px] flex-col gap-5 px-3 py-6 sm:px-8 sm:py-8">
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <Link to="/analytics" className="text-sm text-wine-700 underline">
              학습 통계
            </Link>
            <h1 className="mt-2 text-2xl font-bold text-ink">퀴즈 복습 관리</h1>
            <p className="text-sm text-ink-muted">
              저장된 문제를 다시 풀며 오답을 관리해요. 복습 일정은 규칙 기반입니다.
            </p>
          </div>
          <Link to="/logs" className="text-sm font-semibold text-wine-700 underline">
            학습 기록
          </Link>
        </header>
        {status === 'loading' && (
          <p role="status" className={card}>
            복습 현황을 불러오는 중…
          </p>
        )}
        {status === 'error' && (
          <div role="alert" className={card}>
            복습 현황을 불러오지 못했어요.{' '}
            <Button className="ml-2" onClick={() => setVersion((value) => value + 1)}>
              다시 시도
            </Button>
          </div>
        )}
        {summary && (
          <>
            <section aria-label="복습 현황" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {[
                ['전체 풀이', `${summary.attempts}회`],
                ['풀이 문제', `${summary.questions}문제`],
                ['평균 정답률', `${Math.round(summary.averageAccuracy)}%`],
                ['복습 완료', `${summary.completed}문제`],
                ['오늘 복습', `${summary.today}문제`],
                ['기한 지난 복습', `${summary.overdue}문제`],
                ['복습 예정', `${summary.upcoming}문제`],
              ].map(([label, value]) => (
                <div key={label} className={card}>
                  <p className="text-xs text-ink-muted">{label}</p>
                  <p className="mt-2 text-xl font-bold">{value}</p>
                </div>
              ))}
            </section>
            <p className="text-xs text-ink-muted">
              평균 정답률은 저장된 풀이별 정답률의 평균입니다. 첫 풀이 {summary.firstCorrect}/
              {summary.firstQuestions}문제, 반복 풀이 {summary.repeatCorrect}/
              {summary.repeatQuestions}문제를 별도로 집계합니다. 복습 날짜는 한국 날짜 기준이며 오답
              후 1일, 연속 정답 후 3일·7일로 조정합니다.
            </p>
            <section className={card} aria-labelledby="today-review-title">
              <h2 id="today-review-title" className="text-lg font-bold">
                오늘 복습할 문제
              </h2>
              <p className="mt-2 text-sm">
                오늘 {summary.today}문제 · 기한 지난 문제 {summary.overdue}개
              </p>
              <Button
                variant="outline"
                className="mt-3"
                onClick={() => {
                  setFilter('due')
                  setSubject('')
                  setReviewPage(0)
                  document.getElementById('review-list')?.scrollIntoView({ behavior: 'smooth' })
                }}
              >
                복습 문제 보기
              </Button>
            </section>
            <section className={card} aria-labelledby="subject-accuracy-title">
              <h2 id="subject-accuracy-title" className="text-lg font-bold">
                과목별 정답률
              </h2>
              {summary.subjects.length ? (
                <ul className="mt-3 space-y-2">
                  {summary.subjects.map((item) => (
                    <li key={item.subject} className="flex justify-between gap-3 text-sm">
                      <span className="min-w-0 break-all">{item.subject}</span>
                      <span className="shrink-0">
                        {item.correct}/{item.questions} ·{' '}
                        {Math.round((100 * item.correct) / item.questions)}%
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-3 text-sm text-ink-muted">아직 풀이 이력이 없어요.</p>
              )}
            </section>
            <section className={card} aria-labelledby="recent-attempts-title">
              <h2 id="recent-attempts-title" className="text-lg font-bold">
                최근 퀴즈 풀이 이력
              </h2>
              {data.attempts.rows.length ? (
                <ul className="mt-3 space-y-2">
                  {data.attempts.rows.map((attempt) => (
                    <li key={attempt.id} className="rounded-lg border border-line p-3 text-sm">
                      <div className="flex flex-wrap justify-between gap-2">
                        <span className="min-w-0 break-all font-semibold">
                          {attempt.subject} · {attempt.first_for_quiz ? '첫 풀이' : '반복 풀이'}
                        </span>
                        <span>
                          {attempt.correct_count}/{attempt.total_questions} ·{' '}
                          {Math.round(attempt.accuracy)}%
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-ink-muted">
                        {new Date(attempt.attempted_at).toLocaleString('ko-KR', {
                          timeZone: 'Asia/Seoul',
                        })}{' '}
                        · {attempt.duration_seconds}초
                        {attempt.previous_correct_count === null
                          ? ''
                          : ` · 이전 ${attempt.previous_correct_count}/${attempt.previous_total_questions}`}
                      </p>
                      <Link
                        className="mt-2 inline-block text-wine-700 underline"
                        to={`/quiz/${attempt.quiz_id}`}
                      >
                        퀴즈 다시 풀기
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-3 text-sm text-ink-muted">저장된 풀이 이력이 없어요.</p>
              )}
              <div className="mt-3 flex gap-2">
                <Button
                  variant="outline"
                  disabled={attemptPage === 0}
                  onClick={() => setAttemptPage((value) => value - 1)}
                >
                  이전
                </Button>
                <Button
                  variant="outline"
                  disabled={(attemptPage + 1) * PAGE_SIZE >= data.attempts.count}
                  onClick={() => setAttemptPage((value) => value + 1)}
                >
                  더 보기
                </Button>
              </div>
            </section>
            <section id="review-list" className={card} aria-labelledby="review-list-title">
              <h2 id="review-list-title" className="text-lg font-bold">
                오답노트
              </h2>
              <div className="mt-3 flex flex-wrap gap-2">
                <label className="text-sm">
                  과목{' '}
                  <select
                    aria-label="과목 필터"
                    className="ml-2 min-h-11 rounded-lg border border-line bg-background px-2"
                    value={subject}
                    onChange={(event) => {
                      setSubject(event.target.value)
                      setReviewPage(0)
                    }}
                  >
                    <option value="">전체</option>
                    {summary.subjects.map((item) => (
                      <option key={item.subject} value={item.subject}>
                        {item.subject}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-sm">
                  복습 상태{' '}
                  <select
                    aria-label="복습 상태 필터"
                    className="ml-2 min-h-11 rounded-lg border border-line bg-background px-2"
                    value={filter}
                    onChange={(event) => {
                      setFilter(event.target.value as ReviewFilter)
                      setReviewPage(0)
                    }}
                  >
                    <option value="all">전체 오답</option>
                    <option value="due">오늘·기한 지난 문제</option>
                    <option value="today">오늘</option>
                    <option value="overdue">기한 지남</option>
                    <option value="upcoming">예정</option>
                    <option value="completed">완료</option>
                  </select>
                </label>
              </div>
              {actionError && (
                <p role="alert" className="mt-3 text-sm text-destructive">
                  {actionError}
                </p>
              )}
              {data.reviews.rows.length ? (
                <ul className="mt-4 space-y-3">
                  {data.reviews.rows.map((item) => (
                    <li
                      key={`${item.quiz_id}:${item.question_index}`}
                      className="rounded-lg border border-line p-3 sm:p-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                        <span className="font-semibold break-all">
                          {item.subject} · {item.question_index + 1}번
                        </span>
                        <span>
                          {statusText[reviewStatus(item.due_date, item.completed_at, today)]} · 오답{' '}
                          {item.wrong_count}회
                        </span>
                      </div>
                      <p className="mt-2 font-medium [overflow-wrap:anywhere]">
                        {item.question.question}
                      </p>
                      <p className="mt-2 text-sm [overflow-wrap:anywhere]">
                        내 답: {item.question.choices[item.last_choice_index]}
                      </p>
                      <p className="text-sm [overflow-wrap:anywhere]">
                        정답: {item.question.choices[item.question.answer_index]}
                      </p>
                      <p className="mt-1 text-sm text-ink-muted [overflow-wrap:anywhere]">
                        해설: {item.question.explanation}
                      </p>
                      <p className="mt-2 text-xs text-ink-muted">
                        최근 오답{' '}
                        {new Date(item.last_wrong_at).toLocaleString('ko-KR', {
                          timeZone: 'Asia/Seoul',
                        })}
                        {item.due_date ? ` · 복습일 ${item.due_date}` : ''}
                      </p>
                      <div className="mt-3 flex flex-wrap gap-2">
                        <Button asChild variant="outline">
                          <Link to={`/quiz/${item.quiz_id}?review=${item.question_index}`}>
                            이 문제 다시 풀기
                          </Link>
                        </Button>
                        {!item.completed_at && (
                          <Button
                            variant="outline"
                            disabled={!!busy}
                            onClick={() => void markComplete(item.quiz_id, item.question_index)}
                          >
                            {busy === `${item.quiz_id}:${item.question_index}`
                              ? '저장 중…'
                              : '복습 완료 처리'}
                          </Button>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-4 text-sm text-ink-muted">조건에 맞는 오답이 없어요.</p>
              )}
              <div className="mt-3 flex gap-2">
                <Button
                  variant="outline"
                  disabled={reviewPage === 0}
                  onClick={() => setReviewPage((value) => value - 1)}
                >
                  이전
                </Button>
                <Button
                  variant="outline"
                  disabled={(reviewPage + 1) * PAGE_SIZE >= data.reviews.count}
                  onClick={() => setReviewPage((value) => value + 1)}
                >
                  더 보기
                </Button>
              </div>
            </section>
          </>
        )}
      </main>
    </div>
  )
}
