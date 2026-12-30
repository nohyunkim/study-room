import { supabase } from '@/lib/supabase'
import type { Tables } from '@/types/database'
import type { PlanDay, PlanInput } from './plannerMath'

export type Plan = Tables<'study_plans'>
export type PlanFilters = { subject: string; priority: string; completed: string }
export const PLAN_PAGE_SIZE = 20

function message(code?: string) {
  if (code === 'PT409') return '다른 탭에서 계획이 변경됐어요. 목록을 새로 불러와 주세요.'
  if (code === 'PT404') return '계획을 찾을 수 없어요. 목록을 새로 불러와 주세요.'
  if (code === '23505') return '같은 제출 ID로 다른 내용을 저장할 수 없어요. 목록을 확인해 주세요.'
  if (code === '22023') return '계획 입력값을 다시 확인해 주세요.'
  return '계획을 저장하지 못했어요. 연결 상태를 확인하고 다시 시도해 주세요.'
}

export async function savePlan(
  id: string,
  requestId: string,
  expectedUpdatedAt: string | null,
  input: PlanInput,
): Promise<Plan> {
  const { data, error } = await supabase.rpc('save_study_plan', {
    p_id: id,
    p_request_id: requestId,
    p_expected_updated_at: expectedUpdatedAt,
    p_title: input.title.trim(),
    p_subject: input.subject.trim(),
    p_details: input.details.trim() || null,
    p_planned_date: input.plannedDate,
    p_estimated_minutes: input.estimatedMinutes,
    p_priority: input.priority,
    p_completed: input.completed,
  })
  if (error || !data) throw new Error(message(error?.code))
  return data as Plan
}

export async function deletePlan(plan: Plan) {
  const { data, error } = await supabase.rpc('delete_study_plan', {
    p_id: plan.id,
    p_expected_updated_at: plan.updated_at,
  })
  if (error || !data) throw new Error(message(error?.code))
}

export async function fetchPlanDays(start: string, end: string): Promise<PlanDay[]> {
  const { data, error } = await supabase.rpc('study_planner_days', {
    p_start: start,
    p_end: end,
  })
  if (error || !Array.isArray(data)) throw new Error('계획 현황을 불러오지 못했어요.')
  return data as PlanDay[]
}

export async function fetchPlanPage(day: string, page: number, filters: PlanFilters) {
  let query = supabase.from('study_plans').select('*', { count: 'exact' }).eq('planned_date', day)
  if (filters.subject) query = query.eq('subject', filters.subject)
  if (filters.priority) query = query.eq('priority', Number(filters.priority))
  if (filters.completed) query = query.eq('is_completed', filters.completed === 'done')
  const { data, count, error } = await query
    .order('priority', { ascending: false })
    .order('id')
    .range(page * PLAN_PAGE_SIZE, page * PLAN_PAGE_SIZE + PLAN_PAGE_SIZE - 1)
  if (error) throw new Error('할 일 목록을 불러오지 못했어요.')
  return { rows: data ?? [], count: count ?? 0 }
}

export async function fetchOverduePage(today: string, page: number) {
  const { data, count, error } = await supabase
    .from('study_plans')
    .select('*', { count: 'exact' })
    .lt('planned_date', today)
    .eq('is_completed', false)
    .order('planned_date', { ascending: false })
    .order('id')
    .range(page * PLAN_PAGE_SIZE, page * PLAN_PAGE_SIZE + PLAN_PAGE_SIZE - 1)
  if (error) throw new Error('지난 계획을 불러오지 못했어요.')
  return { rows: data ?? [], count: count ?? 0 }
}

export async function fetchLinkedMinutes(ids: string[]) {
  if (!ids.length) return new Map<string, number>()
  const { data, error } = await supabase.rpc('study_plan_item_minutes', { p_ids: ids })
  if (error) throw new Error('연결된 실제 학습 시간을 불러오지 못했어요.')
  return new Map((data ?? []).map((row) => [row.plan_id, Number(row.minutes)]))
}

export async function fetchPlanChoices(search = '') {
  let query = supabase.from('study_plans').select('id, title, subject, planned_date')
  if (search.trim()) query = query.ilike('title', `%${search.trim().replace(/[%_]/g, '')}%`)
  const { data, error } = await query.order('planned_date', { ascending: false }).limit(20)
  if (error) throw new Error('연결할 계획을 불러오지 못했어요.')
  return data ?? []
}
