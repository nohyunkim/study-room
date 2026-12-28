import { Pause, Play, RotateCcw, Settings2, SkipForward } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

/** idle: 시작 전, finished: 시간이 다 됐고 방장이 다음으로 넘기기를 기다리는 중 */
export type TimerView = 'idle' | 'running' | 'paused' | 'finished'

export type TimerPanelProps = {
  phase: 'focus' | 'break'
  round: number
  view: TimerView
  remaining: string
  progress: number // 0~1, 이번 페이즈에서 지난 비율
  /** 흐르는 중일 때 끝나는 시각 (예: "10:42") */
  endsAt?: string
  durationMin: number
  next: string
  canControl: boolean
  /** 조작 요청을 보내는 중이면 버튼을 잠근다 */
  pending?: boolean
  onStart?: () => void
  onPause?: () => void
  onSkip?: () => void
  onReset?: () => void
  onSettings?: () => void
}

const PHASE_LABEL = { focus: '집중 시간', break: '휴식 시간' } as const
const VIEW_TAG: Partial<Record<TimerView, string>> = {
  idle: '시작 전',
  paused: '일시정지됨',
  finished: '시간이 다 됐어요',
}

export function TimerPanel(p: TimerPanelProps) {
  const tag = VIEW_TAG[p.view]
  const skipLabel =
    p.view === 'finished'
      ? p.phase === 'focus'
        ? '휴식 시작'
        : '다음 집중 시작'
      : p.phase === 'focus'
        ? '휴식으로 넘기기'
        : '집중으로 넘기기'

  return (
    <section
      aria-labelledby="timer-title"
      className="flex flex-col rounded-xl border border-line bg-surface"
    >
      <header className="flex min-h-12 items-center justify-between border-b border-line px-5 py-2">
        <h2 id="timer-title" className="text-[15px] font-semibold text-ink">
          공유 타이머
        </h2>
        {p.canControl ? (
          <Button
            variant="ghost"
            size="sm"
            className="-mr-2 min-h-11 text-[13px] text-ink-muted"
            onClick={p.onSettings}
            disabled={p.pending}
          >
            <Settings2 />
            시간 설정
          </Button>
        ) : (
          <span className="text-[13px] text-ink-muted">방장만 조작할 수 있어요</span>
        )}
      </header>

      <div className="grid gap-4 px-5 pt-4 pb-4 sm:grid-cols-[1fr_auto] sm:items-end sm:gap-5 sm:pt-5">
        <div>
          <p className="flex flex-wrap items-center gap-2 text-[15px] font-semibold text-ink">
            <span
              aria-hidden
              className={cn(
                'size-2.5 rounded-full',
                p.phase === 'focus'
                  ? 'bg-lamp ring-4 ring-lamp-soft'
                  : 'bg-wine-600 ring-4 ring-wine-100',
              )}
            />
            <span className="tabular">
              {PHASE_LABEL[p.phase]} · {p.round}번째
            </span>
            {tag && (
              <span className="rounded-sm bg-secondary px-1.5 py-0.5 text-xs font-medium text-ink-muted">
                {tag}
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
          <dt className="sr-only">길이</dt>
          <dd className="text-ink-muted">
            {p.view === 'running' && p.endsAt ? `${p.endsAt}에 끝나요 · ` : ''}
            {p.durationMin}분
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

      {p.canControl ? (
        <div className="flex flex-wrap gap-1.5 px-5 pt-4 pb-5 sm:gap-2">
          {p.view === 'finished' ? (
            <Button size="lg" className="min-h-11 px-4" onClick={p.onSkip} disabled={p.pending}>
              <Play />
              {skipLabel}
            </Button>
          ) : (
            <>
              <Button
                size="lg"
                className="min-h-11 px-4"
                onClick={p.view === 'running' ? p.onPause : p.onStart}
                disabled={p.pending}
              >
                {p.view === 'running' ? <Pause /> : <Play />}
                {p.view === 'running' ? '일시정지' : p.view === 'idle' ? '시작' : '다시 시작'}
              </Button>
              <Button
                size="lg"
                variant="outline"
                className="min-h-11 px-4"
                onClick={p.onSkip}
                disabled={p.pending}
              >
                <SkipForward />
                {skipLabel}
              </Button>
            </>
          )}
          {p.view !== 'idle' && (
            <Button
              size="lg"
              variant="ghost"
              className="min-h-11 px-2.5 text-ink-muted sm:px-3"
              onClick={p.onReset}
              disabled={p.pending}
              aria-label="초기화"
            >
              <RotateCcw />
              <span className="hidden sm:inline">초기화</span>
            </Button>
          )}
        </div>
      ) : (
        <p className="px-5 pt-3 pb-4 text-[13px] text-ink-muted">
          {p.view === 'idle'
            ? '방장이 시작하면 모두의 화면에서 함께 흘러가고, 내 상태도 집중·휴식에 맞춰 바뀌어요.'
            : p.view === 'finished'
              ? '방장이 다음 시간을 시작할 때까지 기다려 주세요.'
              : '모두 같은 시계를 보고 있어요. 내 상태는 직접 바꿀 수도 있어요.'}
        </p>
      )}
    </section>
  )
}
