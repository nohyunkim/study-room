import { addDays, kstToday } from '@/features/analytics/analytics'

export type ReviewStatus = 'today' | 'overdue' | 'upcoming' | 'completed'

export function reviewStatus(
  dueDate: string | null,
  completedAt: string | null,
  today = kstToday(),
): ReviewStatus {
  if (completedAt) return 'completed'
  if (!dueDate) throw new Error('Active review item needs a due date')
  return dueDate < today ? 'overdue' : dueDate === today ? 'today' : 'upcoming'
}

/** Wrong: +1 day. Correct after a wrong answer: +3, then +7, then complete. */
export function nextReview(stage: number, correct: boolean, today = kstToday()) {
  if (!correct) return { stage: 0, dueDate: addDays(today, 1), completed: false }
  if (stage <= 0) return { stage: 1, dueDate: addDays(today, 3), completed: false }
  if (stage === 1) return { stage: 2, dueDate: addDays(today, 7), completed: false }
  return { stage: 3, dueDate: null, completed: true }
}

export function scoreAnswers(correctIndices: number[], choices: number[]) {
  const total = choices.length
  const correct = choices.filter((choice, index) => choice === correctIndices[index]).length
  return { total, correct, wrong: total - correct, accuracy: total ? (100 * correct) / total : 0 }
}
