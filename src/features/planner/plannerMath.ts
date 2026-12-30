import { addDays, kstToday, parseDay } from '@/features/analytics/analytics'

export type PlanInput = {
  title: string
  subject: string
  details: string
  plannedDate: string
  estimatedMinutes: number | null
  priority: 1 | 2 | 3
  completed: boolean
}

export const PLAN_LIMITS = { title: 120, subject: 40, details: 1000, minutes: 720 } as const

export function validatePlan(input: PlanInput): string | null {
  const title = input.title.trim()
  const subject = input.subject.trim()
  if (title.length < 1 || title.length > PLAN_LIMITS.title) return '제목은 1~120자로 적어 주세요.'
  if (subject.length < 1 || subject.length > PLAN_LIMITS.subject)
    return '과목은 1~40자로 적어 주세요.'
  if (input.details.length > PLAN_LIMITS.details) return '상세 설명은 1,000자까지 적을 수 있어요.'
  if (
    input.estimatedMinutes !== null &&
    (!Number.isInteger(input.estimatedMinutes) ||
      input.estimatedMinutes < 1 ||
      input.estimatedMinutes > PLAN_LIMITS.minutes)
  )
    return '예상 시간은 비워 두거나 1~720분으로 적어 주세요.'
  if (![1, 2, 3].includes(input.priority)) return '우선순위를 다시 선택해 주세요.'
  if (
    !parseDay(input.plannedDate) ||
    input.plannedDate < '2000-01-01' ||
    input.plannedDate > '2100-12-31'
  )
    return '날짜는 2000년부터 2100년까지 선택해 주세요.'
  return null
}

export function weekStart(day = kstToday()) {
  const weekday = (parseDay(day)!.getUTCDay() + 6) % 7
  return addDays(day, -weekday)
}

export type PlanDay = {
  date: string
  total: number
  completed: number
  estimated: number
  completedEstimated: number
  withoutEstimate: number
  actual: number
}

export function planRate(total: number, completed: number) {
  return total === 0 ? null : (100 * completed) / total
}

export function sumPlanDays(days: PlanDay[]) {
  return days.reduce(
    (sum, day) => ({
      total: sum.total + day.total,
      completed: sum.completed + day.completed,
      estimated: sum.estimated + day.estimated,
      completedEstimated: sum.completedEstimated + day.completedEstimated,
      withoutEstimate: sum.withoutEstimate + day.withoutEstimate,
      actual: sum.actual + day.actual,
    }),
    { total: 0, completed: 0, estimated: 0, completedEstimated: 0, withoutEstimate: 0, actual: 0 },
  )
}
