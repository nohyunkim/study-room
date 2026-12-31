import { createContext, useContext } from 'react'
import type { Session } from '@supabase/supabase-js'

export type SessionState = {
  /** 첫 세션 확인이 끝나기 전에는 true. 이때는 로그인 여부를 판단하지 않는다. */
  loading: boolean
  session: Session | null
  /** A session ended in this tab (or another tab), rather than a guest opening a URL. */
  signedOut: boolean
  clearSignedOut: () => void
  /** profiles.nickname. 불러오기 전이면 null */
  nickname: string | null
  setNickname: (userId: string, nickname: string) => void
  recoveryVersion: number
}

export const SessionContext = createContext<SessionState | null>(null)

export function useSession() {
  const ctx = useContext(SessionContext)
  if (!ctx) throw new Error('useSession은 AuthProvider 안에서만 쓸 수 있습니다.')
  return ctx
}
