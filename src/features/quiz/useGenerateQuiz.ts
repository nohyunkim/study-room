import { useState } from 'react'
import { useNavigate } from 'react-router'
import { toast } from 'sonner'
import { generateQuiz, type QuizUsage } from './quizApi'

/**
 * "퀴즈 만들기" 버튼 동작. 만드는 동안 어느 기록인지 기억해 두고(버튼 잠금·진행 표시),
 * 성공하면 풀기 화면으로 가고, 실패하면 이유(한도 초과 등)를 알려준다.
 */
export function useGenerateQuiz(onUsage?: (usage: QuizUsage) => void) {
  const navigate = useNavigate()
  const [pendingLogId, setPendingLogId] = useState<string | null>(null)

  async function run(studyLogId: string) {
    if (pendingLogId) return
    setPendingLogId(studyLogId)
    const result = await generateQuiz(studyLogId)
    setPendingLogId(null)
    if (result.usage) onUsage?.(result.usage)
    if (result.ok) navigate(`/quiz/${result.quizId}`)
    else toast.error(result.message, { duration: 8000 })
  }

  return { pendingLogId, run }
}
