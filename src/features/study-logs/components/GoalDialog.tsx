import { useId, useState, type FormEvent } from 'react'
import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { formatMinutes } from '@/lib/format'
import { cn } from '@/lib/utils'
import { GOAL_LIMITS } from '../dailyGoal'

const PRESET_HOURS = [2, 3, 4, 6, 8]

/** 하루 목표 공부 시간 바꾸기. 자주 쓰는 시간은 버튼으로, 그 밖은 시간 단위로 직접 적는다. */
export function GoalDialog({
  open,
  onOpenChange,
  minutes,
  onSave,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  minutes: number
  onSave: (minutes: number) => Promise<string | null>
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="gap-0 p-0 sm:max-w-[420px]">
        {open && <GoalForm minutes={minutes} onSave={onSave} onDone={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  )
}

function GoalForm({
  minutes,
  onSave,
  onDone,
}: {
  minutes: number
  onSave: (minutes: number) => Promise<string | null>
  onDone: () => void
}) {
  const id = useId()
  const [hours, setHours] = useState(String(minutes / 60))
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const value = Math.round(Number(hours) * 60)
  const valid =
    hours.trim() !== '' &&
    Number.isFinite(value) &&
    value >= GOAL_LIMITS.min &&
    value <= GOAL_LIMITS.max

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (!valid) {
      setError('목표는 30분(0.5시간)에서 12시간 사이로 정해 주세요.')
      return
    }
    setPending(true)
    setError(null)
    const message = await onSave(value)
    setPending(false)
    if (message) setError(message)
    else onDone()
  }

  return (
    <form onSubmit={onSubmit} noValidate>
      <DialogHeader className="border-b border-line px-5 py-4">
        <DialogTitle className="text-[17px] font-bold text-ink">하루 목표</DialogTitle>
        <DialogDescription className="text-[14px] text-ink-muted">
          오늘 남긴 학습 기록의 공부 시간을 이 목표와 비교해요.
        </DialogDescription>
      </DialogHeader>
      <div className="flex flex-col gap-4 px-5 py-5">
        <div role="group" aria-label="자주 쓰는 목표" className="flex flex-wrap gap-2">
          {PRESET_HOURS.map((h) => {
            const selected = value === h * 60
            return (
              <button
                key={h}
                type="button"
                aria-pressed={selected}
                onClick={() => {
                  setHours(String(h))
                  setError(null)
                }}
                className={cn(
                  'tabular h-9 rounded-lg border px-3.5 text-[14px] font-semibold transition-colors',
                  selected
                    ? 'border-wine-700 bg-wine-700 text-white'
                    : 'border-line-strong bg-surface text-ink hover:bg-wine-50',
                )}
              >
                {h}시간
              </button>
            )
          })}
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor={`${id}-hours`} className="text-[14px] font-semibold text-ink">
            직접 정하기
          </Label>
          <div className="relative w-40">
            <Input
              id={`${id}-hours`}
              type="number"
              inputMode="decimal"
              min={0.5}
              max={12}
              step={0.5}
              value={hours}
              onChange={(e) => {
                setHours(e.target.value)
                setError(null)
              }}
              aria-describedby={`${id}-hint`}
              className="tabular h-11 [appearance:textfield] bg-surface pr-12 text-[15px] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
            />
            <span
              aria-hidden
              className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-[14px] text-ink-muted"
            >
              시간
            </span>
          </div>
          <p id={`${id}-hint`} className="tabular text-[13px] text-ink-muted">
            {valid ? `하루 ${formatMinutes(value)}` : '0.5~12시간'}
          </p>
        </div>
        {error && (
          <p
            role="alert"
            className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-[14px] text-destructive"
          >
            {error}
          </p>
        )}
      </div>
      <DialogFooter className="mx-0 mb-0 border-t border-line bg-wine-50/60 px-5 py-4">
        <Button type="submit" size="lg" className="h-10 px-5" disabled={pending}>
          {pending && <Loader2 className="animate-spin" aria-hidden />}
          저장
        </Button>
      </DialogFooter>
    </form>
  )
}
