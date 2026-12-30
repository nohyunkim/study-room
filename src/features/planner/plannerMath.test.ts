import { describe, expect, it } from 'vitest'
import { planRate, sumPlanDays, validatePlan, weekStart, type PlanInput } from './plannerMath'
import { kstToday } from '@/features/analytics/analytics'

const valid: PlanInput = {
  title: '수학 복습',
  subject: '수학',
  details: '',
  plannedDate: '2026-12-31',
  estimatedMinutes: 30,
  priority: 2,
  completed: false,
}

describe('study planner rules', () => {
  it('validates text, minutes and calendar dates', () => {
    expect(validatePlan(valid)).toBeNull()
    expect(validatePlan({ ...valid, title: ' '.repeat(2) })).toMatch(/제목/)
    expect(validatePlan({ ...valid, subject: '수'.repeat(41) })).toMatch(/과목/)
    expect(validatePlan({ ...valid, details: '가'.repeat(1001) })).toMatch(/설명/)
    expect(validatePlan({ ...valid, estimatedMinutes: null })).toBeNull()
    expect(validatePlan({ ...valid, estimatedMinutes: 0 })).toMatch(/시간/)
    expect(validatePlan({ ...valid, estimatedMinutes: 721 })).toMatch(/시간/)
    expect(validatePlan({ ...valid, plannedDate: '2027-02-29' })).toMatch(/날짜/)
  })
  it('uses Korea calendar keys for week and year boundaries', () => {
    expect(kstToday(new Date('2026-12-31T14:59:59Z'))).toBe('2026-12-31')
    expect(kstToday(new Date('2026-12-31T15:00:00Z'))).toBe('2027-01-01')
    expect(weekStart('2027-01-01')).toBe('2026-12-28')
    expect(weekStart('2026-12-31')).toBe('2026-12-28')
    expect(weekStart('2027-01-04')).toBe('2027-01-04')
  })
  it('keeps empty achievement undefined and sums distinct metrics', () => {
    expect(planRate(0, 0)).toBeNull()
    expect(planRate(4, 3)).toBe(75)
    expect(sumPlanDays([]).actual).toBe(0)
    expect(
      sumPlanDays([
        {
          date: '2026-12-31',
          total: 2,
          completed: 1,
          estimated: 30,
          completedEstimated: 20,
          withoutEstimate: 1,
          actual: 45,
        },
        {
          date: '2027-01-01',
          total: 1,
          completed: 0,
          estimated: 60,
          completedEstimated: 0,
          withoutEstimate: 0,
          actual: 10,
        },
      ]),
    ).toEqual({
      total: 3,
      completed: 1,
      estimated: 90,
      completedEstimated: 20,
      withoutEstimate: 1,
      actual: 55,
    })
  })
})
