import { describe, expect, it } from 'vitest'
import { loginReturnState, safeReturnPath } from './returnPath'

describe('login return path', () => {
  it.each(['/rooms/123', '/logs', '/quiz/123', '/'])('keeps a requested app path: %s', (path) => {
    expect(safeReturnPath(path)).toBe(path)
  })

  it.each([
    null,
    undefined,
    12,
    'https://example.com',
    '//example.com',
    '/\\example.com',
    '/login',
    '/signup',
    '/forgot-password',
    '/reset-password',
    '/reset-password?next=//evil.example',
    '/\nexample',
  ])('rejects unsafe or auth paths: %s', (path) => {
    expect(safeReturnPath(path)).toBeNull()
  })
})

describe('protected route redirect', () => {
  it('drops the previous account route after explicit sign-out', () => {
    expect(loginReturnState('/rooms/old-room', true)).toBeNull()
  })

  it('keeps a route explicitly requested by a guest', () => {
    expect(loginReturnState('/rooms/requested-room', false)).toEqual({
      from: '/rooms/requested-room',
    })
  })
})
