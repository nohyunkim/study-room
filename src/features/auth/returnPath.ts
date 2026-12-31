/** Only same-origin app paths may be used as login return destinations. */
export function safeReturnPath(value: unknown): string | null {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//')) return null
  if (value.includes('\\') || [...value].some((char) => char.charCodeAt(0) < 32)) return null
  if (
    value === '/login' ||
    value === '/signup' ||
    value.startsWith('/forgot-password') ||
    value.startsWith('/reset-password')
  )
    return null
  return value
}

/** A signed-out account must not pass its last protected route to the next account. */
export function loginReturnState(path: string, signedOut: boolean) {
  return signedOut ? null : { from: safeReturnPath(path) }
}
