import { describe, expect, it } from 'vitest'
import { cursorFilter, LOG_PAGE_SIZE, mergePage, pageResult } from './logPage'

const row = (n: number, createdAt = '2026-12-23T12:00:00+00:00') => ({
  id: String(n),
  createdAt,
})

describe('study log cursor pagination', () => {
  it.each([99, 100, 101])('keeps the 100-record boundary for %i rows', (count) => {
    const page = pageResult(
      Array.from({ length: count }, (_, i) => row(count - i)),
      100,
    )
    expect(page.rows).toHaveLength(Math.min(count, 100))
    expect(page.hasMore).toBe(count > 100)
    expect(page.cursor?.id).toBe(String(Math.max(1, count - 99)))
  })
  it.each([0, 1, 29, 30, 31, 60, 61])('handles %i rows', (count) => {
    const page = pageResult(Array.from({ length: count }, (_, i) => row(i)))
    expect(page.rows).toHaveLength(Math.min(count, LOG_PAGE_SIZE))
    expect(page.hasMore).toBe(count > LOG_PAGE_SIZE)
    expect(page.cursor?.id ?? null).toBe(count ? String(Math.min(count, 30) - 1) : null)
  })

  it('uses created_at and id for tied timestamps', () => {
    expect(cursorFilter(row(29))).toBe(
      'created_at.lt.2026-12-23T12:00:00+00:00,and(created_at.eq.2026-12-23T12:00:00+00:00,id.lt.29)',
    )
  })

  it('keeps the first response and removes duplicate IDs from later responses', () => {
    expect(mergePage([row(1), row(2)], [row(2), row(3)]).map((x) => x.id)).toEqual(['1', '2', '3'])
  })
})
