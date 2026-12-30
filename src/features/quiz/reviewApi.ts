import { supabase } from '@/lib/supabase'
import type { Json, Tables } from '@/types/database'
import type { QuizQuestion } from './quizApi'

export type AttemptAnswer = { question_index: number; choice_index: number }
export type SavedAttempt = {
  attemptId: string
  score: number
  total: number
  accuracy: number
  previousCorrect: number | null
  previousTotal: number | null
  firstForQuiz: boolean
  results: (AttemptAnswer & { correct_index: number; is_correct: boolean })[]
}
export type ReviewSummary = {
  attempts: number
  questions: number
  averageAccuracy: number
  firstCorrect: number
  firstQuestions: number
  repeatCorrect: number
  repeatQuestions: number
  subjects: { subject: string; correct: number; questions: number }[]
  completed: number
  today: number
  overdue: number
  upcoming: number
}
export type ReviewItem = Tables<'quiz_review_items'> & { question: QuizQuestion }
export type ReviewFilter = 'all' | 'due' | 'today' | 'overdue' | 'upcoming' | 'completed'
export const PAGE_SIZE = 20

export async function submitAttempt(input: {
  attemptId: string
  quizId: string
  mode: 'full' | 'review'
  answers: AttemptAnswer[]
  durationSeconds: number
}): Promise<SavedAttempt> {
  const { data, error } = await supabase.rpc('submit_quiz_attempt', {
    p_attempt_id: input.attemptId,
    p_quiz_id: input.quizId,
    p_mode: input.mode,
    p_answers: input.answers as unknown as Json,
    p_duration_seconds: input.durationSeconds,
  })
  if (error)
    throw new Error(
      error.code === 'P0002'
        ? '퀴즈 또는 복습 항목을 찾을 수 없어요.'
        : error.code === '23505'
          ? '제출 내용이 이전 요청과 다릅니다.'
          : '풀이 결과를 저장하지 못했어요. 다시 시도해 주세요.',
    )
  if (!data || typeof data !== 'object' || Array.isArray(data) || typeof data.score !== 'number')
    throw new Error('저장 결과를 확인할 수 없어요. 다시 시도해 주세요.')
  return data as unknown as SavedAttempt
}

export async function fetchReviewSummary(): Promise<ReviewSummary> {
  const { data, error } = await supabase.rpc('quiz_review_summary')
  if (error || !data) throw new Error('복습 현황을 불러오지 못했어요.')
  return data as unknown as ReviewSummary
}

export async function fetchAttemptPage(page: number) {
  const { data, count, error } = await supabase
    .from('quiz_attempts')
    .select(
      'id, quiz_id, subject, mode, first_for_quiz, attempted_at, duration_seconds, total_questions, correct_count, accuracy, previous_correct_count, previous_total_questions',
      { count: 'exact' },
    )
    .order('attempted_at', { ascending: false })
    .order('id', { ascending: false })
    .range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1)
  if (error) throw new Error('풀이 이력을 불러오지 못했어요.')
  return { rows: data ?? [], count: count ?? 0 }
}

export async function fetchReviewPage(
  page: number,
  filter: ReviewFilter,
  subject: string,
  today: string,
) {
  let query = supabase
    .from('quiz_review_items')
    .select(
      'quiz_id, question_index, user_id, subject, wrong_count, last_choice_index, correct_streak, stage, due_date, completed_at, last_wrong_at, last_attempt_at',
      { count: 'exact' },
    )
  if (subject) query = query.eq('subject', subject)
  if (filter === 'completed') query = query.not('completed_at', 'is', null)
  else if (filter !== 'all') {
    query = query.is('completed_at', null)
    if (filter === 'due') query = query.lte('due_date', today)
    if (filter === 'today') query = query.eq('due_date', today)
    if (filter === 'overdue') query = query.lt('due_date', today)
    if (filter === 'upcoming') query = query.gt('due_date', today)
  }
  const { data, count, error } = await query
    .order('last_wrong_at', { ascending: false })
    .order('quiz_id')
    .order('question_index')
    .range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1)
  if (error) throw new Error('오답노트를 불러오지 못했어요.')
  const rows = data ?? []
  const ids = [...new Set(rows.map((row) => row.quiz_id))]
  if (!ids.length) return { rows: [] as ReviewItem[], count: count ?? 0 }
  const { data: quizzes, error: quizError } = await supabase
    .from('quizzes')
    .select('id, questions')
    .in('id', ids)
  if (quizError || !quizzes || quizzes.length !== ids.length)
    throw new Error('오답 문제를 불러오지 못했어요.')
  const byId = new Map(quizzes.map((quiz) => [quiz.id, quiz.questions as QuizQuestion[]]))
  return {
    rows: rows.map((row) => ({ ...row, question: byId.get(row.quiz_id)![row.question_index] })),
    count: count ?? 0,
  }
}

export async function completeReview(quizId: string, questionIndex: number) {
  const { data, error } = await supabase.rpc('complete_quiz_review', {
    p_quiz_id: quizId,
    p_question_index: questionIndex,
  })
  if (error || !data) throw new Error('복습 완료 상태를 저장하지 못했어요.')
}
