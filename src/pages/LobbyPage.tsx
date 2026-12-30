import { useEffect, useState } from 'react'
import { ArrowRight, DoorOpen, KeyRound, Plus, RotateCw } from 'lucide-react'
import { Link, useLocation, useNavigate } from 'react-router'
import { AppHeader } from '@/components/layout/AppHeader'
import { Button } from '@/components/ui/button'
import { signOut } from '@/features/auth/signOut'
import { useSession } from '@/features/auth/session'
import { CreateRoomDialog } from '@/features/rooms/components/CreateRoomDialog'
import { JoinRoomDialog } from '@/features/rooms/components/JoinRoomDialog'
import { RoomList } from '@/features/rooms/components/RoomList'
import { MAX_ROOMS_PER_USER } from '@/features/rooms/inviteCode'
import { useMyRooms } from '@/features/rooms/useMyRooms'
import { useDailyGoal } from '@/features/study-logs/dailyGoal'
import { fetchPlanDays } from '@/features/planner/plannerApi'
import { kstToday } from '@/features/analytics/analytics'
import { useTodayStudy } from '@/features/study-logs/studyLogs'
import { formatMinutes } from '@/lib/format'
import { useNow } from '@/lib/useNow'

/** 로그인 후 첫 화면: 내 방 목록, 방 만들기, 초대 코드로 입장 */
export function LobbyPage() {
  const { session, nickname } = useSession()
  const location = useLocation()
  const navigate = useNavigate()
  const { status, rooms, reload } = useMyRooms(session?.user.id)
  const today = useTodayStudy(session?.user.id)
  const goal = useDailyGoal(session?.user.id)
  const plannerToday = kstToday(new Date(useNow(60_000)))
  const [planner, setPlanner] = useState<{
    owner: string | undefined
    total: number
    completed: number
    status: 'loading' | 'ready' | 'error'
  }>({ owner: session?.user.id, total: 0, completed: 0, status: 'loading' })
  useEffect(() => {
    const owner = session?.user.id
    if (!owner) return
    let active = true
    void fetchPlanDays(plannerToday, plannerToday)
      .then((days) => {
        if (active)
          setPlanner({
            owner,
            total: days[0]?.total ?? 0,
            completed: days[0]?.completed ?? 0,
            status: 'ready',
          })
      })
      .catch(() => {
        if (active) setPlanner({ owner, total: 0, completed: 0, status: 'error' })
      })
    return () => {
      active = false
    }
  }, [session?.user.id, plannerToday])
  // 다른 화면의 헤더에서 "방 만들기"를 누르고 왔으면 바로 연다.
  const [createOpen, setCreateOpen] = useState(
    () => (location.state as { openCreate?: boolean } | null)?.openCreate === true,
  )
  const [joinOpen, setJoinOpen] = useState(false)
  // 새로고침했을 때 다시 열리지 않게, 읽은 뒤에는 기록에서 지운다.
  useEffect(() => {
    if (location.state) navigate(location.pathname, { replace: true, state: null })
  }, [location.state, location.pathname, navigate])
  const atLimit = rooms.length >= MAX_ROOMS_PER_USER

  const actions = (
    <div className="flex flex-wrap gap-2">
      <Button
        size="lg"
        className="h-10 px-4"
        onClick={() => setCreateOpen(true)}
        disabled={atLimit}
      >
        <Plus />방 만들기
      </Button>
      <Button
        size="lg"
        variant="outline"
        className="h-10 px-4"
        onClick={() => setJoinOpen(true)}
        disabled={atLimit}
      >
        <KeyRound />
        초대 코드로 입장
      </Button>
    </div>
  )

  return (
    <div className="min-h-dvh">
      <AppHeader
        rooms={rooms.map((r) => ({ id: r.id, name: r.name }))}
        nickname={nickname}
        email={session?.user.email}
        onSignOut={signOut}
        onCreateRoom={atLimit ? undefined : () => setCreateOpen(true)}
      />

      <main className="mx-auto flex max-w-[960px] flex-col gap-5 px-4 py-6 sm:px-8 sm:py-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-[28px] leading-tight font-bold tracking-[-0.02em] text-ink">
              {nickname ? `${nickname}님, 어서 오세요` : '어서 오세요'}
            </h1>
            <p className="mt-1 text-[14px] text-ink-muted">들어갈 방을 고르거나 새로 만들어요.</p>
          </div>
          {rooms.length > 0 && actions}
        </div>

        <section
          aria-labelledby="today-title"
          className="rounded-xl border border-line bg-surface px-5 py-4 sm:px-6 sm:py-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 id="today-title" className="text-[15px] font-semibold text-ink">
                오늘의 학습
              </h2>
              {today.status === 'ready' && today.today ? (
                <p className="tabular mt-1 text-[23px] font-bold text-ink">
                  {formatMinutes(today.today.minutes)}
                  <span className="ml-2 text-[13px] font-normal text-ink-muted">
                    기록 {today.today.count}개
                  </span>
                </p>
              ) : today.status === 'error' ? (
                <p className="mt-1 text-[14px] text-ink-muted" role="alert">
                  학습 현황을 불러오지 못했어요.
                </p>
              ) : (
                <p className="mt-1 text-[14px] text-ink-muted" role="status">
                  학습 현황을 불러오는 중…
                </p>
              )}
            </div>
            <Link
              to="/logs"
              className="inline-flex min-h-11 items-center gap-1 text-[14px] font-semibold text-wine-700 hover:underline"
            >
              학습 기록 보기 <ArrowRight className="size-4" aria-hidden />
            </Link>
          </div>
          {today.status === 'ready' && today.today && goal.minutes !== null && (
            <div className="mt-3">
              <div className="tabular mb-1 flex justify-between gap-2 text-[13px] text-ink-muted">
                <span>하루 목표 {formatMinutes(goal.minutes)}</span>
                <span>{Math.round((today.today.minutes / goal.minutes) * 100)}% 달성</span>
              </div>
              <div
                className="h-1.5 overflow-hidden rounded-full bg-secondary"
                role="progressbar"
                aria-label="오늘 학습 목표 달성률"
                aria-valuenow={Math.min(
                  100,
                  Math.round((today.today.minutes / goal.minutes) * 100),
                )}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div
                  className="h-full bg-wine-700"
                  style={{ width: `${Math.min(100, (today.today.minutes / goal.minutes) * 100)}%` }}
                />
              </div>
            </div>
          )}
          {today.status === 'error' && (
            <button
              type="button"
              onClick={today.reload}
              className="mt-2 text-[13px] font-semibold text-wine-700 underline"
            >
              다시 시도
            </button>
          )}
        </section>

        <Link
          to="/analytics"
          className="flex min-h-11 items-center justify-between rounded-xl border border-line bg-surface px-5 py-4 text-[14px] font-semibold text-wine-700 hover:underline"
        >
          학습 통계와 캘린더 보기 <ArrowRight className="size-4" aria-hidden />
        </Link>

        <Link
          to="/planner"
          className="flex min-h-11 items-center justify-between rounded-xl border border-line bg-surface px-5 py-4 text-[14px] font-semibold text-wine-700 hover:underline"
        >
          <span>
            오늘의 할 일 ·{' '}
            {planner.owner !== session?.user.id || planner.status === 'loading'
              ? '불러오는 중…'
              : planner.status === 'error'
                ? '현황 확인 필요'
                : planner.total === 0
                  ? '계획 없음'
                  : `${planner.completed}/${planner.total}개 완료`}
          </span>
          <ArrowRight className="size-4" aria-hidden />
        </Link>

        <section
          aria-labelledby="my-rooms-title"
          aria-busy={status === 'loading'}
          className="overflow-hidden rounded-xl border border-line bg-surface"
        >
          <header className="flex items-center justify-between border-b border-line px-5 py-3">
            <h2 id="my-rooms-title" className="text-[15px] font-semibold text-ink">
              내 방
            </h2>
            {status !== 'loading' && (
              <span className="tabular text-[13px] text-ink-muted">
                {rooms.length}/{MAX_ROOMS_PER_USER}개
              </span>
            )}
          </header>

          {status === 'loading' && rooms.length === 0 ? (
            <RoomListSkeleton />
          ) : status === 'error' && rooms.length === 0 ? (
            <div className="flex flex-col items-center px-5 py-12 text-center" role="alert">
              <p className="text-[16px] font-semibold text-ink">방 목록을 불러오지 못했어요</p>
              <p className="mt-1 text-[14px] text-ink-muted">
                인터넷 연결을 확인하고 다시 시도해 주세요.
              </p>
              <Button variant="outline" size="lg" className="mt-4 h-10 px-4" onClick={reload}>
                <RotateCw />
                다시 불러오기
              </Button>
            </div>
          ) : rooms.length === 0 ? (
            <div className="flex flex-col items-center px-5 py-12 text-center">
              <DoorOpen className="size-8 text-wine-600" aria-hidden />
              <p className="mt-3 text-[16px] font-semibold text-ink">아직 들어간 방이 없어요</p>
              <p className="mt-1 mb-5 max-w-[36ch] text-[14px] text-ink-muted">
                방을 만들어 친구를 초대하거나, 받은 초대 코드로 들어가요.
              </p>
              {actions}
            </div>
          ) : (
            <RoomList rooms={rooms} />
          )}
        </section>

        {atLimit && (
          <p className="text-[13px] text-ink-muted">
            방은 {MAX_ROOMS_PER_USER}개까지 참여할 수 있어요. 새 방에 들어가려면 안 쓰는 방에서 나가
            주세요.
          </p>
        )}
      </main>

      <CreateRoomDialog open={createOpen} onOpenChange={setCreateOpen} onCreated={reload} />
      <JoinRoomDialog open={joinOpen} onOpenChange={setJoinOpen} />
    </div>
  )
}

function RoomListSkeleton() {
  return (
    <ul className="divide-y divide-line" aria-hidden>
      {[0, 1].map((i) => (
        <li key={i} className="flex items-center gap-4 px-5 py-4">
          <div className="flex-1">
            <div className="h-4 w-40 animate-pulse rounded bg-wine-100" />
            <div className="mt-2 h-3 w-24 animate-pulse rounded bg-wine-50" />
          </div>
          <div className="h-4 w-24 animate-pulse rounded bg-wine-50" />
        </li>
      ))}
    </ul>
  )
}
