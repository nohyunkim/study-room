export const LOG_PAGE_SIZE = 30

export type LogCursor = { createdAt: string; id: string }
export type LogIdentity = { id: string; createdAt: string }

/** Match the descending (created_at, id) order used by the database query. */
export function cursorFilter(cursor: LogCursor) {
  return `created_at.lt.${cursor.createdAt},and(created_at.eq.${cursor.createdAt},id.lt.${cursor.id})`
}

export function pageResult<T extends LogIdentity>(rows: T[], pageSize = LOG_PAGE_SIZE) {
  const shown = rows.slice(0, pageSize)
  return {
    rows: shown,
    cursor: shown.length ? { createdAt: shown.at(-1)!.createdAt, id: shown.at(-1)!.id } : null,
    hasMore: rows.length > pageSize,
  }
}

/** A realtime or repeated response can contain an ID already displayed. */
export function mergePage<T extends LogIdentity>(current: T[], next: T[]) {
  const seen = new Set(current.map((row) => row.id))
  return [...current, ...next.filter((row) => !seen.has(row.id))]
}
