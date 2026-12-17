import { Pause, Play, RotateCcw, SkipForward } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export type TimerPanelProps = {
  phase: 'focus' | 'break'
  round: number
  remaining: string
  progress: number // 0~1, 이번 페이즈에서 지난 비율
  startedAt: string
  durationMin: number
  next: string
  running: boolean
  canControl: boolean
  onToggle?: () => void
  onSkip?: () => void
  onReset?: () => void
}

const PHASE_LABEL = { focus: '집중 시간', break: '휴식 시간' } as const

export function TimerPanel(p: TimerPanelProps) {
  return (
    <section
      aria-labelledby="timer-title"
      className="flex flex-col rounded-xl border border-line bg-surface"
    >
      <header className="flex items-center justify-between border-b border-line px-5 py-3">
        <h2 id="timer-title" className="text-[15px] font-semibold text-ink">
          공유 타이머
        </h2>
        <span className="text-[13px] text-ink-muted">
          {p.canControl ? '방장으로 조작 중' : '방장만 조작할 수 있어요'}
        </span>
      </header>

      <div className="grid gap-4 px-5 pt-4 pb-4 sm:grid-cols-[1fr_auto] sm:items-end sm:gap-5 sm:pt-5">
        <div>
          <p className="flex items-center gap-2 text-[15px] font-semibold text-ink">
            <span
              aria-hidden
              className={cn(
                'size-2.5 rounded-full',
                p.phase === 'focus'
                  ? 'bg-lamp ring-4 ring-lamp-soft'
                  : 'bg-wine-600 ring-4 ring-wine-100',
              )}
            />
            {PHASE_LABEL[p.phase]} · {p.round}번째
            {!p.running && (
              <span className="rounded-sm bg-secondary px-1.5 py-0.5 text-xs font-medium text-ink-muted">
                일시정지됨
              </span>
            )}
          </p>
          <p
            className="tabular mt-1 text-[clamp(4rem,9vw,7rem)] leading-none font-bold tracking-[-0.04em] text-ink"
            aria-live="off"
          >
            {p.remaining}
          </p>
        </div>
        <dl className="tabular grid grid-cols-2 gap-x-5 gap-y-1 text-[13px] sm:grid-cols-1 sm:text-right">
          <dt className="sr-only">시작</dt>
          <dd className="text-ink-muted">
            {p.startedAt} 시작 · {p.durationMin}분
          </dd>
          <dt className="sr-only">다음</dt>
          <dd className="text-ink-muted">다음: {p.next}</dd>
        </dl>
      </div>

      <div className="px-5">
        <div
          className="h-2 overflow-hidden rounded-full bg-secondary"
          role="progressbar"
          aria-label="이번 페이즈 진행"
          aria-valuenow={Math.round(p.progress * 100)}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div className="h-full rounded-full bg-lamp" style={{ width: `${p.progress * 100}%` }} />
        </div>
      </div>

      {p.canControl && (
        <div className="flex gap-2 px-5 pt-4 pb-5">
          <Button size="lg" className="h-10 px-4" onClick={p.onToggle}>
            {p.running ? <Pause /> : <Play />}
            {p.running ? '일시정지' : '다시 시작'}
          </Button>
          <Button size="lg" variant="outline" className="h-10 px-4" onClick={p.onSkip}>
            <SkipForward />
            {p.phase === 'focus' ? '휴식으로 넘기기' : '집중으로 넘기기'}
          </Button>
          <Button
            size="lg"
            variant="ghost"
            className="h-10 px-3 text-ink-muted"
            onClick={p.onReset}
            aria-label="초기화"
          >
            <RotateCcw />
            <span className="hidden sm:inline">초기화</span>
          </Button>
        </div>
      )}
    </section>
  )
}
