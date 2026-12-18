import { useCallback, useEffect, useState } from 'react'
import { isNetworkError, NETWORK_MESSAGE } from '@/lib/networkError'
import { supabase } from '@/lib/supabase'

/** DB 제약과 같은 범위 (분) */
export const GOAL_LIMITS = { min: 30, max: 720 } as const

/** 내 하루 목표 공부 시간(분). profiles.daily_goal_min을 읽고 바꾼다. */
export function useDailyGoal(userId: string | undefined) {
  const [goal, setGoal] = useState<{ userId: string; minutes: number } | null>(null)

  useEffect(() => {
    if (!userId) return
    let cancelled = false
    void supabase
      .from('profiles')
      .select('daily_goal_min')
      .eq('id', userId)
      .single()
      .then(({ data }) => {
        if (!cancelled && data) setGoal({ userId, minutes: data.daily_goal_min })
      })
    return () => {
      cancelled = true
    }
  }, [userId])

  /** 성공하면 null, 실패하면 화면에 보여줄 문장 */
  const save = useCallback(
    async (minutes: number) => {
      if (!userId) return '로그인이 풀렸어요. 다시 로그인해 주세요.'
      const { error, count } = await supabase
        .from('profiles')
        .update({ daily_goal_min: minutes }, { count: 'exact' })
        .eq('id', userId)
      if (isNetworkError(error)) return NETWORK_MESSAGE
      if (error || count === 0) return '목표를 저장하지 못했어요. 잠시 후 다시 시도해 주세요.'
      setGoal({ userId, minutes })
      return null
    },
    [userId],
  )

  // 계정이 바뀌면 이전 사람의 목표를 보여주지 않는다
  const minutes = goal && goal.userId === userId ? goal.minutes : null
  return { minutes, save }
}
