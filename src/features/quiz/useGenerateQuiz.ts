import { useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { toast } from 'sonner'
import { generateQuiz, type QuizUsage } from './quizApi'

/**
 * "퀴즈 만들기" 버튼 동작. 만드는 동안 ref와 상태로 중복 클릭을 막고,
 * 성공하면 풀기 화면으로 이동하며 실패 시 환불·한도 상태를 반영한다.
 */
export function useGenerateQuiz(onUsage?: (usage: QuizUsage) => void, onNeedRefresh?: () => void) {
  const navigate = useNavigate()
  const [pendingLogId, setPendingLogId] = useState<string | null>(null)
  const inFlightRef = useRef(false)

  async function run(studyLogId: string) {
    if (inFlightRef.current) return
    inFlightRef.current = true
    setPendingLogId(studyLogId)
    try {
      const result = await generateQuiz(studyLogId)
      if (result.usage) onUsage?.(result.usage)
      if (result.ok) {
        navigate(`/quiz/${result.quizId}`)
      } else {
        if (result.needsUsageRefresh) onNeedRefresh?.()
        toast.error(result.message, { duration: 8000 })
      }
    } finally {
      inFlightRef.current = false
      setPendingLogId(null)
    }
  }

  return { pendingLogId, run }
}
