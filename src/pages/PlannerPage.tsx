import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { AppHeader } from '@/components/layout/AppHeader'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useSession } from '@/features/auth/session'
import { signOut } from '@/features/auth/signOut'
import { addDays, kstToday } from '@/features/analytics/analytics'
import { fetchReviewSummary } from '@/features/quiz/reviewApi'
import {
  deletePlan,
  fetchLinkedMinutes,
  fetchOverduePage,
  fetchPlanDays,
  fetchPlanPage,
  PLAN_PAGE_SIZE,
  savePlan,
  type Plan,
  type PlanFilters,
} from '@/features/planner/plannerApi'
import {
  planRate,
  sumPlanDays,
  validatePlan,
  weekStart,
  type PlanInput,
} from '@/features/planner/plannerMath'
import { useNow } from '@/lib/useNow'

const card = 'rounded-xl border border-line bg-surface p-4 sm:p-6'
const priorityText: Record<number, string> = { 1: '낮음', 2: '보통', 3: '높음' }
type Data = {
  days: Awaited<ReturnType<typeof fetchPlanDays>>
  plans: Awaited<ReturnType<typeof fetchPlanPage>>
  overdue: Awaited<ReturnType<typeof fetchOverduePage>>
  linked: Map<string, number>
  review: Awaited<ReturnType<typeof fetchReviewSummary>>
}

function fromPlan(plan: Plan): PlanInput {
  return {
    title: plan.title,
    subject: plan.subject,
    details: plan.details ?? '',
    plannedDate: plan.planned_date,
    estimatedMinutes: plan.estimated_minutes,
    priority: plan.priority as 1 | 2 | 3,
    completed: plan.is_completed,
  }
}

export function PlannerPage() {
  const { session, nickname } = useSession()
  const userId = session?.user.id
  const today = kstToday(new Date(useNow(60_000)))
  const [selected, setSelected] = useState(() => kstToday())
  const [week, setWeek] = useState(() => weekStart())
  const [filters, setFilters] = useState<PlanFilters>({ subject: '', priority: '', completed: '' })
  const [page, setPage] = useState(0)
  const [overduePage, setOverduePage] = useState(0)
  const [version, setVersion] = useState(0)
  const [editing, setEditing] = useState<Plan | 'new' | null>(null)
  const [deleting, setDeleting] = useState<Plan | null>(null)
  const [busy, setBusy] = useState('')
  const [actionError, setActionError] = useState('')
  const key = `${userId}:${today}:${selected}:${week}:${filters.subject}:${filters.priority}:${filters.completed}:${page}:${overduePage}:${version}`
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
      fetchPlanDays(week, addDays(week, 6)),
      fetchPlanPage(selected, page, filters),
      fetchOverduePage(today, overduePage),
      fetchReviewSummary(),
    ])
      .then(async ([days, plans, overdue, review]) => {
        const ids = [...new Set([...plans.rows, ...overdue.rows].map((plan) => plan.id))]
        const linked = await fetchLinkedMinutes(ids)
        if (active)
          setResult({ key, status: 'ready', data: { days, plans, overdue, review, linked } })
      })
      .catch(() => {
        if (active) setResult({ key, status: 'error' })
      })
    return () => {
      active = false
    }
  }, [userId, today, selected, week, filters, page, overduePage, version, key])

  function reload() {
    setVersion((value) => value + 1)
  }
  function chooseDay(day: string) {
    setSelected(day)
    setPage(0)
  }
  function shiftWeek(amount: number) {
    const next = addDays(week, amount * 7)
    if (next < '2000-01-01' || addDays(next, 6) > '2100-12-31') return
    setWeek(next)
    chooseDay(next)
  }
  async function change(plan: Plan, changeTo: PlanInput) {
    if (busy) return
    setBusy(plan.id)
    setActionError('')
    try {
      await savePlan(plan.id, crypto.randomUUID(), plan.updated_at, changeTo)
      reload()
    } catch (error) {
      setActionError(error instanceof Error ? error.message : '계획을 저장하지 못했어요.')
    } finally {
      setBusy('')
    }
  }

  const selectedDay = data?.days.find((item) => item.date === selected)
  const weekTotals = sumPlanDays(data?.days ?? [])
  const visibleEditing =
    editing !== null && (editing === 'new' || editing.user_id === userId) ? editing : null
  const visibleDeleting = deleting?.user_id === userId ? deleting : null
  const plans = data?.plans.rows ?? []
  const overdue = data?.overdue.rows ?? []
  const renderPlan = (plan: Plan, past = false) => (
    <li key={plan.id} className="rounded-lg border border-line p-3 sm:p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-semibold [overflow-wrap:anywhere]">{plan.title}</p>
          <p className="text-xs text-ink-muted [overflow-wrap:anywhere]">
            {plan.subject} · {plan.planned_date} · 우선순위 {priorityText[plan.priority]}
          </p>
        </div>
        <span className="shrink-0 rounded-md bg-wine-50 px-2 py-1 text-xs text-wine-700">
          {plan.is_completed ? '완료' : past ? '지난 계획' : '미완료'}
        </span>
      </div>
      {plan.details && (
        <p className="mt-2 whitespace-pre-wrap text-sm [overflow-wrap:anywhere]">{plan.details}</p>
      )}
      <p className="mt-2 text-xs text-ink-muted">
        예상 {plan.estimated_minutes === null ? '미설정' : `${plan.estimated_minutes}분`} · 연결된
        실제 기록 {data?.linked.get(plan.id) ?? 0}분
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button
          variant="outline"
          disabled={!!busy}
          onClick={() => void change(plan, { ...fromPlan(plan), completed: !plan.is_completed })}
        >
          {busy === plan.id ? '저장 중…' : plan.is_completed ? '완료 취소' : '완료 처리'}
        </Button>
        <Button variant="outline" onClick={() => setEditing(plan)}>
          수정
        </Button>
        {!plan.is_completed && (
          <Button
            variant="outline"
            disabled={!!busy}
            onClick={() =>
              void change(plan, { ...fromPlan(plan), plannedDate: addDays(plan.planned_date, 1) })
            }
          >
            다음 날짜로 이동
          </Button>
        )}
        <Button asChild variant="outline">
          <Link to="/logs" state={{ planId: plan.id, ownerId: userId }}>
            이 계획으로 기록 쓰기
          </Link>
        </Button>
        <Button variant="outline" onClick={() => setDeleting(plan)}>
          삭제
        </Button>
      </div>
    </li>
  )

  return (
    <div className="min-h-dvh">
      <AppHeader rooms={[]} nickname={nickname} email={session?.user.email} onSignOut={signOut} />
      <main className="mx-auto flex max-w-[1100px] flex-col gap-5 px-3 py-6 sm:px-8 sm:py-8">
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold">학습 계획</h1>
            <p className="mt-1 text-sm text-ink-muted">계획과 실제 학습 기록을 따로 확인해요.</p>
          </div>
          <Button onClick={() => setEditing('new')}>할 일 추가</Button>
        </header>
        <nav aria-label="학습 계획 주간 이동" className={card}>
          <div className="grid grid-cols-2 items-center gap-2 sm:flex sm:justify-between">
            <Button variant="outline" onClick={() => shiftWeek(-1)} aria-label="이전 주">
              이전 주
            </Button>
            <p className="col-span-2 row-start-1 text-center text-sm font-semibold sm:order-none sm:w-auto">
              {week} ~ {addDays(week, 6)}
            </p>
            <Button variant="outline" onClick={() => shiftWeek(1)} aria-label="다음 주">
              다음 주
            </Button>
          </div>
          <div className="mt-3 grid grid-cols-7 gap-1">
            {Array.from({ length: 7 }, (_, index) => addDays(week, index)).map((day) => (
              <button
                key={day}
                type="button"
                aria-label={day}
                aria-pressed={day === selected}
                onClick={() => chooseDay(day)}
                className={`min-w-0 rounded-lg px-1 py-2 text-xs focus-visible:outline-2 focus-visible:outline-wine-700 ${day === selected ? 'bg-wine-700 text-white' : 'bg-wine-50 text-ink'}`}
              >
                <span className="block">
                  {
                    ['월', '화', '수', '목', '금', '토', '일'][
                      (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7
                    ]
                  }
                </span>
                <span className="tabular block">{day.slice(5)}</span>
                <span className="block">
                  {data?.days.find((item) => item.date === day)?.total ?? '·'}개
                </span>
              </button>
            ))}
          </div>
        </nav>
        {status === 'loading' && (
          <p role="status" className={card}>
            계획을 불러오는 중…
          </p>
        )}
        {status === 'error' && (
          <div role="alert" className={card}>
            계획을 불러오지 못했어요. <Button onClick={reload}>다시 시도</Button>
          </div>
        )}
        {data && selectedDay && (
          <>
            <section
              aria-label="선택 날짜 계획 현황"
              className="grid grid-cols-2 gap-3 lg:grid-cols-4"
            >
              {[
                ['예정 학습 시간', `${selectedDay.estimated}분`],
                ['실제 학습 시간', `${selectedDay.actual}분`],
                ['완료 항목 예상 시간', `${selectedDay.completedEstimated}분`],
                ['할 일', `${selectedDay.completed}/${selectedDay.total}개`],
                [
                  '할 일 달성률',
                  planRate(selectedDay.total, selectedDay.completed) === null
                    ? '계획 없음'
                    : `${Math.round(planRate(selectedDay.total, selectedDay.completed)!)}%`,
                ],
              ].map(([label, value]) => (
                <div key={label} className={card}>
                  <p className="text-xs text-ink-muted">{label}</p>
                  <p className="mt-2 text-xl font-bold">{value}</p>
                </div>
              ))}
            </section>
            <p className="text-xs text-ink-muted">
              이번 주 {weekTotals.completed}/{weekTotals.total}개 완료 · 예상 {weekTotals.estimated}
              분 · 실제 기록 {weekTotals.actual}분. 예상 시간 미설정 항목은 개수와 달성률에
              포함하고, 예상 시간 합계에는 더하지 않아요. 완료 체크는 실제 학습 시간을 늘리지
              않아요.
            </p>
            <section
              className={`${card} border-wine-200 bg-wine-50/40`}
              aria-label="퀴즈 복습 현황"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-bold">퀴즈 복습</h2>
                  <p className="mt-1 text-sm">
                    오늘 {data.review.today}문제 · 기한 지남 {data.review.overdue}문제
                  </p>
                </div>
                <Button asChild variant="outline">
                  <Link to="/review">복습 관리로 이동</Link>
                </Button>
              </div>
              <p className="mt-2 text-xs text-ink-muted">
                복습 문제는 일반 할 일에 중복 등록되지 않아요.
              </p>
            </section>
            <section className={card} aria-labelledby="day-plan-title">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 id="day-plan-title" className="text-lg font-bold">
                  {selected} 할 일
                </h2>
                <span className="text-sm text-ink-muted">전체 {data.plans.count}개</span>
              </div>
              <div className="mt-3 grid gap-2 sm:grid-cols-3">
                <label className="text-sm">
                  과목 필터
                  <Input
                    aria-label="과목 필터"
                    value={filters.subject}
                    onChange={(event) => {
                      setFilters({ ...filters, subject: event.target.value })
                      setPage(0)
                    }}
                    placeholder="과목명"
                    className="mt-1"
                  />
                </label>
                <label className="text-sm">
                  우선순위
                  <select
                    aria-label="우선순위 필터"
                    value={filters.priority}
                    onChange={(event) => {
                      setFilters({ ...filters, priority: event.target.value })
                      setPage(0)
                    }}
                    className="mt-1 h-10 w-full rounded-md border border-line bg-surface px-2"
                  >
                    <option value="">전체</option>
                    <option value="3">높음</option>
                    <option value="2">보통</option>
                    <option value="1">낮음</option>
                  </select>
                </label>
                <label className="text-sm">
                  완료 상태
                  <select
                    aria-label="완료 상태 필터"
                    value={filters.completed}
                    onChange={(event) => {
                      setFilters({ ...filters, completed: event.target.value })
                      setPage(0)
                    }}
                    className="mt-1 h-10 w-full rounded-md border border-line bg-surface px-2"
                  >
                    <option value="">전체</option>
                    <option value="open">미완료</option>
                    <option value="done">완료</option>
                  </select>
                </label>
              </div>
              {actionError && (
                <p role="alert" className="mt-3 text-sm text-destructive">
                  {actionError}
                </p>
              )}
              {plans.length ? (
                <ul className="mt-4 space-y-3">{plans.map((plan) => renderPlan(plan))}</ul>
              ) : (
                <p className="mt-4 text-sm text-ink-muted">
                  선택한 날짜와 조건에 맞는 계획이 없어요.
                </p>
              )}
              <div className="mt-3 flex gap-2">
                <Button variant="outline" disabled={page === 0} onClick={() => setPage(page - 1)}>
                  이전
                </Button>
                <Button
                  variant="outline"
                  disabled={(page + 1) * PLAN_PAGE_SIZE >= data.plans.count}
                  onClick={() => setPage(page + 1)}
                >
                  더 보기
                </Button>
              </div>
            </section>
            <section className={card} aria-labelledby="overdue-title">
              <h2 id="overdue-title" className="text-lg font-bold">
                지난 미완료 계획
              </h2>
              <p className="mt-1 text-xs text-ink-muted">
                자동으로 이동하지 않아요. 원하면 날짜를 바꾸거나 다음 날짜로 이동하세요.
              </p>
              {overdue.length ? (
                <ul className="mt-3 space-y-3">{overdue.map((plan) => renderPlan(plan, true))}</ul>
              ) : (
                <p className="mt-3 text-sm text-ink-muted">지난 미완료 계획이 없어요.</p>
              )}
              <div className="mt-3 flex gap-2">
                <Button
                  variant="outline"
                  disabled={overduePage === 0}
                  onClick={() => setOverduePage(overduePage - 1)}
                >
                  이전
                </Button>
                <Button
                  variant="outline"
                  disabled={(overduePage + 1) * PLAN_PAGE_SIZE >= data.overdue.count}
                  onClick={() => setOverduePage(overduePage + 1)}
                >
                  더 보기
                </Button>
              </div>
            </section>
          </>
        )}
      </main>
      {visibleEditing && (
        <PlanEditor
          key={`${userId}:${visibleEditing === 'new' ? 'new' : visibleEditing.id}`}
          plan={visibleEditing === 'new' ? null : visibleEditing}
          day={selected}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null)
            reload()
          }}
        />
      )}
      {visibleDeleting && (
        <ConfirmDialog
          open
          onOpenChange={(open) => !open && setDeleting(null)}
          title="이 계획을 지울까요?"
          description="계획만 삭제해요. 연결된 학습 기록은 보존됩니다."
          confirmLabel="삭제"
          destructive
          onConfirm={async () => {
            try {
              await deletePlan(visibleDeleting)
              setDeleting(null)
              reload()
              return null
            } catch (error) {
              return error instanceof Error ? error.message : '계획을 삭제하지 못했어요.'
            }
          }}
        />
      )}
    </div>
  )
}

function PlanEditor({
  plan,
  day,
  onClose,
  onSaved,
}: {
  plan: Plan | null
  day: string
  onClose: () => void
  onSaved: () => void
}) {
  const [input, setInput] = useState<PlanInput>(() =>
    plan
      ? fromPlan(plan)
      : {
          title: '',
          subject: '',
          details: '',
          plannedDate: day,
          estimatedMinutes: null,
          priority: 2,
          completed: false,
        },
  )
  const [id] = useState(() => plan?.id ?? crypto.randomUUID())
  const [request, setRequest] = useState(() => ({ id: crypto.randomUUID(), snapshot: '' }))
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (pending) return
    const invalid = validatePlan(input)
    if (invalid) {
      setError(invalid)
      return
    }
    const snapshot = JSON.stringify(input)
    const requestId = request.snapshot === snapshot ? request.id : crypto.randomUUID()
    setRequest({ id: requestId, snapshot })
    setPending(true)
    setError('')
    try {
      await savePlan(id, requestId, plan?.updated_at ?? null, input)
      onSaved()
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '계획을 저장하지 못했어요.')
    } finally {
      setPending(false)
    }
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !pending) onClose()
      }}
    >
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[560px]">
        <form onSubmit={(event) => void submit(event)} className="space-y-3">
          <DialogHeader>
            <DialogTitle>{plan ? '할 일 수정' : '할 일 추가'}</DialogTitle>
          </DialogHeader>
          <label className="block text-sm">
            제목
            <Input
              value={input.title}
              maxLength={120}
              onChange={(event) => setInput({ ...input, title: event.target.value })}
              className="mt-1"
            />
          </label>
          <label className="block text-sm">
            과목
            <Input
              value={input.subject}
              maxLength={40}
              onChange={(event) => setInput({ ...input, subject: event.target.value })}
              className="mt-1"
            />
          </label>
          <label className="block text-sm">
            상세 설명
            <Textarea
              value={input.details}
              maxLength={1000}
              onChange={(event) => setInput({ ...input, details: event.target.value })}
              className="mt-1"
            />
          </label>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="text-sm">
              예정 날짜
              <Input
                type="date"
                min="2000-01-01"
                max="2100-12-31"
                value={input.plannedDate}
                onChange={(event) => setInput({ ...input, plannedDate: event.target.value })}
                className="mt-1"
              />
            </label>
            <label className="text-sm">
              예상 시간(분)
              <Input
                type="number"
                min="1"
                max="720"
                value={input.estimatedMinutes ?? ''}
                onChange={(event) =>
                  setInput({
                    ...input,
                    estimatedMinutes: event.target.value === '' ? null : Number(event.target.value),
                  })
                }
                className="mt-1"
              />
            </label>
            <label className="text-sm">
              우선순위
              <select
                value={input.priority}
                onChange={(event) =>
                  setInput({ ...input, priority: Number(event.target.value) as 1 | 2 | 3 })
                }
                className="mt-1 h-10 w-full rounded-md border border-line bg-surface px-2"
              >
                <option value="1">낮음</option>
                <option value="2">보통</option>
                <option value="3">높음</option>
              </select>
            </label>
          </div>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" disabled={pending} onClick={onClose}>
              취소
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? '저장 중…' : '저장'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
