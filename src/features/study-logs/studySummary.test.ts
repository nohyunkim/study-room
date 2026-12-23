import { describe, expect, it } from 'vitest'
import { kstDateKey, kstDayStart } from '@/lib/format'
import { goalProgress } from './studySummary'

describe('study totals and Korea date boundary', () => {
  it.each([
    [0, 120, 0, 0, 120],
    [60, 120, 50, 50, 60],
    [120, 120, 100, 100, 0],
    [180, 120, 150, 100, 0],
  ])('handles studied %i and goal %i', (studied, goal, percent, barPercent, remainingMin) => {
    expect(goalProgress(studied, goal)).toEqual({ percent, barPercent, remainingMin })
  })

  it('starts a new Korea day at 15:00 UTC', () => {
    const before = Date.parse('2026-12-23T14:59:59.999Z')
    const after = Date.parse('2026-12-23T15:00:00.000Z')
    expect(kstDateKey(before)).toBe('2026-12-23')
    expect(kstDateKey(after)).toBe('2026-12-24')
    expect(kstDayStart(after).toISOString()).toBe('2026-12-23T15:00:00.000Z')
  })
})
