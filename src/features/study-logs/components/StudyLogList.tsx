import { useState } from 'react'
import { Link } from 'react-router'
import { DoorOpen, Loader2, MoreHorizontal, Pencil, Sparkles, Trash2 } from 'lucide-react'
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

/** 기록마다 붙는 퀴즈 버튼에 필요한 것 */
export type LogQuizActions = {
  /** 기록 id → 그 기록으로 만든 퀴즈 (최신순) */
  byLog: Record<string, { id: string }[]>
  /** 지금 퀴즈를 만들고 있는 기록 */
  pendingLogId: string | null
  /** 오늘 횟수를 다 썼으면 true */
  exhausted: boolean
  onMake: (log: StudyLog) => void
}

/** 내 학습 기록을 한국 날짜별로 묶어 보여준다. 날짜마다 그날 공부 시간 합계를 붙인다. */
export function StudyLogList({
  logs,
  now,
  onEdit,
  onDelete,
  quiz,
}: {
  logs: StudyLog[]
  now: number
  onEdit: (log: StudyLog) => void
  onDelete: (log: StudyLog) => void
  quiz?: LogQuizActions
}) {
  const days = groupByDay(logs)
  return (
    <div className="flex flex-col gap-6">
      {days.map((day, index) => {
        const first = Date.parse(day.logs[0].createdAt)
        const total = day.logs.reduce((sum, l) => sum + l.durationMin, 0)
        const titleId = `day-${day.key}-${index}`
        return (
          <section key={titleId} aria-labelledby={titleId}>
            <header className="mb-2 flex items-baseline justify-between px-1">
              <h2 id={titleId} className="text-[16px] font-bold text-ink">
                {formatDay(first, now)}
              </h2>
              <p className="tabular text-[13px] text-ink-muted">
                {day.logs.length}개 · {formatMinutes(total)}
              </p>
            </header>
            <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
              {day.logs.map((log) => (
                <LogItem key={log.id} log={log} onEdit={onEdit} onDelete={onDelete} quiz={quiz} />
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
  quiz,
}: {
  log: StudyLog
  onEdit: (log: StudyLog) => void
  onDelete: (log: StudyLog) => void
  quiz?: LogQuizActions
}) {
  const [expanded, setExpanded] = useState(false)
  // 대략 세 줄을 넘는 긴 기록만 접는다
  const long = log.content.length > 160 || log.content.split('\n').length > 3

  return (
    <li className="flex gap-3 px-5 py-4">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h3 className="min-w-0 max-w-full text-[16px] font-semibold [overflow-wrap:anywhere] text-ink">
            {log.subject}
          </h3>
          <p className="tabular flex flex-wrap items-center gap-x-2 text-[13px] text-ink-muted">
            <span>{formatClock(Date.parse(log.createdAt))}</span>
            <span aria-hidden>·</span>
            <span className="font-bold text-wine-900">{formatMinutes(log.durationMin)}</span>
            {log.roomName && (
              <>
                <span aria-hidden>·</span>
                <span className="inline-flex items-center gap-1">
                  <DoorOpen className="size-3.5" aria-hidden />
                  <span className="sr-only">방</span>
                  <span className="[overflow-wrap:anywhere]">{log.roomName}</span>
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
        {quiz && <QuizActions log={log} quiz={quiz} />}
      </div>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon-lg"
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

function QuizActions({ log, quiz }: { log: StudyLog; quiz: LogQuizActions }) {
  const pending = quiz.pendingLogId === log.id
  const past = quiz.byLog[log.id] ?? []
  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
      <Button
        variant="outline"
        size="sm"
        disabled={quiz.pendingLogId !== null || quiz.exhausted}
        onClick={() => quiz.onMake(log)}
        aria-busy={pending}
      >
        {pending ? <Loader2 className="animate-spin" aria-hidden /> : <Sparkles aria-hidden />}
        {pending ? '문제를 만드는 중…' : '퀴즈 만들기'}
      </Button>
      {past.length > 0 && (
        <Link
          to={`/quiz/${past[0].id}`}
          className="tabular text-[13px] font-semibold text-wine-700 underline-offset-4 hover:underline"
        >
          지난 퀴즈 {past.length}개 · 최근 것 풀기
        </Link>
      )}
    </div>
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
