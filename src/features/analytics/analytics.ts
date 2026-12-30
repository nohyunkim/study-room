export type Day = { date: string; minutes: number; count: number }
export type Subject = { subject: string; minutes: number }
export type Analytics = {
  days: Day[]
  previousDays: { date: string; minutes: number }[]
  subjects: Subject[]
  previousMinutes: number
  previousStart: string
  previousEnd: string
  currentStreak: number
  bestStreak: number
}

const DAY = 86_400_000
export const kstToday = (now = new Date()) =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)

export function parseDay(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
  const date = new Date(`${value}T00:00:00Z`)
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value ? null : date
}
export const dateKey = (date: Date) => date.toISOString().slice(0, 10)
export const addDays = (key: string, amount: number) =>
  dateKey(new Date(parseDay(key)!.getTime() + amount * DAY))
export const monthStart = (key: string) => `${key.slice(0, 7)}-01`
export const monthEnd = (key: string) => addDays(addMonths(monthStart(key), 1), -1)
export function addMonths(key: string, amount: number) {
  const d = parseDay(monthStart(key))!
  return dateKey(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + amount, 1)))
}
export function rangeFor(
  period: string,
  today = kstToday(),
  custom?: { start: string; end: string },
) {
  const weekday = (parseDay(today)!.getUTCDay() + 6) % 7
  const monday = addDays(today, -weekday)
  switch (period) {
    case 'week':
      return { start: monday, end: today }
    case 'lastWeek':
      return { start: addDays(monday, -7), end: addDays(monday, -1) }
    case 'month':
      return { start: monthStart(today), end: today }
    case 'lastMonth': {
      const start = addMonths(today, -1)
      return { start, end: monthEnd(start) }
    }
    case '7':
      return { start: addDays(today, -6), end: today }
    case '30':
      return { start: addDays(today, -29), end: today }
    default:
      return custom ?? { start: today, end: today }
  }
}
export function validRange(start: string, end: string, today = kstToday()) {
  const a = parseDay(start),
    b = parseDay(end)
  return !!a && !!b && a <= b && end <= today && (b.getTime() - a.getTime()) / DAY <= 365
}
export function metrics(data: Analytics, goal: number, today = kstToday()) {
  const total = data.days.reduce((sum, day) => sum + day.minutes, 0)
  const studied = data.days.filter((day) => day.minutes > 0).length
  const eligible = data.days.filter(
    (day) => day.date < today || (day.date === today && day.minutes >= goal),
  )
  const achieved = eligible.filter((day) => day.minutes >= goal).length
  return {
    total,
    studied,
    average: data.days.length ? total / data.days.length : 0,
    achieved,
    eligibleCount: eligible.length,
    achievementRate: eligible.length ? (achieved / eligible.length) * 100 : null,
    change:
      data.previousMinutes === 0
        ? null
        : ((total - data.previousMinutes) / data.previousMinutes) * 100,
  }
}
