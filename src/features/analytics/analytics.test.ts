import { describe, expect, it } from 'vitest'
import { addDays, kstToday, metrics, rangeFor, validRange, type Analytics } from './analytics'

describe('analytics calendar rules', () => {
  it('uses Korea dates across midnight', () => {
    expect(kstToday(new Date('2026-12-31T14:59:59Z'))).toBe('2026-12-31')
    expect(kstToday(new Date('2026-12-31T15:00:00Z'))).toBe('2027-01-01')
  })
  it('starts weeks on Monday and handles year and leap boundaries', () => {
    expect(rangeFor('week', '2027-01-01')).toEqual({ start: '2026-12-28', end: '2027-01-01' })
    expect(rangeFor('lastMonth', '2024-03-01')).toEqual({ start: '2024-02-01', end: '2024-02-29' })
    expect(addDays('2024-02-28', 1)).toBe('2024-02-29')
  })
  it('rejects malformed, future, reversed and excessive ranges', () => {
    expect(validRange('2026-02-30', '2026-03-01', '2026-12-31')).toBe(false)
    expect(validRange('2026-12-30', '2027-01-01', '2026-12-31')).toBe(false)
    expect(validRange('2026-12-31', '2026-12-30', '2026-12-31')).toBe(false)
    expect(validRange('2025-01-01', '2026-12-31', '2026-12-31')).toBe(false)
    expect(validRange('2024-01-01', '2024-12-31', '2024-12-31')).toBe(true)
    expect(validRange('2024-01-01', '2025-01-01', '2025-01-01')).toBe(false)
  })
  it('ends this week and month today, without future dates', () => {
    expect(rangeFor('week', '2026-12-30')).toEqual({ start: '2026-12-28', end: '2026-12-30' })
    expect(rangeFor('month', '2026-12-30')).toEqual({ start: '2026-12-01', end: '2026-12-30' })
  })
})

describe('analytics metrics', () => {
  const data: Analytics = {
    previousDays: [],
    days: [
      { date: '2026-12-28', minutes: 30, count: 2 },
      { date: '2026-12-29', minutes: 0, count: 0 },
    ],
    subjects: [],
    previousMinutes: 0,
    previousStart: '2026-12-26',
    previousEnd: '2026-12-27',
    currentStreak: 1,
    bestStreak: 1,
  }
  it('includes zero days and avoids division by zero', () => {
    expect(metrics(data, 30, '2026-12-29')).toMatchObject({
      total: 30,
      average: 15,
      studied: 1,
      achieved: 1,
      achievementRate: 100,
      change: null,
    })
    expect(metrics({ ...data, days: [] }, 30).achievementRate).toBeNull()
    expect(metrics({ ...data, days: [data.days[1]] }, 30, '2026-12-29').achievementRate).toBeNull()
  })
  it('compares nonzero previous periods', () => {
    expect(metrics({ ...data, previousMinutes: 60 }, 30).change).toBe(-50)
  })
  it('counts today after the goal is reached', () => {
    const withToday = {
      ...data,
      days: [data.days[0], { date: '2026-12-29', minutes: 30, count: 1 }],
    }
    expect(metrics(withToday, 30, '2026-12-29').achievementRate).toBe(100)
    expect(metrics(data, 30, '2026-12-29').eligibleCount).toBe(1)
    expect(metrics({ ...data, days: [data.days[1]] }, 30, '2026-12-29').eligibleCount).toBe(0)
  })
})
