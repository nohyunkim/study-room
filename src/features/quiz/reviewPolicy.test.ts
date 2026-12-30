import { describe, expect, it } from 'vitest'
import { nextReview, reviewStatus, scoreAnswers } from './reviewPolicy'

describe('quiz review rules', () => {
  it('calculates question counts and accuracy', () => {
    expect(scoreAnswers([1, 0, 3], [1, 2, 3])).toEqual({
      total: 3,
      correct: 2,
      wrong: 1,
      accuracy: 200 / 3,
    })
    expect(scoreAnswers([], [])).toEqual({ total: 0, correct: 0, wrong: 0, accuracy: 0 })
  })
  it('uses 1, 3, and 7 Korea calendar days before completion', () => {
    expect(nextReview(0, false, '2026-12-31')).toEqual({
      stage: 0,
      dueDate: '2027-01-01',
      completed: false,
    })
    expect(nextReview(0, true, '2027-01-01')).toEqual({
      stage: 1,
      dueDate: '2027-01-04',
      completed: false,
    })
    expect(nextReview(1, true, '2027-01-04')).toEqual({
      stage: 2,
      dueDate: '2027-01-11',
      completed: false,
    })
    expect(nextReview(2, true, '2027-01-11')).toEqual({ stage: 3, dueDate: null, completed: true })
    expect(nextReview(2, false, '2027-01-11')).toEqual({
      stage: 0,
      dueDate: '2027-01-12',
      completed: false,
    })
  })
  it('distinguishes today, overdue, upcoming and manually completed states', () => {
    expect(reviewStatus('2027-01-01', null, '2027-01-01')).toBe('today')
    expect(reviewStatus('2026-12-31', null, '2027-01-01')).toBe('overdue')
    expect(reviewStatus('2027-01-02', null, '2027-01-01')).toBe('upcoming')
    expect(reviewStatus(null, '2027-01-01T00:00:00Z', '2027-01-01')).toBe('completed')
  })
})
