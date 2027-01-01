import { describe, expect, it } from 'vitest'
import {
  csvCell,
  csvContent,
  dateRange,
  EMPTY_FILTERS,
  normalizeQuery,
  validateFilters,
  type ManagedLog,
} from './logManagement'

const row: ManagedLog = {
  id: 'one',
  roomId: null,
  planId: null,
  roomName: null,
  planTitle: null,
  hasQuiz: false,
  subject: '국어,"읽기"',
  content: '첫 줄\n둘째 줄',
  durationMin: 30,
  createdAt: '2027-01-01T15:00:00Z',
}
describe('study log management', () => {
  it('trims Korean and English queries without interpreting punctuation', () => {
    expect(normalizeQuery('  한글 English %_"  ')).toBe('한글 English %_"')
    expect(normalizeQuery('x'.repeat(120))).toHaveLength(100)
  })
  it('calculates Korea calendar ranges across midnight and month boundaries', () => {
    const at = Date.parse('2027-01-01T15:00:00Z')
    expect(dateRange({ ...EMPTY_FILTERS, period: 'today' }, at)).toEqual({
      start: '2027-01-02',
      end: '2027-01-02',
    })
    expect(dateRange({ ...EMPTY_FILTERS, period: '7days' }, at)).toEqual({
      start: '2026-12-27',
      end: '2027-01-02',
    })
    expect(dateRange({ ...EMPTY_FILTERS, period: 'month' }, at)).toEqual({
      start: '2027-01-01',
      end: '2027-01-02',
    })
  })
  it('rejects malformed filters and reversed dates', () => {
    expect(
      validateFilters({
        ...EMPTY_FILTERS,
        period: 'custom',
        start: '2027-01-03',
        end: '2027-01-02',
      }),
    ).toBeTruthy()
    expect(validateFilters({ ...EMPTY_FILTERS, quiz: 'maybe' as 'all' })).toBeTruthy()
    expect(validateFilters({ ...EMPTY_FILTERS, sort: 'random' as 'newest' })).toBeTruthy()
  })
  it('writes UTF-8 BOM, quotes, newlines and Korea dates', () => {
    const csv = csvContent([row])
    expect(csv.startsWith('\uFEFF')).toBe(true)
    expect(csv).toContain('"2027-01-02","국어,""읽기""","첫 줄\n둘째 줄","30"')
    expect(
      new TextDecoder('utf-8', { ignoreBOM: true }).decode(new TextEncoder().encode(csv)),
    ).toBe(csv)
  })
  it.each(['=1+1', '+SUM(A1)', '-2+3', '@A1', '\t=1+1', '\u0000@A1'])(
    'neutralizes formula cells: %s',
    (value) => {
      expect(csvCell(value)).toMatch(/^"'/)
    },
  )
  it('keeps ordinary negative numbers as text cells for safety', () => {
    expect(csvCell(-1)).toBe('"\'-1"')
  })
})
