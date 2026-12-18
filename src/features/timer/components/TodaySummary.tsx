import type { ReactNode } from 'react'
import { formatMinutes } from '@/lib/format'

export type TodaySummaryProps = {
  /** 오늘 남긴 학습 기록의 공부 시간 합계. 불러오는 중이면 null */
  studiedMin: number | null
  /** 오늘 남긴 기록 수 */
  logCount?: number
  /** 하루 목표 (#29). 없으면 목표 칸 대신 기록 수를 보여준다 */
  goalMin?: number
  /** 맨 아래에 붙는 줄 (예: 학습 기록 바로가기) */
  footer?: ReactNode
}

export function TodaySummary({ studiedMin, logCount, goalMin, footer }: TodaySummaryProps) {
  const studied = studiedMin ?? 0
  const loading = studiedMin === null

  return (
    <section
      aria-labelledby="today-title"
      className="flex flex-col overflow-hidden rounded-xl border border-line bg-surface"
    >
      <h2 id="today-title" className="sr-only">
        오늘 내 공부
      </h2>
      {goalMin === undefined ? (
        <div className="grid grid-cols-2 divide-x divide-line bg-wine-50/60" aria-busy={loading}>
          <Stat label="오늘 내 공부" value={loading ? '–' : formatMinutes(studied)} />
          <Stat label="오늘 남긴 기록" value={loading ? '–' : `${logCount ?? 0}개`} />
        </div>
      ) : (
        <GoalStats studied={studied} goalMin={goalMin} />
      )}
      {footer && <div className="border-t border-line">{footer}</div>}
    </section>
  )
}

function GoalStats({ studied, goalMin }: { studied: number; goalMin: number }) {
  const rate = goalMin > 0 ? studied / goalMin : 0
  const pct = Math.round(rate * 100)
  const left = Math.max(goalMin - studied, 0)
  return (
    <div className="grid grid-cols-3 divide-x divide-line bg-wine-50/60">
      <Stat label="오늘 내 공부" value={formatMinutes(studied)} />
      <div className="px-3 py-3.5 sm:px-5">
        <p className="text-[12px] font-medium text-ink-muted">목표 {formatMinutes(goalMin)}</p>
        <p className="tabular mt-0.5 text-lg font-bold text-ink sm:text-xl">{pct}%</p>
        <div
          className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-wine-100"
          role="progressbar"
          aria-label="오늘 목표 달성률"
          aria-valuenow={pct}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div
            className="h-full rounded-full bg-wine-700"
            style={{ width: `${Math.min(pct, 100)}%` }}
          />
        </div>
      </div>
      <Stat label="목표까지" value={left === 0 ? '달성!' : formatMinutes(left)} />
    </div>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="px-3 py-3.5 sm:px-5">
      <p className="text-[12px] font-medium text-ink-muted">{label}</p>
      <p className="tabular mt-0.5 text-lg font-bold text-ink sm:text-xl">{value}</p>
    </div>
  )
}
