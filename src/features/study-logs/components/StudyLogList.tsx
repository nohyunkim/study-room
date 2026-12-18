import { useState } from 'react'
import { DoorOpen, MoreHorizontal, Pencil, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'
import { formatClock, formatDay, formatMinutes, kstDateKey } from '@/lib/format'
import type { StudyLog } from '../studyLogs'

/** 내 학습 기록을 한국 날짜별로 묶어 보여준다. 날짜마다 그날 공부 시간 합계를 붙인다. */
export function StudyLogList({
  logs,
  now,
  onEdit,
  onDelete,
}: {
  logs: StudyLog[]
  now: number
  onEdit: (log: StudyLog) => void
  onDelete: (log: StudyLog) => void
}) {
  const days = groupByDay(logs)
  return (
    <div className="flex flex-col gap-6">
      {days.map((day) => {
        const first = Date.parse(day.logs[0].createdAt)
        const total = day.logs.reduce((sum, l) => sum + l.durationMin, 0)
        const titleId = `day-${day.key}`
        return (
          <section key={day.key} aria-labelledby={titleId}>
            <header className="mb-2 flex items-baseline justify-between px-1">
              <h2 id={titleId} className="text-[15px] font-semibold text-ink">
                {formatDay(first, now)}
              </h2>
              <p className="tabular text-[13px] text-ink-muted">
                {day.logs.length}개 · {formatMinutes(total)}
              </p>
            </header>
            <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
              {day.logs.map((log) => (
                <LogItem key={log.id} log={log} onEdit={onEdit} onDelete={onDelete} />
              ))}
            </ul>
          </section>
        )
      })}
    </div>
  )
}

function LogItem({
  log,
  onEdit,
  onDelete,
}: {
  log: StudyLog
  onEdit: (log: StudyLog) => void
  onDelete: (log: StudyLog) => void
}) {
  const [expanded, setExpanded] = useState(false)
  // 대략 세 줄을 넘는 긴 기록만 접는다
  const long = log.content.length > 160 || log.content.split('\n').length > 3

  return (
    <li className="flex gap-3 px-5 py-4">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h3 className="text-[16px] font-semibold break-words text-ink">{log.subject}</h3>
          <p className="tabular flex flex-wrap items-center gap-x-2 text-[13px] text-ink-muted">
            <span>{formatClock(Date.parse(log.createdAt))}</span>
            <span aria-hidden>·</span>
            <span className="font-semibold text-ink">{formatMinutes(log.durationMin)}</span>
            {log.roomName && (
              <>
                <span aria-hidden>·</span>
                <span className="inline-flex items-center gap-1">
                  <DoorOpen className="size-3.5" aria-hidden />
                  <span className="sr-only">방</span>
                  {log.roomName}
                </span>
              </>
            )}
          </p>
        </div>
        <p
          className={cn(
            'mt-1.5 text-[15px] leading-relaxed break-words whitespace-pre-wrap text-ink',
            long && !expanded && 'line-clamp-3',
          )}
        >
          {log.content}
        </p>
        {long && (
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            aria-expanded={expanded}
            className="mt-1 text-[13px] font-semibold text-wine-700 underline-offset-4 hover:underline"
          >
            {expanded ? '접기' : '전체 보기'}
          </button>
        )}
      </div>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            className="-mr-2 shrink-0 text-ink-muted"
            aria-label={`${log.subject} 기록 메뉴`}
          >
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => onEdit(log)}>
            <Pencil />
            고치기
          </DropdownMenuItem>
          <DropdownMenuItem variant="destructive" onSelect={() => onDelete(log)}>
            <Trash2 />
            지우기
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  )
}

function groupByDay(logs: StudyLog[]) {
  const days: { key: string; logs: StudyLog[] }[] = []
  for (const log of logs) {
    const key = kstDateKey(Date.parse(log.createdAt))
    const last = days.at(-1)
    if (last?.key === key) last.logs.push(log)
    else days.push({ key, logs: [log] })
  }
  return days
}
