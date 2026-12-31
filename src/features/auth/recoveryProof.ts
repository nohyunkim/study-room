type RecoveryProof = { userId: string; at: number }

const KEY = 'studyroomRecovery'
const MAX_AGE_MS = 60 * 60 * 1000

/** Supabase가 복구 링크를 교환한 뒤에만 PASSWORD_RECOVERY 이벤트를 보낸다. 토큰은 보관하지 않는다. */
export function markRecovery(userId: string) {
  if (window.location.pathname !== '/reset-password') return
  const current = window.history.state ?? {}
  window.history.replaceState(
    { ...current, [KEY]: { userId, at: Date.now() } },
    '',
    '/reset-password',
  )
}

export function hasRecoveryProof(userId: string | undefined, state: unknown, now = Date.now()) {
  if (!userId || !state || typeof state !== 'object') return false
  const proof = (state as Record<string, unknown>)[KEY] as RecoveryProof | undefined
  return (
    !!proof &&
    proof.userId === userId &&
    typeof proof.at === 'number' &&
    proof.at <= now &&
    now - proof.at < MAX_AGE_MS
  )
}

export function clearRecovery() {
  const current = window.history.state
  if (current && typeof current === 'object' && KEY in current) {
    const next = { ...current }
    delete next[KEY]
    window.history.replaceState(next, '', '/reset-password')
  }
}
