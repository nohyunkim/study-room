import { cn } from '@/lib/utils'
import { PRESENCE_STATUS, SELECTABLE_STATUSES, type SelectableStatus } from '../status'

/**
 * 내 상태 고르기 (집중 중 / 휴식 중). 자리비움은 화면을 떠나면 자동으로 바뀐다.
 * 공유 타이머가 집중·휴식으로 넘어가면 방 화면이 이 값을 자동으로 맞춘다 (#16).
 */
export function StatusPicker({
  value,
  onChange,
}: {
  value: SelectableStatus
  onChange: (value: SelectableStatus) => void
}) {
  return (
    <div
      role="radiogroup"
      aria-label="내 상태"
      className="inline-flex rounded-lg border border-line-strong bg-surface p-0.5"
    >
      {SELECTABLE_STATUSES.map((s) => {
        const { label, icon: Icon } = PRESENCE_STATUS[s]
        const selected = value === s
        return (
          <button
            key={s}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(s)}
            className={cn(
              'flex h-8 items-center gap-1.5 rounded-md px-3 text-[13px] font-semibold transition-colors',
              selected
                ? s === 'focus'
                  ? 'bg-lamp-soft text-lamp-ink'
                  : 'bg-wine-100 text-wine-900'
                : 'text-ink-muted hover:text-ink',
            )}
          >
            <Icon className="size-3.5" aria-hidden />
            {label}
          </button>
        )
      })}
    </div>
  )
}
