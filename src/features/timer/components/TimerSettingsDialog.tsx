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

// 서버 timer_configure의 범위와 같다.
const FOCUS = { min: 5, max: 180 }
const BREAK = { min: 1, max: 60 }

/** 방장 전용: 집중·휴식 길이(분) 바꾸기 */
export function TimerSettingsDialog({
  open,
  onOpenChange,
  focusMin,
  breakMin,
  appliesNow,
  onSave,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  focusMin: number
  breakMin: number
  /** 시작 전이면 지금 시계에도 바로 반영된다 */
  appliesNow: boolean
  onSave: (focusMin: number, breakMin: number) => Promise<string | null>
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="gap-0 p-0 sm:max-w-[400px]">
        {open && (
          <SettingsForm
            focusMin={focusMin}
            breakMin={breakMin}
            appliesNow={appliesNow}
            onSave={onSave}
            onDone={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

function SettingsForm({
  focusMin,
  breakMin,
  appliesNow,
  onSave,
  onDone,
}: {
  focusMin: number
  breakMin: number
  appliesNow: boolean
  onSave: (focusMin: number, breakMin: number) => Promise<string | null>
  onDone: () => void
}) {
  const id = useId()
  const [focus, setFocus] = useState(String(focusMin))
  const [rest, setRest] = useState(String(breakMin))
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    const f = Number(focus)
    const b = Number(rest)
    if (!inRange(f, FOCUS) || !inRange(b, BREAK)) {
      setError(
        `집중은 ${FOCUS.min}~${FOCUS.max}분, 휴식은 ${BREAK.min}~${BREAK.max}분 사이로 정해 주세요.`,
      )
      return
    }
    setPending(true)
    setError(null)
    const message = await onSave(f, b)
    setPending(false)
    if (message) setError(message)
    else onDone()
  }

  return (
    <form onSubmit={onSubmit} noValidate>
      <DialogHeader className="border-b border-line px-5 py-4">
        <DialogTitle className="text-[17px] font-bold text-ink">타이머 시간</DialogTitle>
        <DialogDescription className="text-[14px] text-ink-muted">
          {appliesNow
            ? '바꾼 시간은 모든 멤버의 타이머에 바로 반영돼요.'
            : '지금 흐르는 시간은 그대로 두고, 다음 집중·휴식부터 적용돼요.'}
        </DialogDescription>
      </DialogHeader>
      <div className="flex flex-col gap-5 px-5 py-5">
        <div className="grid grid-cols-2 gap-4">
          <MinuteField
            id={`${id}-focus`}
            label="집중"
            value={focus}
            onChange={(v) => {
              setFocus(v)
              setError(null)
            }}
            range={FOCUS}
          />
          <MinuteField
            id={`${id}-break`}
            label="휴식"
            value={rest}
            onChange={(v) => {
              setRest(v)
              setError(null)
            }}
            range={BREAK}
          />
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

function MinuteField({
  id,
  label,
  value,
  onChange,
  range,
}: {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  range: { min: number; max: number }
}) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id} className="text-[14px] font-semibold text-ink">
        {label}
      </Label>
      <div className="relative">
        <Input
          id={id}
          type="number"
          inputMode="numeric"
          min={range.min}
          max={range.max}
          step={1}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-describedby={`${id}-hint`}
          className="tabular h-11 [appearance:textfield] bg-surface pr-9 text-[15px] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
        />
        <span
          aria-hidden
          className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-[14px] text-ink-muted"
        >
          분
        </span>
      </div>
      <p id={`${id}-hint`} className="tabular text-[13px] text-ink-muted">
        {range.min}~{range.max}분
      </p>
    </div>
  )
}

function inRange(n: number, range: { min: number; max: number }) {
  return Number.isInteger(n) && n >= range.min && n <= range.max
}
