import { useEffect, useId, useState, type FormEvent } from 'react'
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
import { Textarea } from '@/components/ui/textarea'
import { useSession } from '@/features/auth/session'
import { fetchPlanChoices } from '@/features/planner/plannerApi'
import { supabase } from '@/lib/supabase'
import {
  createLog,
  LOG_LIMITS,
  updateLog,
  validateLog,
  type StudyLog,
  type StudyLogInput,
} from '../studyLogs'

export type StudyLogTarget =
  /** 새 기록. 방 화면에서 쓰면 그 방이 붙고, 공부 시간은 타이머 집중 길이로 채운다 */
  | {
      kind: 'create'
      room?: { id: string; name: string }
      defaultMinutes?: number
      planId?: string
    }
  | { kind: 'edit'; log: StudyLog }

/** 학습 기록 쓰기·고치기 */
export function StudyLogDialog({
  target,
  onOpenChange,
  onSaved,
}: {
  /** null이면 닫힌다 */
  target: StudyLogTarget | null
  onOpenChange: (open: boolean) => void
  onSaved: () => void
}) {
  const { session } = useSession()
  return (
    <Dialog open={target !== null} onOpenChange={onOpenChange}>
      <DialogContent className="gap-0 p-0 sm:max-w-[560px]">
        {target && (
          <LogForm
            key={`${session?.user.id}:${target.kind}:${target.kind === 'edit' ? target.log.id : (target.planId ?? target.room?.id ?? '')}`}
            target={target}
            onSaved={() => {
              onSaved()
              onOpenChange(false)
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

function LogForm({ target, onSaved }: { target: StudyLogTarget; onSaved: () => void }) {
  const id = useId()
  const { session } = useSession()
  const userId = session?.user.id
  const initial =
    target.kind === 'edit'
      ? target.log
      : { subject: '', content: '', durationMin: target.defaultMinutes ?? 50 }
  const [subject, setSubject] = useState(initial.subject)
  const [content, setContent] = useState(initial.content)
  const [minutes, setMinutes] = useState(String(initial.durationMin))
  const [planId, setPlanId] = useState(
    target.kind === 'edit' ? (target.log.planId ?? '') : (target.planId ?? ''),
  )
  const [planSearch, setPlanSearch] = useState('')
  const [planChoices, setPlanChoices] = useState<
    { id: string; title: string; subject: string; planned_date: string }[]
  >([])
  const [planError, setPlanError] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const roomName = target.kind === 'edit' ? target.log.roomName : target.room?.name

  useEffect(() => {
    if (!userId) return
    let active = true
    void (async () => {
      try {
        const choices = await fetchPlanChoices(planSearch)
        if (planId && !choices.some((choice) => choice.id === planId)) {
          const { data, error: selectedError } = await supabase
            .from('study_plans')
            .select('id, title, subject, planned_date')
            .eq('id', planId)
            .maybeSingle()
          if (selectedError) throw selectedError
          if (data) choices.unshift(data)
        }
        if (active) {
          setPlanChoices(choices)
          setPlanError('')
        }
      } catch {
        if (active) setPlanError('연결할 계획을 불러오지 못했어요.')
      }
    })()
    return () => {
      active = false
    }
  }, [userId, planSearch, planId])

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    const input: StudyLogInput = {
      subject,
      content,
      durationMin: Number(minutes),
      planId: planId || null,
    }
    const invalid = validateLog(input)
    if (invalid) {
      setError(invalid)
      return
    }
    setPending(true)
    setError(null)
    const message =
      target.kind === 'edit'
        ? await updateLog(target.log.id, input)
        : await createLog(input, target.room?.id)
    setPending(false)
    if (message) setError(message)
    else onSaved()
  }

  const clearError = () => setError(null)

  return (
    <form onSubmit={onSubmit} noValidate>
      <DialogHeader className="border-b border-line px-5 py-4">
        <DialogTitle className="text-[17px] font-bold text-ink">
          {target.kind === 'edit' ? '학습 기록 고치기' : '학습 기록 쓰기'}
        </DialogTitle>
        <DialogDescription className="text-[14px] text-ink-muted">
          {roomName ? `「${roomName}」에서 공부한 기록이에요. ` : ''}나만 볼 수 있어요.
        </DialogDescription>
      </DialogHeader>

      <div className="flex flex-col gap-5 px-5 py-5">
        <div className="grid gap-4 sm:grid-cols-[1fr_9rem]">
          <div className="flex flex-col gap-2">
            <div className="flex items-baseline justify-between">
              <Label htmlFor={`${id}-subject`} className="text-[14px] font-semibold text-ink">
                과목·주제
              </Label>
              <span className="tabular text-[13px] text-ink-muted">
                {subject.trim().length}/{LOG_LIMITS.subject}
              </span>
            </div>
            <Input
              id={`${id}-subject`}
              value={subject}
              onChange={(e) => {
                setSubject(e.target.value)
                clearError()
              }}
              maxLength={LOG_LIMITS.subject}
              placeholder="예: 행정법 총론"
              autoComplete="off"
              className="h-11 bg-surface text-[15px]"
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${id}-minutes`} className="text-[14px] font-semibold text-ink">
              공부 시간
            </Label>
            <div className="relative">
              <Input
                id={`${id}-minutes`}
                type="number"
                inputMode="numeric"
                min={LOG_LIMITS.minutes.min}
                max={LOG_LIMITS.minutes.max}
                step={1}
                value={minutes}
                onChange={(e) => {
                  setMinutes(e.target.value)
                  clearError()
                }}
                className="tabular h-11 [appearance:textfield] bg-surface pr-9 text-[15px] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
              />
              <span
                aria-hidden
                className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-[14px] text-ink-muted"
              >
                분
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor={`${id}-plan`} className="text-[14px] font-semibold text-ink">
            관련 학습 계획 (선택)
          </Label>
          <Input
            aria-label="연결할 계획 검색"
            value={planSearch}
            onChange={(event) => setPlanSearch(event.target.value)}
            placeholder="계획 제목 검색"
          />
          <select
            id={`${id}-plan`}
            value={planId}
            onChange={(event) => setPlanId(event.target.value)}
            className="min-h-11 rounded-lg border border-line bg-surface px-3 text-sm"
          >
            <option value="">연결하지 않음</option>
            {planChoices.map((plan) => (
              <option key={plan.id} value={plan.id}>
                {plan.planned_date} · {plan.subject} · {plan.title}
              </option>
            ))}
          </select>
          {planError && (
            <p role="alert" className="text-sm text-destructive">
              {planError}
            </p>
          )}
          <p className="text-xs text-ink-muted">
            계획과 연결해도 실제 학습 시간은 이 기록의 공부 시간으로만 계산해요.
          </p>
        </div>

        <div className="flex flex-col gap-2">
          <div className="flex items-baseline justify-between">
            <Label htmlFor={`${id}-content`} className="text-[14px] font-semibold text-ink">
              공부한 내용
            </Label>
            <span className="tabular text-[13px] text-ink-muted">
              {content.trim().length.toLocaleString()}/{LOG_LIMITS.content.toLocaleString()}
            </span>
          </div>
          <Textarea
            id={`${id}-content`}
            value={content}
            onChange={(e) => {
              setContent(e.target.value)
              clearError()
            }}
            maxLength={LOG_LIMITS.content}
            aria-describedby={`${id}-content-hint`}
            placeholder={
              '예: 행정행위의 하자 — 무효와 취소의 구별 기준(중대명백설)\n취소사유 하자의 치유는 쟁송 제기 전까지만'
            }
            className="max-h-[40vh] min-h-36 bg-surface text-[15px] leading-relaxed"
          />
          <p id={`${id}-content-hint`} className="text-[13px] text-ink-muted">
            외운 개념이나 헷갈린 부분을 적어 두면, 이 기록으로 복습 퀴즈를 만들 수 있어요.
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
          {target.kind === 'edit' ? '저장' : '기록 남기기'}
        </Button>
      </DialogFooter>
    </form>
  )
}
