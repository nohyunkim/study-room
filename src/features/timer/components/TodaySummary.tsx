import type { ReactNode } from 'react'
import { Pencil } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { formatMinutes } from '@/lib/format'
import { goalProgress } from '@/features/study-logs/studySummary'

export type TodaySummaryProps = {
  /** 오늘(한국 시간) 남긴 학습 기록의 공부 시간 합계. 불러오는 중이면 null */
  studiedMin: number | null
  /** 하루 목표(분). 불러오는 중이면 null */
  goalMin: number | null
  /** 있으면 목표 칸을 눌러 목표를 바꿀 수 있다 */
  onEditGoal?: () => void
  /** Keep the last successful total visible, but make a failed refresh explicit. */
  loadError?: boolean
  onRetry?: () => void
  /** 맨 아래에 붙는 줄 (예: 학습 기록 바로가기) */
  footer?: ReactNode
}

/** 오늘 내 공부 · 목표 달성률 · 목표까지 남은 시간 (3칸 통계 줄) */
export function TodaySummary({
  studiedMin,
  goalMin,
  onEditGoal,
  loadError,
  onRetry,
  footer,
}: TodaySummaryProps) {
  const loading = studiedMin === null || goalMin === null
  const studied = studiedMin ?? 0
  const goal = goalMin ?? 0
  const { percent: pct, barPercent, remainingMin: left } = goalProgress(studied, goal)
  const goalLabel = goalMin === null ? '목표' : `목표 ${formatMinutes(goalMin)}`

  return (
    <section
      aria-labelledby="today-title"
      className="flex flex-col overflow-hidden rounded-xl border border-line bg-surface"
    >
      <h2 id="today-title" className="sr-only">
        오늘 내 공부
      </h2>
      <div className="grid grid-cols-2 bg-wine-50/60 sm:grid-cols-3" aria-busy={loading}>
        <Stat
          label="오늘 내 공부"
          value={studiedMin === null ? '–' : formatMinutes(studied)}
          className="border-r border-line"
        />
        <div className="px-4 py-3.5 sm:border-r sm:border-line sm:px-5">
          {onEditGoal && goalMin !== null ? (
            <button
              type="button"
              onClick={onEditGoal}
              aria-label={`하루 목표 바꾸기, 지금 ${formatMinutes(goalMin)}`}
              className="-mx-1 -my-0.5 inline-flex items-center gap-1 rounded px-1 py-0.5 text-[12px] font-medium text-ink-muted hover:bg-wine-100 hover:text-ink"
            >
              {goalLabel}
              <Pencil className="size-3" aria-hidden />
            </button>
          ) : (
            <p className="text-[12px] font-medium text-ink-muted">{goalLabel}</p>
          )}
          <p className="tabular mt-0.5 text-lg font-bold text-ink sm:text-xl">
            {loading ? '–' : `${pct}%`}
          </p>
          <div
            className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-wine-100"
            role="progressbar"
            aria-label="오늘 목표 달성률"
            aria-valuenow={loading ? undefined : barPercent}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div
              className="h-full rounded-full bg-wine-700 transition-[width] duration-500 ease-out"
              style={{ width: `${loading ? 0 : barPercent}%` }}
            />
          </div>
        </div>
        <Stat
          label="목표까지"
          value={loading ? '–' : left === 0 ? '달성!' : formatMinutes(left)}
          className="col-span-2 border-t border-line sm:col-span-1 sm:border-t-0"
        />
      </div>
      {loadError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-2 border-t border-line px-3 py-2 text-[13px] text-destructive sm:px-5"
        >
          <span>오늘 학습 시간을 새로 확인하지 못했어요.</span>
          {onRetry && (
            <Button variant="outline" size="sm" onClick={onRetry}>
              다시 시도
            </Button>
          )}
        </div>
      )}
      {footer && <div className="border-t border-line">{footer}</div>}
    </section>
  )
}

function Stat({
  label,
  value,
  className = '',
}: {
  label: string
  value: string
  className?: string
}) {
  return (
    <div className={`px-4 py-3.5 sm:px-5 ${className}`}>
      <p className="text-[12px] font-medium text-ink-muted">{label}</p>
      <p className="tabular mt-0.5 text-lg font-bold text-ink sm:text-xl">{value}</p>
    </div>
  )
}
