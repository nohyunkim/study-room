import { useEffect, useRef, useState } from 'react'
import { Loader2, NotebookPen, PenLine, RotateCw, Sparkles } from 'lucide-react'
import { Link, useLocation, useNavigate } from 'react-router'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { AppHeader } from '@/components/layout/AppHeader'
import { Button } from '@/components/ui/button'
import { signOut } from '@/features/auth/signOut'
import { useSession } from '@/features/auth/session'
import { useMyRooms } from '@/features/rooms/useMyRooms'
import {
  StudyLogDialog,
  type StudyLogTarget,
} from '@/features/study-logs/components/StudyLogDialog'
import { StudyLogList } from '@/features/study-logs/components/StudyLogList'
import { deleteLog, type StudyLog } from '@/features/study-logs/studyLogs'
import {
  collectExport,
  downloadCsv,
  EMPTY_FILTERS,
  EXPORT_MAX,
  normalizeQuery,
  useManagedLogs,
  type LogFilters,
} from '@/features/study-logs/logManagement'
import { supabase } from '@/lib/supabase'
import { formatMinutes } from '@/lib/format'
import { useMyQuizzes, useQuizUsage } from '@/features/quiz/quizApi'
import { useGenerateQuiz } from '@/features/quiz/useGenerateQuiz'
import { useNow } from '@/lib/useNow'

/** 내 학습 기록 전체: 날짜별 목록, 쓰기·고치기·지우기 */
export function LogsPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const { session, nickname } = useSession()
  const userId = session?.user.id
  const myRooms = useMyRooms(userId)
  const [filters, setFilters] = useState<LogFilters>(EMPTY_FILTERS)
  const [searchInput, setSearchInput] = useState('')
  const [subjects, setSubjects] = useState<string[]>([])
  const [subjectVersion, setSubjectVersion] = useState(0)
  const [exporting, setExporting] = useState<'filtered' | 'all' | null>(null)
  const [exportCount, setExportCount] = useState(0)
  const exportController = useRef<AbortController | null>(null)
  useEffect(() => {
    const timer = window.setTimeout(
      () => setFilters((prev) => ({ ...prev, query: normalizeQuery(searchInput) })),
      300,
    )
    return () => window.clearTimeout(timer)
  }, [searchInput])
  useEffect(() => {
    let active = true
    setSubjects([])
    if (userId)
      void supabase.rpc('study_log_subjects').then(({ data }) => {
        if (active && data) setSubjects(data)
      })
    return () => {
      active = false
    }
  }, [userId, subjectVersion])
  useEffect(() => () => exportController.current?.abort(), [userId])
  const { logs, count, minutes, status, hasMore, loadingMore, loadMore, reload } = useManagedLogs(
    userId,
    filters,
  )
  const refresh = () => {
    reload()
    setSubjectVersion((v) => v + 1)
  }
  const changeFilter = <K extends keyof LogFilters>(key: K, value: LogFilters[K]) =>
    setFilters((prev) => ({ ...prev, [key]: value }))
  const exportLogs = async (scope: 'filtered' | 'all') => {
    if (exporting) return
    const controller = new AbortController()
    exportController.current = controller
    setExporting(scope)
    setExportCount(0)
    try {
      const rows = await collectExport(
        scope === 'all' ? EMPTY_FILTERS : filters,
        controller.signal,
        setExportCount,
      )
      if (!controller.signal.aborted) downloadCsv(rows, scope)
    } catch (error) {
      toast.error((error as Error).message)
    } finally {
      if (exportController.current === controller) {
        exportController.current = null
        setExporting(null)
      }
    }
  }
  const [target, setTarget] = useState<{ owner: string; value: StudyLogTarget } | null>(null)
  const linkState = location.state as { planId?: string; ownerId?: string } | null
  const linkedPlan =
    linkState &&
    linkState.ownerId === userId &&
    linkState.planId &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(linkState.planId)
      ? linkState.planId
      : null
  const visibleTarget: StudyLogTarget | null =
    target && target.owner === userId
      ? target.value
      : linkedPlan
        ? { kind: 'create', planId: linkedPlan }
        : null
  const openTarget = (value: StudyLogTarget) => {
    if (userId) setTarget({ owner: userId, value })
  }
  const [deleting, setDeleting] = useState<StudyLog | null>(null)
  // "오늘·어제" 묶음이 자정을 넘기면 바뀌도록 가끔 갱신한다
  const now = useNow(60_000)
  const quizUsage = useQuizUsage(userId)
  const quizzes = useMyQuizzes(userId)
  const generator = useGenerateQuiz(quizUsage.setUsage, quizUsage.reload)
  const remaining = quizUsage.usage
    ? Math.max(0, quizUsage.usage.limit - quizUsage.usage.used)
    : null

  const writeButton = (
    <Button size="lg" className="h-10 px-4" onClick={() => openTarget({ kind: 'create' })}>
      <PenLine />
      기록 쓰기
    </Button>
  )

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

      <main className="mx-auto flex max-w-[760px] flex-col gap-5 px-4 py-6 sm:px-8 sm:py-8">
        <Link to="/review" className="self-start text-sm font-semibold text-wine-700 underline">
          퀴즈 오답노트와 복습 관리
        </Link>
        <Link to="/planner" className="self-start text-sm font-semibold text-wine-700 underline">
          학습 계획 보기
        </Link>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-[28px] leading-tight font-bold tracking-[-0.02em] text-ink">
              학습 기록
            </h1>
            <p className="mt-1 text-[14px] text-ink-muted">
              나만 볼 수 있어요. 공부한 내용을 남겨 두고 복습에 써요.
            </p>
            {logs.length > 0 && quizUsage.status === 'ready' && remaining !== null && (
              <p className="mt-2 flex items-center gap-1.5 text-[13px] text-ink-muted">
                <Sparkles className="size-3.5 shrink-0 text-wine-600" aria-hidden />
                {remaining > 0 ? (
                  <span className="tabular">
                    기록으로 AI 복습 퀴즈를 만들 수 있어요 · 오늘{' '}
                    <span className="font-semibold text-ink">{remaining}회</span> 남음 (하루{' '}
                    {quizUsage.usage?.limit}회)
                  </span>
                ) : (
                  <span>오늘 퀴즈를 모두 만들었어요. 한국 시간 자정에 다시 채워져요.</span>
                )}
              </p>
            )}
            {logs.length > 0 && quizUsage.status === 'error' && (
              <div
                role="alert"
                className="mt-2 flex flex-wrap items-center gap-2 text-[13px] text-destructive"
              >
                <span className="tabular">
                  {quizUsage.stale && remaining !== null
                    ? `이전 기준 오늘 ${remaining}회 남음 · 최신 사용량을 확인하지 못했어요.`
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
          {logs.length > 0 && writeButton}
        </div>

        <section
          aria-label="학습 기록 검색 및 필터"
          className="min-w-0 space-y-3 rounded-xl border border-line bg-surface p-4"
        >
          <div className="flex min-w-0 gap-2">
            <label className="min-w-0 flex-1 text-sm font-semibold text-ink">
              기록 검색
              <input
                type="search"
                value={searchInput}
                maxLength={100}
                placeholder="과목 또는 기록 내용"
                onChange={(event) => setSearchInput(event.target.value)}
                className="mt-1 h-10 w-full min-w-0 rounded-md border border-line bg-white px-3 font-normal focus-visible:outline-2 focus-visible:outline-wine-700"
              />
            </label>
            {searchInput && (
              <Button
                variant="outline"
                className="mt-6 h-10"
                onClick={() => {
                  setSearchInput('')
                  changeFilter('query', '')
                }}
              >
                검색 초기화
              </Button>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <label className="min-w-0 text-sm text-ink">
              기간
              <select
                value={filters.period}
                onChange={(event) =>
                  changeFilter('period', event.target.value as LogFilters['period'])
                }
                className="mt-1 h-10 w-full min-w-0 rounded-md border border-line bg-white px-2 focus-visible:outline-2 focus-visible:outline-wine-700"
              >
                <option value="all">전체 기간</option>
                <option value="today">오늘</option>
                <option value="7days">최근 7일</option>
                <option value="30days">최근 30일</option>
                <option value="month">이번 달</option>
                <option value="custom">직접 선택</option>
              </select>
            </label>
            <label className="min-w-0 text-sm text-ink">
              과목
              <select
                value={filters.subject}
                onChange={(event) => changeFilter('subject', event.target.value)}
                className="mt-1 h-10 w-full min-w-0 rounded-md border border-line bg-white px-2 focus-visible:outline-2 focus-visible:outline-wine-700"
              >
                <option value="">전체 과목</option>
                {subjects.map((subject) => (
                  <option key={subject} value={subject}>
                    {subject}
                  </option>
                ))}
              </select>
            </label>
            <label className="min-w-0 text-sm text-ink">
              AI 퀴즈
              <select
                value={filters.quiz}
                onChange={(event) => changeFilter('quiz', event.target.value as LogFilters['quiz'])}
                className="mt-1 h-10 w-full min-w-0 rounded-md border border-line bg-white px-2 focus-visible:outline-2 focus-visible:outline-wine-700"
              >
                <option value="all">전체</option>
                <option value="yes">퀴즈 생성됨</option>
                <option value="no">퀴즈 없음</option>
              </select>
            </label>
            <label className="min-w-0 text-sm text-ink">
              학습 계획
              <select
                value={filters.plan}
                onChange={(event) => changeFilter('plan', event.target.value as LogFilters['plan'])}
                className="mt-1 h-10 w-full min-w-0 rounded-md border border-line bg-white px-2 focus-visible:outline-2 focus-visible:outline-wine-700"
              >
                <option value="all">전체</option>
                <option value="yes">계획 연결됨</option>
                <option value="no">계획 연결되지 않음</option>
              </select>
            </label>
            <label className="min-w-0 text-sm text-ink">
              정렬
              <select
                value={filters.sort}
                onChange={(event) => changeFilter('sort', event.target.value as LogFilters['sort'])}
                className="mt-1 h-10 w-full min-w-0 rounded-md border border-line bg-white px-2 focus-visible:outline-2 focus-visible:outline-wine-700"
              >
                <option value="newest">최신 기록순</option>
                <option value="oldest">오래된 기록순</option>
                <option value="longest">학습 시간 긴 순</option>
                <option value="shortest">학습 시간 짧은 순</option>
              </select>
            </label>
          </div>
          {filters.period === 'custom' && (
            <div className="grid grid-cols-2 gap-2">
              <label className="min-w-0 text-sm text-ink">
                시작일
                <input
                  type="date"
                  value={filters.start}
                  onChange={(event) => changeFilter('start', event.target.value)}
                  className="mt-1 h-10 w-full min-w-0 rounded-md border border-line bg-white px-1"
                />
              </label>
              <label className="min-w-0 text-sm text-ink">
                종료일
                <input
                  type="date"
                  value={filters.end}
                  onChange={(event) => changeFilter('end', event.target.value)}
                  className="mt-1 h-10 w-full min-w-0 rounded-md border border-line bg-white px-1"
                />
              </label>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setSearchInput('')
                setFilters(EMPTY_FILTERS)
              }}
            >
              필터 초기화
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={exporting !== null || status !== 'ready'}
              onClick={() => void exportLogs('filtered')}
            >
              검색 결과 CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={exporting !== null}
              onClick={() => void exportLogs('all')}
            >
              전체 기록 CSV
            </Button>
            {exporting && (
              <Button variant="outline" size="sm" onClick={() => exportController.current?.abort()}>
                다운로드 취소
              </Button>
            )}
          </div>
          <p className="text-xs text-ink-muted">
            CSV는 최대 {EXPORT_MAX.toLocaleString()}개까지 다운로드합니다. 다운로드 중 다른 탭에서
            기록을 수정하면 서로 다른 시점의 내용이 섞일 수 있습니다.
          </p>
          {exporting && (
            <p role="status" className="text-sm text-ink">
              {exportCount.toLocaleString()}개 조회 중…
            </p>
          )}
        </section>

        {status === 'ready' && (
          <p role="status" className="text-sm text-ink">
            검색 결과 전체 {count?.toLocaleString()}개 · 학습 시간 {formatMinutes(minutes ?? 0)} ·
            현재 표시 {logs.length}개
          </p>
        )}

        {status === 'error' && logs.length > 0 && (
          <div
            role="alert"
            className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface px-4 py-3 text-[14px] text-ink"
          >
            <span>기록을 새로 불러오지 못했어요. 이전 목록을 보여주고 있어요.</span>
            <Button variant="outline" size="sm" onClick={reload}>
              다시 시도
            </Button>
          </div>
        )}

        {status === 'loading' ? (
          <div className="flex flex-col gap-3" aria-busy>
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-24 animate-pulse rounded-xl bg-wine-50" />
            ))}
          </div>
        ) : status === 'error' && logs.length === 0 ? (
          <div
            className="flex flex-col items-center rounded-xl border border-line bg-surface px-5 py-12 text-center"
            role="alert"
          >
            <p className="text-[16px] font-semibold text-ink">기록을 불러오지 못했어요</p>
            <p className="mt-1 text-[14px] text-ink-muted">
              인터넷 연결을 확인하고 다시 시도해 주세요.
            </p>
            <Button variant="outline" size="lg" className="mt-4 h-10 px-4" onClick={reload}>
              <RotateCw />
              다시 불러오기
            </Button>
          </div>
        ) : logs.length === 0 ? (
          <div className="flex flex-col items-center rounded-xl border border-line bg-surface px-5 py-12 text-center">
            <NotebookPen className="size-8 text-wine-600" aria-hidden />
            <p className="mt-3 text-[16px] font-semibold text-ink">
              {filters.query ||
              filters.period !== 'all' ||
              filters.subject ||
              filters.quiz !== 'all' ||
              filters.plan !== 'all'
                ? '검색 결과가 없어요'
                : '아직 남긴 기록이 없어요'}
            </p>
            <p className="mt-1 mb-5 max-w-[38ch] text-[14px] text-ink-muted">
              조건에 맞는 기록이 없습니다. 검색어나 필터를 바꾸거나 새 기록을 남겨 보세요.
            </p>
            {writeButton}
          </div>
        ) : (
          <>
            <StudyLogList
              logs={logs}
              now={now}
              onEdit={(log) => openTarget({ kind: 'edit', log })}
              onDelete={setDeleting}
              quiz={{
                byLog: quizzes.byLog,
                pendingLogId: generator.pendingLogId,
                exhausted: remaining === 0,
                onMake: (log) => void generator.run(log.id),
              }}
            />
            {hasMore && (
              <Button
                variant="outline"
                size="lg"
                className="h-10 self-center px-5"
                disabled={loadingMore}
                onClick={async () => {
                  const error = await loadMore()
                  if (error) toast.error(error)
                }}
              >
                {loadingMore && <Loader2 className="animate-spin" aria-hidden />}
                이전 기록 더 보기
              </Button>
            )}
          </>
        )}
      </main>

      <StudyLogDialog
        target={visibleTarget}
        onOpenChange={(open) => {
          if (!open) {
            setTarget(null)
            if (linkedPlan) navigate('/logs', { replace: true, state: null })
          }
        }}
        onSaved={() => {
          toast.success(visibleTarget?.kind === 'edit' ? '기록을 고쳤어요' : '기록을 남겼어요')
          refresh()
          if (linkedPlan) navigate('/logs', { replace: true, state: null })
        }}
      />
      {deleting && (
        <ConfirmDialog
          open
          onOpenChange={(open) => !open && setDeleting(null)}
          title="이 기록을 지울까요?"
          description={`「${deleting.subject}」 기록이 지워지고 되돌릴 수 없어요.${
            quizzes.byLog[deleting.id]?.length ? ' 이 기록으로 만든 퀴즈도 함께 지워져요.' : ''
          }`}
          confirmLabel="지우기"
          destructive
          onConfirm={async () => {
            const error = await deleteLog(deleting.id)
            if (error) return error
            toast.success('기록을 지웠어요')
            refresh()
            quizzes.reload()
          }}
        />
      )}
    </div>
  )
}
