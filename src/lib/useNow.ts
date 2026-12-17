import { useEffect, useState } from 'react'

/** 일정 간격으로 갱신되는 현재 시각(ms). "6분째"처럼 대략적인 경과 시간을 보여줄 때 쓴다. */
export function useNow(intervalMs: number) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), intervalMs)
    return () => window.clearInterval(id)
  }, [intervalMs])
  return now
}
