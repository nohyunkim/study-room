import type { ReactNode } from 'react'

export type TodaySummaryProps = {
  studiedMin: number
  goalMin: number
  /** 맨 아래에 붙는 줄 (예: 학습 기록 바로가기) */
  footer?: ReactNode
}

/** 분 → "2시간 18분" */
function formatMinutes(min: number) {
  const h = Math.floor(min / 60)
  const m = min % 60
  if (h === 0) return `${m}분`
  return m === 0 ? `${h}시간` : `${h}시간 ${m}분`
}

export function TodaySummary({ studiedMin, goalMin, footer }: TodaySummaryProps) {
  const rate = goalMin > 0 ? studiedMin / goalMin : 0
  const pct = Math.round(rate * 100)
  const left = Math.max(goalMin - studiedMin, 0)

  return (
    <section
      aria-labelledby="today-title"
      className="flex flex-col overflow-hidden rounded-xl border border-line bg-surface"
    >
      <h2 id="today-title" className="sr-only">
        오늘 내 공부
      </h2>
      <div className="grid grid-cols-3 divide-x divide-line bg-wine-50/60">
        <Stat label="오늘 내 공부" value={formatMinutes(studiedMin)} />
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
      {footer && <div className="border-t border-line">{footer}</div>}
    </section>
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
