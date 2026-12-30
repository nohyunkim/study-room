import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { AppHeader } from '@/components/layout/AppHeader'
import { Button } from '@/components/ui/button'
import { useSession } from '@/features/auth/session'
import { signOut } from '@/features/auth/signOut'
import { useDailyGoal } from '@/features/study-logs/dailyGoal'
import { supabase } from '@/lib/supabase'
import { formatMinutes } from '@/lib/format'
import { useNow } from '@/lib/useNow'
import { fetchReviewSummary, type ReviewSummary } from '@/features/quiz/reviewApi'
import { cursorFilter, mergePage, pageResult } from '@/features/study-logs/logPage'
import {
  addDays,
  addMonths,
  kstToday,
  metrics,
  monthEnd,
  monthStart,
  parseDay,
  rangeFor,
  validRange,
  type Analytics,
  type Day,
} from '@/features/analytics/analytics'

const periods = [
  ['week', '이번 주'],
  ['lastWeek', '지난주'],
  ['month', '이번 달'],
  ['lastMonth', '지난달'],
  ['7', '최근 7일'],
  ['30', '최근 30일'],
  ['custom', '사용자 지정'],
] as const
const card = 'rounded-xl border border-line bg-surface p-4 sm:p-6'
const kstBoundary = (day: string) => new Date(`${day}T00:00:00+09:00`).toISOString()
const label = (day: string) => `${Number(day.slice(5, 7))}월 ${Number(day.slice(8))}일`
const time = (value: number) => formatMinutes(Math.round(value))

type Detail = {
  id: string
  subject: string
  content: string
  duration_min: number
  created_at: string
}
const DETAIL_PAGE_SIZE = 100
const detailPage = (rows: Detail[]) =>
  pageResult(
    rows.map((row) => ({ ...row, createdAt: row.created_at })),
    DETAIL_PAGE_SIZE,
  )
type LoadState = 'loading' | 'ready' | 'error'
type Resource<T> = { key: string; status: LoadState; value: T }
type DetailResource = Resource<{
  rows: Detail[]
  hasMore: boolean
  loadingMore: boolean
  moreError: boolean
}>
export function AnalyticsPage() {
  const { session, nickname } = useSession()
  const userId = session?.user.id
  const today = kstToday(new Date(useNow(60_000)))
  const goal = useDailyGoal(userId)
  const [period, setPeriod] = useState('week')
  const [custom, setCustom] = useState(() => ({ start: addDays(kstToday(), -6), end: kstToday() }))
  const range = rangeFor(period, today, custom)
  const valid = validRange(range.start, range.end, today)
  const [analyticsResult, setAnalyticsResult] = useState<Resource<Analytics | null>>({
    key: '',
    status: 'loading',
    value: null,
  })
  const [retry, setRetry] = useState(0)
  const [month, setMonth] = useState(() => monthStart(kstToday()))
  const [calendarResult, setCalendarResult] = useState<Resource<Day[]>>({
    key: '',
    status: 'loading',
    value: [],
  })
  const [selected, setSelected] = useState(() => kstToday())
  const [detailResult, setDetailResult] = useState<DetailResource>({
    key: '',
    status: 'loading',
    value: { rows: [], hasMore: false, loadingMore: false, moreError: false },
  })
  const [detailRetry, setDetailRetry] = useState(0)
  const [quizVersion, setQuizVersion] = useState(0)
  const [quizResult, setQuizResult] = useState<{
    key: string
    status: 'ready' | 'error'
    value: ReviewSummary | null
  }>({ key: '', status: 'error', value: null })
  const quizKey = `${userId}:${quizVersion}`
  useEffect(() => {
    if (!userId) return
    let active = true
    void fetchReviewSummary()
      .then((value) => {
        if (active) setQuizResult({ key: quizKey, status: 'ready', value })
      })
      .catch(() => {
        if (active) setQuizResult({ key: quizKey, status: 'error', value: null })
      })
    return () => {
      active = false
    }
  }, [userId, quizVersion, quizKey])
  const analyticsKey = `${userId}:${range.start}:${range.end}:${retry}`
  const calendarKey = `${userId}:${month}:${today}:${retry}`
  const detailKey = `${userId}:${selected}:${detailRetry}`
  const state = analyticsResult.key === analyticsKey ? analyticsResult.status : 'loading'
  const calendarState = calendarResult.key === calendarKey ? calendarResult.status : 'loading'
  const detailState = detailResult.key === detailKey ? detailResult.status : 'loading'

  useEffect(() => {
    if (!userId || !valid) return
    let active = true
    void supabase
      .rpc('study_analytics', { p_start: range.start, p_end: range.end })
      .then(({ data, error }) => {
        if (!active) return
        setAnalyticsResult({
          key: analyticsKey,
          status: error || !data ? 'error' : 'ready',
          value: error || !data ? null : (data as unknown as Analytics),
        })
      })
    return () => {
      active = false
    }
  }, [userId, range.start, range.end, valid, retry, analyticsKey])

  useEffect(() => {
    if (!userId) return
    let active = true
    const end = monthEnd(month) > today ? today : monthEnd(month)
    if (month > today) {
      return
    }
    void supabase.rpc('study_analytics', { p_start: month, p_end: end }).then(({ data, error }) => {
      if (!active) return
      setCalendarResult({
        key: calendarKey,
        status: error || !data ? 'error' : 'ready',
        value: error || !data ? [] : (data as unknown as Analytics).days,
      })
    })
    return () => {
      active = false
    }
  }, [userId, month, today, retry, calendarKey])

  useEffect(() => {
    if (!userId || selected > today) return
    let active = true
    void supabase
      .from('study_logs')
      .select('id, subject, content, duration_min, created_at')
      .gte('created_at', kstBoundary(selected))
      .lt('created_at', kstBoundary(addDays(selected, 1)))
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .limit(DETAIL_PAGE_SIZE + 1)
      .then(({ data, error }) => {
        if (!active) return
        const page = detailPage(data ?? [])
        setDetailResult({
          key: detailKey,
          status: error ? 'error' : 'ready',
          value: {
            rows: page.rows,
            hasMore: page.hasMore,
            loadingMore: false,
            moreError: false,
          },
        })
      })
    return () => {
      active = false
    }
  }, [userId, selected, today, detailRetry, detailKey])

  async function loadMoreDetails() {
    if (detailState !== 'ready' || !detailResult.value.hasMore || detailResult.value.loadingMore)
      return
    const requestKey = detailKey
    const last = detailResult.value.rows.at(-1)!
    setDetailResult((prev) =>
      prev.key === requestKey
        ? { ...prev, value: { ...prev.value, loadingMore: true, moreError: false } }
        : prev,
    )
    const { data, error } = await supabase
      .from('study_logs')
      .select('id, subject, content, duration_min, created_at')
      .gte('created_at', kstBoundary(selected))
      .lt('created_at', kstBoundary(addDays(selected, 1)))
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .or(cursorFilter({ createdAt: last.created_at, id: last.id }))
      .limit(DETAIL_PAGE_SIZE + 1)
    const page = detailPage(data ?? [])
    setDetailResult((prev) =>
      prev.key !== requestKey
        ? prev
        : {
            ...prev,
            value: {
              rows: error
                ? prev.value.rows
                : mergePage(
                    prev.value.rows.map((row) => ({ ...row, createdAt: row.created_at })),
                    page.rows,
                  ),
              hasMore: error ? prev.value.hasMore : page.hasMore,
              loadingMore: false,
              moreError: !!error,
            },
          },
    )
  }

  const goalMinutes = goal.minutes ?? 0
  const data = valid && state === 'ready' ? analyticsResult.value : null
  const stats =
    data && goalMinutes && goal.status === 'ready' ? metrics(data, goalMinutes, today) : null
  const trendMax = Math.max(
    1,
    goalMinutes,
    ...(data?.days ?? []).map((day) => day.minutes),
    ...(data?.previousDays ?? []).map((day) => day.minutes),
  )
  const currentCalendar = calendarState === 'ready' ? calendarResult.value : []
  const currentDetails = detailState === 'ready' ? detailResult.value.rows : []
  const calendarMap = new Map(currentCalendar.map((day) => [day.date, day]))
  const offset = (parseDay(month)!.getUTCDay() + 6) % 7
  const last = Number(monthEnd(month).slice(-2))
  const maxDaily = Math.max(1, ...currentCalendar.map((day) => day.minutes))
  const selectedSummary = calendarMap.get(selected)

  return (
    <div className="min-h-dvh">
      <AppHeader rooms={[]} nickname={nickname} email={session?.user.email} onSignOut={signOut} />
      <main className="mx-auto flex max-w-[1100px] flex-col gap-5 px-3 py-6 sm:px-8 sm:py-8">
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <Link to="/" className="text-sm text-wine-700 underline">
              대시보드
            </Link>
            <h1 className="mt-2 text-2xl font-bold text-ink">학습 통계</h1>
            <p className="text-sm text-ink-muted">한국 시간 기준 · 학습 기록 작성일로 집계</p>
          </div>
          <Link to="/logs" className="text-sm font-semibold text-wine-700 underline">
            학습 기록 보기
          </Link>
        </header>

        <section className={card} aria-label="퀴즈 성과">
          <div className="flex flex-wrap justify-between gap-2">
            <h2 className="font-bold">퀴즈 성과</h2>
            <Link to="/review" className="text-sm font-semibold text-wine-700 underline">
              오답노트·복습 관리
            </Link>
          </div>
          {quizResult.key !== quizKey ? (
            <p role="status" className="mt-2 text-sm">
              퀴즈 성과를 불러오는 중…
            </p>
          ) : quizResult.status === 'error' ? (
            <p role="alert" className="mt-2 text-sm">
              퀴즈 성과를 불러오지 못했어요.{' '}
              <button
                className="text-wine-700 underline"
                onClick={() => setQuizVersion((value) => value + 1)}
              >
                다시 시도
              </button>
            </p>
          ) : (
            <p className="mt-2 text-sm">
              전체 풀이 {quizResult.value!.attempts}회 · 평균 정답률{' '}
              {Math.round(quizResult.value!.averageAccuracy)}% · 복습할 문제{' '}
              {quizResult.value!.today + quizResult.value!.overdue}개
            </p>
          )}
          <p className="mt-1 text-xs text-ink-muted">
            퀴즈 성과는 저장된 풀이 기준이며 위 학습 시간 집계에는 포함되지 않습니다.
          </p>
        </section>

        <section className={card} aria-label="조회 기간">
          <label htmlFor="analytics-period" className="mb-2 block text-sm font-semibold">
            기간 선택
          </label>
          <select
            id="analytics-period"
            value={period}
            onChange={(e) => setPeriod(e.target.value)}
            className="min-h-11 w-full rounded-lg border border-line bg-background px-3 sm:max-w-64"
          >
            {periods.map(([value, title]) => (
              <option key={value} value={value}>
                {title}
              </option>
            ))}
          </select>
          {period === 'custom' && (
            <div className="mt-3 flex flex-wrap gap-3">
              <label className="text-sm">
                시작일{' '}
                <input
                  aria-label="시작일"
                  type="date"
                  value={custom.start}
                  max={today}
                  onChange={(e) => setCustom((v) => ({ ...v, start: e.target.value }))}
                  className="ml-2 min-h-11 rounded-lg border border-line bg-background px-2"
                />
              </label>
              <label className="text-sm">
                종료일{' '}
                <input
                  aria-label="종료일"
                  type="date"
                  value={custom.end}
                  max={today}
                  onChange={(e) => setCustom((v) => ({ ...v, end: e.target.value }))}
                  className="ml-2 min-h-11 rounded-lg border border-line bg-background px-2"
                />
              </label>
            </div>
          )}
          {!valid ? (
            <p role="alert" className="mt-2 text-sm text-wine-700">
              오늘까지의 올바른 날짜를 366일 이내로 선택해 주세요.
            </p>
          ) : (
            <p className="mt-2 text-sm text-ink-muted">
              {range.start} ~ {range.end} · 이전 동일 일수와 비교
            </p>
          )}
        </section>

        {valid && state === 'loading' && (
          <p role="status" className={card}>
            학습 통계를 불러오는 중…
          </p>
        )}
        {valid && state === 'error' && (
          <div role="alert" className={card}>
            <p>학습 통계를 불러오지 못했습니다. 연결과 로그인 상태를 확인해 주세요.</p>
            <Button className="mt-3" onClick={() => setRetry((v) => v + 1)}>
              다시 시도
            </Button>
          </div>
        )}
        {valid && state === 'ready' && goal.status === 'loading' && (
          <p role="status" className={card}>
            일일 목표를 불러오는 중…
          </p>
        )}
        {valid && state === 'ready' && goal.status === 'error' && (
          <div role="alert" className={card}>
            일일 목표를 불러오지 못했습니다.{' '}
            <Button className="ml-2" onClick={goal.reload}>
              다시 시도
            </Button>
          </div>
        )}
        {state === 'ready' && data && stats && (
          <>
            <section aria-label="주요 학습 지표" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {[
                ['총 학습 시간', time(stats.total)],
                ['일평균 (조회 날짜 전체)', time(stats.average)],
                ['학습한 날', `${stats.studied}일`],
                ['현재 연속 학습', `${data.currentStreak}일`],
                ['최고 연속 학습', `${data.bestStreak}일`],
                ['목표 달성일', `${stats.achieved}일`],
                [
                  '목표 달성률',
                  stats.achievementRate === null
                    ? '산정 전'
                    : `${Math.round(stats.achievementRate)}%`,
                ],
                [
                  '이전 기간 대비',
                  data.previousMinutes === 0
                    ? '비교 불가'
                    : `${stats.change! > 0 ? '+' : ''}${stats.change!.toFixed(1)}%`,
                ],
              ].map(([title, value]) => (
                <div key={title} className={card}>
                  <p className="text-xs text-ink-muted sm:text-sm">{title}</p>
                  <p className="mt-2 text-lg font-bold text-ink sm:text-xl">{value}</p>
                </div>
              ))}
            </section>
            <p className="text-xs text-ink-muted">
              일평균은 조회 기간의 오늘을 포함한 {data.days.length}일로 총 시간을 나눈 값입니다.
              연속 학습은 하루 1분 이상 기록한 날짜가 이어진 횟수입니다. 오늘 기록이 없으면 어제까지
              유지합니다. 목표 달성률은 종료된 날짜와 오늘 목표를 이미 달성한 경우만 대상으로
              계산합니다 ({stats.achieved}/{stats.eligibleCount}일). 현재 목표 {goal.minutes}분을
              기준으로 하며 과거 목표 이력은 반영하지 않습니다. 이전 기간: {data.previousStart} ~{' '}
              {data.previousEnd} ({time(data.previousMinutes)}).
            </p>
            {stats.total === 0 && <p className={card}>이 기간에는 학습 기록이 없습니다.</p>}
            <section className={card} aria-labelledby="trend-title">
              <h2 id="trend-title" className="text-lg font-bold">
                일별 학습 시간
              </h2>
              <p className="mt-1 text-xs text-ink-muted">
                진한 막대: 선택 기간 · 연한 막대: 이전 동일 기간의 같은 순서 날짜 · 점선: 현재 일일
                목표 {goal.minutes}분
              </p>
              <div className="mt-3 flex flex-wrap gap-4 text-sm" aria-label="기간별 학습량 비교">
                <span>선택 기간 {time(stats.total)}</span>
                <span>이전 동일 기간 {time(data.previousMinutes)}</span>
              </div>
              <div className="mt-5 overflow-x-auto pb-2">
                <div className="relative flex h-44 min-w-max items-end gap-1 border-b border-line">
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute right-0 left-0 border-t-2 border-dashed border-wine-700/70"
                    style={{
                      bottom: `${19 + (goalMinutes / trendMax) * 130}px`,
                    }}
                  />
                  {data.days.map((day, index) => (
                    <button
                      type="button"
                      onClick={() => {
                        setSelected(day.date)
                        setMonth(monthStart(day.date))
                      }}
                      aria-label={`${day.date}, ${time(day.minutes)} 학습. 이전 기간 ${data.previousDays[index]?.date}: ${time(data.previousDays[index]?.minutes ?? 0)}. 상세 기록 보기`}
                      key={day.date}
                      className="relative z-10 flex w-7 flex-col items-center justify-end gap-1 focus-visible:outline-2 focus-visible:outline-wine-700 sm:w-9"
                      title={`${day.date}: ${time(day.minutes)}`}
                    >
                      <div className="flex items-end gap-0.5">
                        <div
                          className="w-2 rounded-t bg-wine-700"
                          style={{
                            height: `${Math.max(day.minutes ? 3 : 0, (day.minutes / trendMax) * 130)}px`,
                          }}
                        />
                        <div
                          className="w-2 rounded-t bg-wine-700/35"
                          style={{
                            height: `${Math.max(data.previousDays[index]?.minutes ? 3 : 0, ((data.previousDays[index]?.minutes ?? 0) / trendMax) * 130)}px`,
                          }}
                        />
                      </div>
                      <span className="text-[10px] text-ink-muted">
                        {Number(day.date.slice(-2))}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
              <details className="mt-2 text-sm">
                <summary className="cursor-pointer text-wine-700">날짜별 수치 표</summary>
                <div className="max-h-60 overflow-auto">
                  <table className="w-full text-left">
                    <thead>
                      <tr>
                        <th>날짜</th>
                        <th>학습 시간</th>
                        <th>이전 날짜 · 시간</th>
                        <th>기록</th>
                        <th>현재 목표</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.days.map((day, index) => (
                        <tr key={day.date} className="border-t border-line">
                          <td>{day.date}</td>
                          <td>{time(day.minutes)}</td>
                          <td>
                            {data.previousDays[index]?.date} ·{' '}
                            {time(data.previousDays[index]?.minutes ?? 0)}
                          </td>
                          <td>{day.count}개</td>
                          <td>
                            {day.minutes >= goalMinutes
                              ? '달성'
                              : day.date === today
                                ? '진행 중'
                                : '미달성'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
            </section>
            <section className={card} aria-labelledby="subjects-title">
              <h2 id="subjects-title" className="text-lg font-bold">
                과목별 학습 비중
              </h2>
              {data.subjects.length === 0 ? (
                <p className="mt-3 text-sm text-ink-muted">과목 데이터가 없습니다.</p>
              ) : (
                <ul className="mt-4 space-y-3">
                  {data.subjects.map((item) => (
                    <li key={item.subject} className="min-w-0">
                      <div className="flex justify-between gap-2 text-sm">
                        <span className="min-w-0 break-all font-medium">{item.subject}</span>
                        <span className="shrink-0 tabular-nums">
                          {time(item.minutes)} · {Math.round((item.minutes / stats.total) * 100)}%
                        </span>
                      </div>
                      <div className="mt-1 h-2 rounded-full bg-secondary">
                        <div
                          className="h-2 rounded-full bg-wine-700"
                          style={{ width: `${(item.minutes / stats.total) * 100}%` }}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        )}

        <section className={card} aria-labelledby="calendar-title">
          <div className="flex items-center justify-between gap-2">
            <h2 id="calendar-title" className="text-lg font-bold">
              학습 캘린더
            </h2>
            <div className="flex items-center gap-1">
              <Button
                variant="outline"
                size="icon"
                aria-label="이전 달"
                onClick={() => {
                  const next = addMonths(month, -1)
                  setMonth(next)
                  setSelected(next)
                }}
              >
                <ChevronLeft />
              </Button>
              <span className="min-w-24 text-center text-sm font-semibold">
                {month.slice(0, 7)}
              </span>
              <Button
                variant="outline"
                size="icon"
                aria-label="다음 달"
                disabled={addMonths(month, 1) > monthStart(today)}
                onClick={() => {
                  const next = addMonths(month, 1)
                  setMonth(next)
                  setSelected(next === monthStart(today) ? today : next)
                }}
              >
                <ChevronRight />
              </Button>
            </div>
          </div>
          {calendarState === 'loading' && (
            <p role="status" className="mt-4 text-sm">
              캘린더를 불러오는 중…
            </p>
          )}
          {calendarState === 'error' && (
            <div role="alert" className="mt-4 text-sm">
              캘린더 조회에 실패했습니다.{' '}
              <button className="text-wine-700 underline" onClick={() => setRetry((v) => v + 1)}>
                다시 시도
              </button>
            </div>
          )}
          {calendarState === 'ready' && (
            <div className="mt-4 grid grid-cols-7 gap-1 text-center">
              {['월', '화', '수', '목', '금', '토', '일'].map((d) => (
                <span key={d} className="text-xs text-ink-muted">
                  {d}
                </span>
              ))}
              {Array.from({ length: offset }, (_, i) => (
                <span key={`blank-${i}`} />
              ))}
              {Array.from({ length: last }, (_, i) => {
                const key = addDays(month, i),
                  day = calendarMap.get(key),
                  minutes = day?.minutes ?? 0
                const future = key > today,
                  reached = !!goal.minutes && minutes >= goal.minutes
                return (
                  <button
                    key={key}
                    type="button"
                    disabled={future}
                    onClick={() => setSelected(key)}
                    aria-pressed={selected === key}
                    aria-label={`${key}, ${future ? '미래 날짜' : minutes ? `${time(minutes)} 학습, ${reached ? '현재 목표 달성' : key === today ? '목표 진행 중' : '현재 목표 미달성'}` : key === today ? '오늘 목표 진행 중, 학습 기록 없음' : '학습 기록 없음'}${key === today ? ', 오늘' : ''}`}
                    className={`flex min-h-11 min-w-0 flex-col items-center justify-center rounded-md border text-xs focus-visible:outline-2 focus-visible:outline-wine-700 ${selected === key ? 'border-wine-700 ring-1 ring-wine-700' : 'border-line'} ${future ? 'opacity-40' : ''}`}
                    style={
                      minutes
                        ? {
                            backgroundColor: `rgba(123,63,76,${0.12 + (minutes / maxDaily) * 0.42})`,
                          }
                        : undefined
                    }
                  >
                    <span className="font-semibold">
                      {i + 1}
                      {key === today ? '·' : ''}
                    </span>
                    <span className="text-[10px] leading-tight">
                      {minutes ? `${Math.round((minutes / 60) * 10) / 10}h` : future ? '—' : '0'}
                    </span>
                  </button>
                )
              })}
            </div>
          )}
        </section>

        <section className={card} aria-labelledby="detail-title">
          <h2 id="detail-title" className="text-lg font-bold">
            {label(selected)} 학습 기록
          </h2>
          {detailState === 'loading' && (
            <p role="status" className="mt-3 text-sm">
              기록을 불러오는 중…
            </p>
          )}
          {detailState === 'error' && (
            <div role="alert" className="mt-3 text-sm">
              기록 조회에 실패했습니다.{' '}
              <button
                className="text-wine-700 underline"
                onClick={() => setDetailRetry((v) => v + 1)}
              >
                다시 시도
              </button>
            </div>
          )}
          {detailState === 'ready' && (
            <>
              <p className="mt-2 text-sm text-ink-muted">
                {selectedSummary
                  ? `총 ${time(selectedSummary.minutes)} · 전체 기록 ${selectedSummary.count}개`
                  : '전체 합계 확인 중'}
                {` · 현재 표시 ${currentDetails.length}개 · `}
                {selected > today
                  ? '예정'
                  : goal.minutes && selectedSummary
                    ? selectedSummary.minutes >= goal.minutes
                      ? '현재 목표 달성'
                      : selected === today
                        ? '목표 진행 중'
                        : '현재 목표 미달성'
                    : '목표 확인 중'}
              </p>
              {currentDetails.length === 0 ? (
                <p className="mt-4 text-sm">선택한 날짜에 학습 기록이 없습니다.</p>
              ) : (
                <ul className="mt-4 space-y-2">
                  {currentDetails.map((d) => (
                    <li key={d.id} className="rounded-lg border border-line p-3">
                      <div className="flex justify-between gap-2 text-sm font-semibold">
                        <span className="min-w-0 break-all">{d.subject}</span>
                        <span className="shrink-0">{time(d.duration_min)}</span>
                      </div>
                      <p className="mt-1 break-words text-sm text-ink-muted">{d.content}</p>
                    </li>
                  ))}
                </ul>
              )}
              {detailResult.value.moreError && (
                <p role="alert" className="mt-3 text-sm text-wine-700">
                  추가 기록을 불러오지 못했습니다. 다시 시도해 주세요.
                </p>
              )}
              {detailResult.value.hasMore && (
                <Button
                  className="mt-3"
                  variant="outline"
                  disabled={detailResult.value.loadingMore}
                  onClick={() => void loadMoreDetails()}
                >
                  {detailResult.value.loadingMore ? '불러오는 중…' : '기록 더 보기'}
                </Button>
              )}
            </>
          )}
        </section>
      </main>
    </div>
  )
}
