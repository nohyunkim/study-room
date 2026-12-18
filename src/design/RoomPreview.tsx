import { useState } from 'react'
import { Copy, PenLine, Sparkles } from 'lucide-react'
import { toast } from 'sonner'
import { AppHeader, type HeaderRoom } from '@/components/layout/AppHeader'
import { Button } from '@/components/ui/button'
import { signOut } from '@/features/auth/signOut'
import { useSession } from '@/features/auth/session'
import { Carrel, type CarrelSeat } from '@/features/rooms/components/Carrel'
import { TimerPanel } from '@/features/timer/components/TimerPanel'
import { TodaySummary } from '@/features/timer/components/TodaySummary'

// 디자인 시스템 확인용 방 화면. 모든 값은 예시 데이터다. 실제 화면은 pages/RoomPage.tsx.
const rooms: HeaderRoom[] = [
  { id: 'r1', name: '국가직 9급 아침반', online: 6, capacity: 8, active: true },
  { id: 'r2', name: '전기기사 필기', online: 2, capacity: 6 },
  { id: 'r3', name: '토익 900 스터디', online: 0, capacity: 4 },
]

const seats: CarrelSeat[] = [
  { kind: 'taken', no: 1, nickname: '열공중', status: 'focus', isOwner: true },
  { kind: 'taken', no: 2, nickname: '민트초코', status: 'focus', isMe: true },
  { kind: 'taken', no: 3, nickname: '새벽다섯시', status: 'focus' },
  { kind: 'taken', no: 4, nickname: '합격가즈아', status: 'focus' },
  { kind: 'taken', no: 5, nickname: '도서관고양이', status: 'away', note: '6분' },
  { kind: 'taken', no: 6, nickname: '커피는아아', status: 'break' },
  { kind: 'empty', no: 7 },
  { kind: 'empty', no: 8 },
]

export function RoomPreview() {
  const focusing = seats.filter((s) => s.kind === 'taken' && s.status === 'focus').length
  const taken = seats.filter((s) => s.kind === 'taken').length
  const { session } = useSession()
  const [running, setRunning] = useState(true)
  const [phase, setPhase] = useState<'focus' | 'break'>('focus')

  return (
    <div className="min-h-dvh">
      <AppHeader
        rooms={rooms}
        nickname="민트초코"
        email={session?.user.email}
        onSignOut={signOut}
      />

      <main className="mx-auto flex max-w-[1400px] flex-col gap-4 px-4 py-5 sm:gap-5 sm:px-8 sm:py-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-[28px] leading-tight font-bold tracking-[-0.02em] text-ink">
              국가직 9급 아침반
            </h1>
            <p className="mt-1 text-[14px] text-ink-muted">
              방장 열공중 · {seats.length}석 중 {taken}석 사용 중 · 예시 데이터
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[13px] text-ink-muted">초대 코드</span>
            <code className="tabular rounded-md border border-line-strong bg-surface px-3 py-1.5 font-mono text-[15px] font-semibold tracking-[0.18em] text-ink">
              K7PM-Q2XR
            </code>
            <Button
              variant="outline"
              size="lg"
              className="h-9"
              onClick={() => toast.success('초대 코드를 복사했어요')}
            >
              <Copy />
              복사
            </Button>
          </div>
        </div>

        <div className="grid gap-4 sm:gap-5 lg:grid-cols-[5fr_6fr] lg:grid-rows-[auto_1fr]">
          <TimerPanel
            phase={phase}
            round={3}
            remaining={phase === 'focus' ? '38:12' : '10:00'}
            progress={phase === 'focus' ? 0.24 : 0}
            view={running ? 'running' : 'paused'}
            endsAt="11:10"
            durationMin={phase === 'focus' ? 50 : 10}
            next={phase === 'focus' ? '휴식 10분' : '집중 50분'}
            canControl
            onStart={() => setRunning(true)}
            onPause={() => setRunning(false)}
            onSkip={() => {
              setPhase((p) => (p === 'focus' ? 'break' : 'focus'))
              setRunning(true)
            }}
            onReset={() => {
              setPhase('focus')
              setRunning(false)
            }}
          />

          <section
            aria-labelledby="hall-title"
            className="flex flex-col rounded-xl border border-line bg-surface lg:row-span-2"
          >
            <header className="flex items-center justify-between border-b border-line px-5 py-3">
              <h2 id="hall-title" className="text-[15px] font-semibold text-ink">
                열람실
              </h2>
              <p className="text-[13px] text-ink-muted">
                <span className="font-semibold text-lamp-ink">{focusing}명 집중 중</span> · {taken}
                명 입장
              </p>
            </header>
            <div className="grid flex-1 grid-cols-2 content-start gap-3 bg-ground/60 p-4 sm:grid-cols-4">
              {seats.map((s) => (
                <Carrel key={s.no} seat={s} />
              ))}
            </div>
          </section>

          <TodaySummary
            studiedMin={138}
            goalMin={240}
            footer={
              <div className="flex flex-wrap items-center gap-x-5 gap-y-3 px-5 py-3.5">
                <p className="text-[14px] text-ink-muted">
                  오늘 학습 기록 <span className="tabular font-semibold text-ink">2개</span>
                </p>
                <p className="flex items-center gap-1.5 text-[14px] text-ink-muted">
                  <Sparkles className="size-4 text-wine-600" aria-hidden />
                  <span>
                    AI 퀴즈 <span className="tabular font-semibold text-ink">4/5</span>회 남음
                  </span>
                </p>
                <Button size="lg" variant="outline" className="ml-auto h-9 px-3">
                  <PenLine />
                  학습 기록 쓰기
                </Button>
              </div>
            }
          />
        </div>
      </main>
    </div>
  )
}
