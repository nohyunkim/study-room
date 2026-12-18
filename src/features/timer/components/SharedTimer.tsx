import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import {
  formatRemaining,
  nextPhase,
  progress,
  remainingMs,
  type TimerPhase,
  type TimerState,
} from '../timerMath'
import type { RoomTimerActions } from '../useRoomTimer'
import { TimerPanel, type TimerView } from './TimerPanel'
import { TimerSettingsDialog } from './TimerSettingsDialog'

const PHASE_NAME: Record<TimerPhase, string> = { focus: '집중', break: '휴식' }
const clockFormat = new Intl.DateTimeFormat('ko-KR', {
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
})

/**
 * 공유 타이머 패널. 남은 시간은 서버가 기록한 값과 보정한 시계로 이 화면에서 계산한다.
 * 매초 다시 그리는 건 이 컴포넌트뿐이라 방 화면 전체가 다시 그려지지 않는다.
 */
export function SharedTimer({
  timer,
  offset,
  canControl,
  actions,
  roomName,
}: {
  timer: TimerState
  offset: number
  canControl: boolean
  actions: RoomTimerActions
  roomName: string
}) {
  const localNow = useTicker(timer.status === 'running')
  const now = localNow + offset
  const [pending, setPending] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)

  const remaining = remainingMs(timer, now)
  const view: TimerView =
    timer.status === 'running' ? (remaining === 0 ? 'finished' : 'running') : timer.status
  const label = formatRemaining(remaining)
  const next = nextPhase(timer.phase)

  // 탭 제목에도 남은 시간을 보여서 다른 창을 보다가도 확인할 수 있게 한다.
  useEffect(() => {
    const prev = document.title
    document.title =
      view === 'idle'
        ? `${roomName} · StudyRoom`
        : `${view === 'finished' ? '끝' : label} ${PHASE_NAME[timer.phase]} · ${roomName}`
    return () => {
      document.title = prev
    }
  }, [view, label, timer.phase, roomName])

  async function act(call: () => Promise<string | null>) {
    setPending(true)
    const error = await call()
    setPending(false)
    if (error) toast.error(error)
  }

  return (
    <>
      <TimerPanel
        phase={timer.phase}
        round={timer.round}
        view={view}
        remaining={label}
        progress={progress(timer, now)}
        endsAt={clockFormat.format(localNow + remaining)}
        durationMin={Math.round(timer.durationSec / 60)}
        next={`${PHASE_NAME[next]} ${Math.round((next === 'focus' ? timer.focusSec : timer.breakSec) / 60)}분`}
        canControl={canControl}
        pending={pending}
        onStart={() => act(actions.start)}
        onPause={() => act(actions.pause)}
        onSkip={() => act(() => actions.setPhase(next))}
        onReset={() => act(actions.reset)}
        onSettings={() => setSettingsOpen(true)}
      />
      {canControl && (
        <TimerSettingsDialog
          open={settingsOpen}
          onOpenChange={setSettingsOpen}
          focusMin={Math.round(timer.focusSec / 60)}
          breakMin={Math.round(timer.breakSec / 60)}
          appliesNow={timer.status === 'idle'}
          onSave={async (focusMin, breakMin) => {
            const error = await actions.configure(focusMin, breakMin)
            if (!error) toast.success('타이머 시간을 바꿨어요')
            return error
          }}
        />
      )}
    </>
  )
}

/**
 * 흐르는 동안만 0.25초마다 내 시계 시각을 갱신한다. 1초 간격이면 초가 바뀌는 순간이 최대 1초 늦는다.
 * 멈춰 있을 때는 남은 시간이 시각과 상관없으므로 갱신하지 않는다.
 */
function useTicker(active: boolean) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!active) return
    const id = window.setInterval(() => setNow(Date.now()), 250)
    return () => window.clearInterval(id)
  }, [active])
  return now
}
