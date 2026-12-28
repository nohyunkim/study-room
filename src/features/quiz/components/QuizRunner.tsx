import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowRight, Check, RotateCcw, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type { QuizQuestion } from '../quizApi'

/**
 * 한 문제씩 푼다. 보기를 고르면 바로 정답과 해설을 보여주고, 끝나면 점수와 전체 다시 보기를 보여준다.
 * 정답·오답은 색만으로 구분하지 않고 아이콘과 글자를 함께 쓴다. 키보드: 1~4로 고르기, Enter로 다음.
 * 푼 결과는 저장하지 않는다 (다시 풀기 가능).
 */
export function QuizRunner({
  questions,
  extraActions,
}: {
  questions: QuizQuestion[]
  /** 결과 화면에 덧붙일 버튼 (새 문제 만들기 등) */
  extraActions?: ReactNode
}) {
  const [answers, setAnswers] = useState<(number | null)[]>(() => questions.map(() => null))
  const [index, setIndex] = useState(0)
  const [finished, setFinished] = useState(false)

  const total = questions.length
  const current = questions[index]
  const picked = answers[index]
  const answered = picked !== null
  const isLast = index === total - 1

  function pick(choice: number) {
    if (answered) return
    setAnswers((prev) => prev.map((a, i) => (i === index ? choice : a)))
  }
  function next() {
    if (!answered) return
    if (isLast) setFinished(true)
    else setIndex((i) => i + 1)
  }
  function restart() {
    setAnswers(questions.map(() => null))
    setIndex(0)
    setFinished(false)
  }

  // 키보드로 풀기
  const handlers = useRef({ pick, next })
  useEffect(() => {
    handlers.current = { pick, next }
  })
  useEffect(() => {
    if (finished) return
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return
      const target = e.target as HTMLElement | null
      if (target?.closest('input, textarea, [role="dialog"]')) return
      if (['1', '2', '3', '4'].includes(e.key)) handlers.current.pick(Number(e.key) - 1)
      else if (e.key === 'Enter' && !(target instanceof HTMLButtonElement)) handlers.current.next()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [finished])

  // 답을 고르면 "다음" 버튼으로 초점을 옮겨 Enter·Space로 바로 넘어가게 한다
  const nextRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (answered) nextRef.current?.focus()
  }, [answered, index])

  if (finished) {
    const score = questions.filter((q, i) => answers[i] === q.answer_index).length
    return (
      <div className="flex flex-col gap-5">
        <section
          aria-labelledby="score-title"
          className="rounded-xl border border-line bg-surface px-5 py-6 text-center"
        >
          <h2 id="score-title" className="text-[15px] font-semibold text-ink-muted">
            결과
          </h2>
          <p className="tabular mt-1 text-[40px] leading-tight font-bold tracking-[-0.03em] text-ink">
            {total}문제 중 {score}개
          </p>
          <p className="mt-1 text-[15px] text-ink-muted">
            {score === total
              ? '모두 맞혔어요. 기록한 내용을 잘 기억하고 있어요.'
              : '틀린 문제의 해설을 한 번 더 읽어 보세요.'}
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <Button size="lg" variant="outline" className="h-10 px-4" onClick={restart}>
              <RotateCcw />
              다시 풀기
            </Button>
            {extraActions}
          </div>
        </section>

        <section aria-labelledby="review-title">
          <h2 id="review-title" className="mb-2 px-1 text-[15px] font-semibold text-ink">
            문제 다시 보기
          </h2>
          <ol className="divide-y divide-line rounded-xl border border-line bg-surface">
            {questions.map((q, i) => {
              const right = answers[i] === q.answer_index
              return (
                <li key={i} className="px-5 py-4">
                  <p className="flex items-start gap-2 text-[15px] font-semibold text-ink">
                    <ResultMark right={right} />
                    <span className="min-w-0 [overflow-wrap:anywhere]">
                      <span className="tabular">{i + 1}. </span>
                      {q.question}
                    </span>
                  </p>
                  <dl className="mt-2 grid gap-1 pl-7 text-[14px]">
                    <div className="flex gap-2">
                      <dt className="shrink-0 text-ink-muted">정답</dt>
                      <dd className="min-w-0 font-semibold [overflow-wrap:anywhere] text-ink">
                        <span className="tabular">{q.answer_index + 1}번 </span>
                        {q.choices[q.answer_index]}
                      </dd>
                    </div>
                    {!right && answers[i] !== null && (
                      <div className="flex gap-2">
                        <dt className="shrink-0 text-ink-muted">내 답</dt>
                        <dd className="min-w-0 [overflow-wrap:anywhere] text-ink">
                          <span className="tabular">{(answers[i] as number) + 1}번 </span>
                          {q.choices[answers[i] as number]}
                        </dd>
                      </div>
                    )}
                    <div className="flex gap-2">
                      <dt className="shrink-0 text-ink-muted">해설</dt>
                      <dd className="min-w-0 [overflow-wrap:anywhere] text-ink">{q.explanation}</dd>
                    </div>
                  </dl>
                </li>
              )
            })}
          </ol>
        </section>
      </div>
    )
  }

  return (
    <section
      aria-labelledby="question-title"
      className="flex flex-col rounded-xl border border-line bg-surface"
    >
      <header className="flex items-center justify-between gap-4 border-b border-line px-5 py-3">
        <p className="tabular text-[14px] font-semibold text-ink" aria-live="polite">
          문제 {index + 1} / {total}
        </p>
        <ol className="flex gap-1.5" aria-hidden>
          {questions.map((_, i) => (
            <li
              key={i}
              className={cn(
                'h-1.5 w-6 rounded-full',
                i < index || (i === index && answered)
                  ? 'bg-wine-700'
                  : i === index
                    ? 'bg-wine-200'
                    : 'bg-secondary',
              )}
            />
          ))}
        </ol>
      </header>

      <div className="px-5 pt-5 pb-5">
        <h2
          id="question-title"
          className="text-[19px] leading-snug font-semibold break-words text-ink"
        >
          {current.question}
        </h2>

        <ul className="mt-4 flex flex-col gap-2" aria-label="보기">
          {current.choices.map((choice, i) => {
            const isAnswer = i === current.answer_index
            const isPicked = i === picked
            const state = !answered ? 'idle' : isAnswer ? 'answer' : isPicked ? 'wrong' : 'faded'
            return (
              <li key={i}>
                <button
                  type="button"
                  onClick={() => pick(i)}
                  disabled={answered}
                  aria-pressed={isPicked}
                  className={cn(
                    'flex min-h-11 w-full items-center gap-3 rounded-lg border px-4 py-3 text-left text-[15px] transition-colors',
                    state === 'idle' &&
                      'border-line-strong bg-surface text-ink hover:border-wine-600 hover:bg-wine-50',
                    state === 'answer' && 'border-wine-700 bg-wine-50 font-semibold text-ink',
                    state === 'wrong' && 'border-destructive bg-destructive/5 text-ink',
                    state === 'faded' && 'border-line bg-surface text-ink-muted',
                  )}
                >
                  <span
                    className={cn(
                      'tabular grid size-7 shrink-0 place-items-center rounded-full text-[13px] font-bold',
                      state === 'answer'
                        ? 'bg-wine-700 text-white'
                        : state === 'wrong'
                          ? 'bg-destructive text-white'
                          : 'bg-secondary text-ink-muted',
                    )}
                    aria-hidden
                  >
                    {state === 'answer' ? (
                      <Check className="size-4" />
                    ) : state === 'wrong' ? (
                      <X className="size-4" />
                    ) : (
                      i + 1
                    )}
                  </span>
                  <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{choice}</span>
                  {state === 'answer' && (
                    <span className="shrink-0 text-[13px] font-semibold text-wine-700">정답</span>
                  )}
                  {state === 'wrong' && (
                    <span className="shrink-0 text-[13px] font-semibold text-destructive">
                      내 답
                    </span>
                  )}
                </button>
              </li>
            )
          })}
        </ul>

        {answered && (
          <div className="mt-4 rounded-lg bg-wine-50/70 px-4 py-3" role="status">
            <p className="flex items-center gap-1.5 text-[15px] font-semibold text-ink">
              <ResultMark right={picked === current.answer_index} />
              {picked === current.answer_index
                ? '맞았어요'
                : `아쉬워요. 정답은 ${current.answer_index + 1}번이에요`}
            </p>
            <p className="mt-1 pl-6.5 text-[14px] leading-relaxed text-ink">
              <span className="[overflow-wrap:anywhere]">{current.explanation}</span>
            </p>
          </div>
        )}
      </div>

      <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-3">
        <p className="text-[13px] text-ink-muted">
          {answered ? 'Enter로 넘어가요' : '보기를 누르거나 1~4 키로 고르세요'}
        </p>
        <Button
          ref={nextRef}
          size="lg"
          className="min-h-11 px-4"
          onClick={next}
          disabled={!answered}
        >
          {isLast ? '결과 보기' : '다음 문제'}
          <ArrowRight />
        </Button>
      </footer>
    </section>
  )
}

function ResultMark({ right }: { right: boolean }) {
  return right ? (
    <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-wine-700 text-white">
      <Check className="size-3.5" aria-hidden />
      <span className="sr-only">맞음</span>
    </span>
  ) : (
    <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-destructive text-white">
      <X className="size-3.5" aria-hidden />
      <span className="sr-only">틀림</span>
    </span>
  )
}
