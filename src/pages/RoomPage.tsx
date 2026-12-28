import { useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  ChevronRight,
  LogOut,
  PenLine,
  RefreshCw,
  Settings2,
  Trash2,
  Wrench,
} from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { AppHeader } from '@/components/layout/AppHeader'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { signOut } from '@/features/auth/signOut'
import { useSession } from '@/features/auth/session'
import { StatusPicker } from '@/features/presence/components/StatusPicker'
import type { PresenceStatus, SeatStatus } from '@/features/presence/status'
import { useRoomPresence, type PresenceInfo } from '@/features/presence/useRoomPresence'
import { Carrel, type CarrelSeat } from '@/features/rooms/components/Carrel'
import { InviteCodeBox } from '@/features/rooms/components/InviteCodeBox'
import { MemberList } from '@/features/rooms/components/MemberList'
import { RoomSettingsDialog } from '@/features/rooms/components/RoomSettingsDialog'
import {
  deleteRoom,
  kickMember,
  leaveRoom,
  regenerateInviteCode,
  transferOwnership,
} from '@/features/rooms/roomActions'
import { useMyRooms } from '@/features/rooms/useMyRooms'
import { useRoom, type RoomMember } from '@/features/rooms/useRoom'
import {
  StudyLogDialog,
  type StudyLogTarget,
} from '@/features/study-logs/components/StudyLogDialog'
import { GoalDialog } from '@/features/study-logs/components/GoalDialog'
import { useDailyGoal } from '@/features/study-logs/dailyGoal'
import { useTodayStudy } from '@/features/study-logs/studyLogs'
import { SharedTimer } from '@/features/timer/components/SharedTimer'
import { TodaySummary } from '@/features/timer/components/TodaySummary'
import { timerPresence } from '@/features/timer/timerMath'
import { useRoomTimer } from '@/features/timer/useRoomTimer'
import { useNow } from '@/lib/useNow'
import { RoomChat } from '@/features/chat/components/RoomChat'
import { sendRoomMessage, useRoomMessages } from '@/features/chat/roomChat'

type Confirm =
  | { kind: 'leave' }
  | { kind: 'delete' }
  | { kind: 'regenerate' }
  | { kind: 'kick'; member: RoomMember }
  | { kind: 'transfer'; member: RoomMember }

/**
 * 방 화면: 공유 타이머, 오늘 내 공부·학습 기록 쓰기, 열람실 좌석, 멤버 목록, 나가기·강퇴·방장 넘기기, 방장의 방 관리.
 * 참여 상태(Presence)와 타이머 변경(postgres_changes)은 같은 방 private 채널로 받는다.
 */
export function RoomPage() {
  const { roomId } = useParams()
  return <RoomContent key={roomId} roomId={roomId} />
}

function RoomContent({ roomId }: { roomId: string | undefined }) {
  const navigate = useNavigate()
  const { session, nickname } = useSession()
  const meId = session?.user.id ?? ''
  const myRooms = useMyRooms(meId || undefined)
  const { status, room, reload } = useRoom(roomId)
  const [confirm, setConfirm] = useState<Confirm | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [logTarget, setLogTarget] = useState<StudyLogTarget | null>(null)
  const today = useTodayStudy(meId || undefined)
  const goal = useDailyGoal(meId || undefined)
  const [goalOpen, setGoalOpen] = useState(false)

  const isOwner = room?.ownerId === meId
  const refreshAll = () => {
    reload()
    myRooms.reload()
  }

  const timer = useRoomTimer(roomId, status === 'ready')
  const chat = useRoomMessages(roomId, status === 'ready')
  const presence = useRoomPresence({
    roomId,
    userId: meId || undefined,
    enabled: status === 'ready',
    onMembersChanged: refreshAll,
    onTimerChange: timer.applyRow,
    onMessage: chat.receive,
  })
  const { notifyMembersChanged } = presence

  // 타이머 단계(시작·넘기기·회차)가 바뀌면 내 상태를 그 단계에 맞춘다.
  // 일시정지나 시간이 다 된 것으로는 바뀌지 않고, 그 사이 직접 고른 상태는 다음 단계까지 유지된다.
  // 렌더 중에 이전 단계와 비교해 바로 반영한다 (effect를 거치지 않는 React 권장 방식).
  const timerStatus = timer.timer ? timerPresence(timer.timer) : null
  const [appliedTimerKey, setAppliedTimerKey] = useState<string | null>(null)
  if (timerStatus && timerStatus.key !== appliedTimerKey) {
    setAppliedTimerKey(timerStatus.key)
    if (timerStatus.status) presence.setStatus(timerStatus.status)
  }

  // 채널이 (다시) 연결되면 끊겨 있던 동안의 타이머 변경을 놓쳤을 수 있으니 한 번 다시 읽는다.
  const { reload: reloadTimer } = timer
  const { reload: reloadChat } = chat
  useEffect(() => {
    if (presence.connection !== 'live') return
    reloadTimer()
    reloadChat()
  }, [presence.connection, reloadTimer, reloadChat])
  const now = useNow(30_000)

  // 목록에 없는 사람이 채널에 나타나면 새로 들어온 멤버다. 한 사람당 한 번만 다시 불러온다.
  const reloadedFor = useRef(new Set<string>())
  useEffect(() => {
    if (!room) return
    const unknown = Object.keys(presence.present).filter(
      (id) => !room.members.some((m) => m.userId === id) && !reloadedFor.current.has(id),
    )
    if (unknown.length === 0) return
    unknown.forEach((id) => reloadedFor.current.add(id))
    reload()
    myRooms.reload()
  }, [presence.present, room, reload, myRooms])

  const statuses = room
    ? seatStatuses(
        room.members,
        meId,
        presence.present,
        presence.myStatus,
        presence.connection,
        now,
      )
    : {}
  const onlineCount = Object.values(statuses).filter((x) => x.status !== 'offline').length
  const focusCount = Object.values(statuses).filter((x) => x.status === 'focus').length

  return (
    <div className="min-h-dvh">
      <AppHeader
        rooms={myRooms.rooms.map((r) => ({ id: r.id, name: r.name, active: r.id === roomId }))}
        nickname={nickname}
        email={session?.user.email}
        onSignOut={signOut}
        onCreateRoom={() => navigate('/', { state: { openCreate: true } })}
      />

      <main className="mx-auto flex max-w-[1400px] flex-col gap-5 px-4 py-6 sm:px-8 sm:py-8">
        {status === 'loading' && !room ? (
          <div className="h-16 w-64 animate-pulse rounded-lg bg-wine-50" aria-busy />
        ) : status === 'not-found' || !room ? (
          <NotFound error={status === 'error'} onRetry={reload} />
        ) : (
          <>
            <div className="flex min-w-0 flex-wrap items-end justify-between gap-4">
              <div className="min-w-0 max-w-full flex-1 basis-[18rem]">
                <h1 className="text-[clamp(1.4rem,5vw,1.75rem)] leading-tight font-bold tracking-[-0.02em] [overflow-wrap:anywhere] text-ink">
                  {room.name}
                </h1>
                <p className="tabular mt-1 text-[14px] text-ink-muted">
                  {isOwner
                    ? '내가 방장'
                    : `방장 ${room.members.find((m) => m.role === 'owner')?.nickname ?? '알 수 없음'}`}{' '}
                  · {room.maxMembers}석 중 {room.members.length}석 사용 중
                </p>
              </div>
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <span className="text-[13px] text-ink-muted">초대 코드</span>
                <InviteCodeBox code={room.inviteCode} />
                {isOwner ? (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="outline" size="lg" className="min-h-11">
                        <Wrench />방 관리
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="min-w-56">
                      <DropdownMenuItem onSelect={() => setSettingsOpen(true)}>
                        <Settings2 />
                        이름·정원 바꾸기
                      </DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => setConfirm({ kind: 'regenerate' })}>
                        <RefreshCw />
                        초대 코드 새로 만들기
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem disabled>
                        <LogOut />방 나가기
                      </DropdownMenuItem>
                      <DropdownMenuLabel className="pt-0 text-[12px] font-normal text-ink-muted">
                        방장을 넘긴 뒤 나갈 수 있어요
                      </DropdownMenuLabel>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        variant="destructive"
                        onSelect={() => setConfirm({ kind: 'delete' })}
                      >
                        <Trash2 />방 삭제
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                ) : (
                  <Button
                    variant="outline"
                    size="lg"
                    className="min-h-11"
                    onClick={() => setConfirm({ kind: 'leave' })}
                  >
                    <LogOut />방 나가기
                  </Button>
                )}
              </div>
            </div>

            <div className="grid min-w-0 grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:grid-rows-[auto_auto_1fr]">
              {timer.timer ? (
                <SharedTimer
                  timer={timer.timer}
                  offset={timer.offset}
                  canControl={isOwner}
                  actions={timer.actions}
                  roomName={room.name}
                />
              ) : (
                <TimerPlaceholder error={timer.loadError} onRetry={timer.reload} />
              )}

              <TodaySummary
                studiedMin={today.today?.minutes ?? null}
                goalMin={goal.minutes}
                loadError={today.status === 'error'}
                onRetry={today.reload}
                onEditGoal={() => setGoalOpen(true)}
                footer={
                  <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-5 py-3">
                    <Link
                      to="/logs"
                      className="tabular inline-flex items-center gap-0.5 text-[14px] font-semibold text-wine-700 underline-offset-4 hover:underline"
                    >
                      {today.today
                        ? `오늘 기록 ${today.today.count}개 · 모두 보기`
                        : '내 기록 보기'}
                      <ChevronRight className="size-4" aria-hidden />
                    </Link>
                    <Button
                      size="lg"
                      variant="outline"
                      className="h-9 px-3"
                      onClick={() =>
                        setLogTarget({
                          kind: 'create',
                          room: { id: room.id, name: room.name },
                          defaultMinutes: timer.timer
                            ? Math.round(timer.timer.focusSec / 60)
                            : undefined,
                        })
                      }
                    >
                      <PenLine />
                      학습 기록 쓰기
                    </Button>
                  </div>
                }
              />

              <section
                aria-labelledby="hall-title"
                className="order-4 flex min-w-0 flex-col rounded-xl border border-line bg-surface lg:order-none lg:col-start-2 lg:row-span-2 lg:row-start-1"
              >
                <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-line px-5 py-2.5">
                  <div className="flex items-baseline gap-3">
                    <h2 id="hall-title" className="text-[15px] font-semibold text-ink">
                      열람실
                    </h2>
                    <p className="tabular text-[13px] text-ink-muted" aria-live="polite">
                      {presence.connection === 'live' ? (
                        <>
                          <span className="font-semibold text-lamp-ink">
                            {focusCount}명 집중 중
                          </span>{' '}
                          · {onlineCount}명 접속
                        </>
                      ) : presence.connection === 'error' ? (
                        '실시간 연결이 끊겼어요. 다시 연결하는 중…'
                      ) : (
                        '연결하는 중…'
                      )}
                    </p>
                  </div>
                  <StatusPicker value={presence.chosen} onChange={presence.setStatus} />
                </header>
                <div className="grid flex-1 grid-cols-2 content-start gap-3 bg-ground/60 p-4 sm:grid-cols-4">
                  {toSeats(room.members, room.maxMembers, meId, statuses).map((s) => (
                    <Carrel key={s.no} seat={s} />
                  ))}
                </div>
              </section>

              <RoomChat
                messages={chat.messages}
                status={chat.status}
                meId={meId}
                names={Object.fromEntries(room.members.map((m) => [m.userId, m.nickname]))}
                now={now}
                onRetry={chat.reload}
                onSend={async (body) => {
                  const result = await sendRoomMessage(room.id, body)
                  if (!result.ok) return result.error
                  chat.receive(result.message)
                  return null
                }}
              />

              <section
                aria-labelledby="members-title"
                className="order-5 flex min-w-0 flex-col self-start rounded-xl border border-line bg-surface lg:order-none"
              >
                <header className="flex items-center justify-between border-b border-line px-5 py-3">
                  <h2 id="members-title" className="text-[15px] font-semibold text-ink">
                    멤버
                  </h2>
                  <span className="tabular text-[13px] text-ink-muted">
                    {room.members.length}/{room.maxMembers}명
                  </span>
                </header>
                <MemberList
                  members={room.members}
                  meId={meId}
                  canManage={isOwner}
                  onTransfer={(member) => setConfirm({ kind: 'transfer', member })}
                  onKick={(member) => setConfirm({ kind: 'kick', member })}
                />
              </section>
            </div>

            <StudyLogDialog
              target={logTarget}
              onOpenChange={(open) => !open && setLogTarget(null)}
              onSaved={() => {
                toast.success('기록을 남겼어요', {
                  action: { label: '기록 보기', onClick: () => navigate('/logs') },
                })
                today.reload()
              }}
            />
            {goal.minutes !== null && (
              <GoalDialog
                open={goalOpen}
                onOpenChange={setGoalOpen}
                minutes={goal.minutes}
                onSave={async (minutes) => {
                  const error = await goal.save(minutes)
                  if (!error) toast.success('하루 목표를 바꿨어요')
                  return error
                }}
              />
            )}
            <RoomSettingsDialog
              open={settingsOpen}
              onOpenChange={setSettingsOpen}
              room={room}
              memberCount={room.members.length}
              onSaved={() => {
                toast.success('방 설정을 바꿨어요')
                notifyMembersChanged()
                refreshAll()
              }}
            />
            {confirm && (
              <ConfirmDialog
                open
                onOpenChange={(open) => !open && setConfirm(null)}
                {...confirmProps(confirm, room.name, {
                  leave: async () => {
                    const error = await leaveRoom(room.id, meId)
                    if (error) return error
                    notifyMembersChanged()
                    toast.success('방에서 나왔어요')
                    navigate('/', { replace: true })
                  },
                  delete: async () => {
                    const error = await deleteRoom(room.id)
                    if (error) return error
                    notifyMembersChanged()
                    toast.success('방을 삭제했어요')
                    navigate('/', { replace: true })
                  },
                  regenerate: async () => {
                    const error = await regenerateInviteCode(room.id)
                    if (error) return error
                    notifyMembersChanged()
                    toast.success('초대 코드를 새로 만들었어요')
                    reload()
                  },
                  kick: async (member) => {
                    const error = await kickMember(room.id, member.userId)
                    if (error) return error
                    notifyMembersChanged()
                    toast.success(`${member.nickname}님을 내보냈어요`)
                    refreshAll()
                  },
                  transfer: async (member) => {
                    const error = await transferOwnership(room.id, member.userId)
                    if (error) return error
                    notifyMembersChanged()
                    toast.success(`${member.nickname}님이 이제 방장이에요`)
                    refreshAll()
                  },
                })}
              />
            )}
          </>
        )}
      </main>
    </div>
  )
}

type Handlers = {
  leave: () => Promise<string | void>
  delete: () => Promise<string | void>
  regenerate: () => Promise<string | void>
  kick: (member: RoomMember) => Promise<string | void>
  transfer: (member: RoomMember) => Promise<string | void>
}

function confirmProps(c: Confirm, roomName: string, h: Handlers) {
  switch (c.kind) {
    case 'leave':
      return {
        title: '방에서 나갈까요?',
        description: `「${roomName}」 목록에서 사라져요. 초대 코드가 있으면 다시 들어올 수 있어요.`,
        confirmLabel: '나가기',
        destructive: true,
        onConfirm: h.leave,
      }
    case 'delete':
      return {
        title: '방을 삭제할까요?',
        description: `「${roomName}」과 멤버 목록이 모두 지워지고 되돌릴 수 없어요.`,
        confirmLabel: '삭제',
        destructive: true,
        onConfirm: h.delete,
      }
    case 'regenerate':
      return {
        title: '초대 코드를 새로 만들까요?',
        description: '지금 코드로는 더 이상 들어올 수 없어요. 이미 들어온 멤버는 그대로예요.',
        confirmLabel: '새로 만들기',
        onConfirm: h.regenerate,
      }
    case 'kick':
      return {
        title: `${c.member.nickname}님을 내보낼까요?`,
        description:
          '초대 코드를 알고 있으면 다시 들어올 수 있어요. 다시 못 들어오게 하려면 초대 코드도 새로 만들어 주세요.',
        confirmLabel: '내보내기',
        destructive: true,
        onConfirm: () => h.kick(c.member),
      }
    case 'transfer':
      return {
        title: `${c.member.nickname}님에게 방장을 넘길까요?`,
        description:
          '넘기면 방 관리(이름·정원, 초대 코드, 내보내기)는 새 방장만 할 수 있어요. 나는 일반 멤버가 돼요.',
        confirmLabel: '방장 넘기기',
        onConfirm: () => h.transfer(c.member),
      }
  }
}

/** 멤버를 좌석 번호 순서대로 앉히고, 남은 정원은 빈자리로 채운다. */
function toSeats(
  members: RoomMember[],
  maxMembers: number,
  meId: string,
  statuses: Record<string, { status?: SeatStatus; note?: string }>,
): CarrelSeat[] {
  const taken: CarrelSeat[] = members.map((m, i) => ({
    kind: 'taken',
    no: i + 1,
    nickname: m.nickname,
    isOwner: m.role === 'owner',
    isMe: m.userId === meId,
    status: statuses[m.userId]?.status,
    note: statuses[m.userId]?.note,
  }))
  const empty: CarrelSeat[] = Array.from(
    { length: Math.max(0, maxMembers - members.length) },
    (_, i) => ({ kind: 'empty', no: members.length + i + 1 }),
  )
  return [...taken, ...empty]
}

/**
 * 멤버별 좌석 상태. 내 상태는 채널을 거치지 않고 바로 반영한다.
 * 연결 전에는 상태를 모르므로 비워 두고, 연결된 뒤 채널에 없는 멤버는 미접속이다.
 */
function seatStatuses(
  members: RoomMember[],
  meId: string,
  present: Record<string, PresenceInfo>,
  myStatus: PresenceStatus,
  connection: 'connecting' | 'live' | 'error',
  now: number,
) {
  const out: Record<string, { status?: SeatStatus; note?: string }> = {}
  for (const m of members) {
    const info: PresenceInfo | undefined =
      m.userId === meId
        ? { status: myStatus, since: present[meId]?.since ?? now }
        : present[m.userId]
    if (info) {
      const minutes = Math.floor((now - info.since) / 60_000)
      out[m.userId] = {
        status: info.status,
        note: info.status === 'away' ? (minutes < 1 ? '방금' : `${minutes}분`) : undefined,
      }
    } else {
      out[m.userId] = { status: connection === 'live' ? 'offline' : undefined }
    }
  }
  return out
}

function TimerPlaceholder({ error, onRetry }: { error: boolean; onRetry: () => void }) {
  return (
    <section
      aria-label="공유 타이머"
      aria-busy={!error}
      className="flex min-h-[260px] flex-col items-center justify-center gap-3 rounded-xl border border-line bg-surface px-5 py-8 text-center"
    >
      {error ? (
        <>
          <p className="text-[14px] text-ink-muted">타이머를 불러오지 못했어요.</p>
          <Button variant="outline" size="lg" className="h-9" onClick={onRetry}>
            <RefreshCw />
            다시 불러오기
          </Button>
        </>
      ) : (
        <div className="h-24 w-64 max-w-full animate-pulse rounded-lg bg-wine-50" />
      )}
    </section>
  )
}

function NotFound({ error, onRetry }: { error: boolean; onRetry: () => void }) {
  return (
    <div className="rounded-xl border border-line bg-surface px-5 py-12 text-center">
      {error ? (
        <>
          <h1 className="text-[18px] font-semibold text-ink">방 정보를 불러오지 못했어요</h1>
          <p className="mt-1 text-[14px] text-ink-muted">
            인터넷 연결을 확인하고 다시 시도해 주세요.
          </p>
          <Button variant="outline" size="lg" className="mt-4 h-10 px-4" onClick={onRetry}>
            <RefreshCw />
            다시 불러오기
          </Button>
        </>
      ) : (
        <>
          {/* 멤버가 아니면 RLS 때문에 방이 보이지 않는다. 없는 방과 같은 안내를 한다. */}
          <h1 className="text-[18px] font-semibold text-ink">방을 찾을 수 없어요</h1>
          <p className="mt-1 text-[14px] text-ink-muted">
            없어졌거나 내보내진 방일 수 있어요. 초대 코드가 있다면 로비에서 다시 들어와 주세요.
          </p>
        </>
      )}
      <Link
        to="/"
        className="mt-5 inline-flex items-center gap-1 text-[14px] font-semibold text-wine-700 underline-offset-4 hover:underline"
      >
        <ArrowLeft className="size-4" aria-hidden />
        로비로 가기
      </Link>
    </div>
  )
}
