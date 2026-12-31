import { describe, expect, it } from 'vitest'
import {
  emailError,
  nicknameError,
  passwordConfirmationError,
  passwordError,
} from './accountValidation'
import { hasRecoveryProof } from './recoveryProof'

describe('account input', () => {
  it.each(['', ' ', 'a', 'a'.repeat(21), ' a ', 'a  b', '<img>', 'a\nb', 'a\u200bb'])(
    'rejects an invalid nickname %j',
    (value) => expect(nicknameError(value)).not.toBeNull(),
  )
  it.each(['한글 이름', 'Alice_9', 'A-B', 'A.B'])('accepts a valid nickname %s', (value) =>
    expect(nicknameError(value)).toBeNull(),
  )
  it('validates password and confirmation', () => {
    expect(passwordError('short')).not.toBeNull()
    expect(passwordError('a'.repeat(73))).not.toBeNull()
    expect(passwordError('long-enough')).toBeNull()
    expect(passwordConfirmationError('long-enough', 'different')).not.toBeNull()
    expect(passwordConfirmationError('long-enough', 'long-enough')).toBeNull()
  })
  it('validates an email without disclosing an account', () => {
    expect(emailError('bad')).not.toBeNull()
    expect(emailError('user@test.local')).toBeNull()
  })
})

describe('recovery proof', () => {
  const at = 1_000_000
  const state = { studyroomRecovery: { userId: 'owner', at } }
  it('requires a matching and recent recovery event', () => {
    expect(hasRecoveryProof('owner', state, at + 1000)).toBe(true)
    expect(hasRecoveryProof('other', state, at + 1000)).toBe(false)
    expect(hasRecoveryProof('owner', {}, at + 1000)).toBe(false)
    expect(hasRecoveryProof('owner', state, at + 3_600_001)).toBe(false)
  })
})
