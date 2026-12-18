/** 분 → "2시간 18분" */
export function formatMinutes(min: number) {
  const h = Math.floor(min / 60)
  const m = min % 60
  if (h === 0) return `${m}분`
  return m === 0 ? `${h}시간` : `${h}시간 ${m}분`
}

const KST_OFFSET_MS = 9 * 3600_000
const DAY_MS = 86_400_000

/**
 * 한국 시간 기준 그날 0시. 하루 합계와 AI 하루 한도(ai_usage)가 같은 기준을 쓴다.
 * 사용자 기기의 시간대와 상관없이 한국 날짜로 묶는다.
 */
export function kstDayStart(ms: number) {
  return new Date(Math.floor((ms + KST_OFFSET_MS) / DAY_MS) * DAY_MS - KST_OFFSET_MS)
}

/** 한국 날짜 키 "2026-12-19" */
export function kstDateKey(ms: number) {
  return new Date(ms + KST_OFFSET_MS).toISOString().slice(0, 10)
}

const dayLabel = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul',
  month: 'long',
  day: 'numeric',
  weekday: 'short',
})
const timeLabel = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
})

/** "오늘", "어제", "12월 17일 (수)" */
export function formatDay(ms: number, nowMs: number) {
  const key = kstDateKey(ms)
  if (key === kstDateKey(nowMs)) return '오늘'
  if (key === kstDateKey(nowMs - DAY_MS)) return '어제'
  return dayLabel.format(new Date(ms))
}

/** "21:05" (한국 시간) */
export function formatClock(ms: number) {
  return timeLabel.format(new Date(ms))
}
