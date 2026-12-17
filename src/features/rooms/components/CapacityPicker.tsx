import { cn } from '@/lib/utils'

const CAPACITIES = [2, 3, 4, 5, 6, 7, 8] as const

/** 정원 2~8명 고르기. min보다 작은 값(현재 인원보다 적은 정원)은 고를 수 없다. */
export function CapacityPicker({
  value,
  onChange,
  min = 2,
  hint,
}: {
  value: number
  onChange: (value: number) => void
  min?: number
  hint: string
}) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-[14px] font-semibold text-ink">정원</legend>
      <div className="grid grid-cols-7 gap-1.5">
        {CAPACITIES.map((n) => {
          const disabled = n < min
          return (
            <label
              key={n}
              className={cn(
                'tabular grid h-10 place-items-center rounded-lg border text-[15px] font-semibold transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-wine-600',
                value === n
                  ? 'border-wine-700 bg-wine-700 text-white'
                  : disabled
                    ? 'cursor-not-allowed border-line bg-secondary text-ink-muted line-through'
                    : 'cursor-pointer border-line-strong bg-surface text-ink hover:bg-wine-50',
              )}
            >
              <input
                type="radio"
                name="capacity"
                value={n}
                checked={value === n}
                disabled={disabled}
                onChange={() => onChange(n)}
                className="sr-only"
              />
              {n}
            </label>
          )
        })}
      </div>
      <p className="text-[13px] text-ink-muted">{hint}</p>
    </fieldset>
  )
}
