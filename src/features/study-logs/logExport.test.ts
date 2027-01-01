import { beforeEach, describe, expect, it, vi } from 'vitest'

const rpcMock = vi.hoisted(() => vi.fn())
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: rpcMock } }))
import { collectExport, EMPTY_FILTERS } from './logManagement'

const row = (id: number) => ({
  id: String(id),
  room_id: null,
  plan_id: null,
  subject: '수학',
  content: '기록',
  duration_min: 30,
  created_at: '2027-01-01T15:00:00Z',
  room_name: null,
  plan_title: null,
  has_quiz: false,
})

describe('CSV export completeness', () => {
  beforeEach(() => rpcMock.mockReset())
  it('stops before a request when cancelled', async () => {
    const controller = new AbortController()
    controller.abort()
    await expect(collectExport(EMPTY_FILTERS, controller.signal)).rejects.toThrow('취소')
    expect(rpcMock).not.toHaveBeenCalled()
  })
  it('rejects an export larger than 5,000 rows', async () => {
    rpcMock.mockResolvedValue({
      data: { rows: [row(1)], count: 5001, minutes: 150030 },
      error: null,
    })
    await expect(collectExport(EMPTY_FILTERS)).rejects.toThrow('5,000개')
  })
  it('rejects a failed later page instead of returning a partial export', async () => {
    rpcMock.mockResolvedValueOnce({
      data: {
        rows: Array.from({ length: 101 }, (_, index) => row(index)),
        count: 101,
        minutes: 3030,
      },
      error: null,
    })
    rpcMock.mockResolvedValueOnce({ data: null, error: { message: 'offline' } })
    await expect(collectExport(EMPTY_FILTERS)).rejects.toThrow('불러오지 못했습니다')
    expect(rpcMock).toHaveBeenCalledTimes(2)
  })
})
