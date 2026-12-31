import { useCallback, useEffect, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'
import { SessionContext } from './session'
import { markRecovery } from './recoveryProof'

/** 로그인 상태를 앱 전체에 내려준다. 세션은 supabase-js가 localStorage에 저장·갱신한다. */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true)
  const [session, setSession] = useState<Session | null>(null)
  const [signedOut, setSignedOut] = useState(false)
  const [profile, setProfile] = useState<{ userId: string; nickname: string } | null>(null)
  const [recoveryVersion, setRecoveryVersion] = useState(0)

  useEffect(() => {
    // INITIAL_SESSION 이벤트로 저장된 세션도 함께 받는다.
    // 콜백 안에서 다른 supabase 호출을 기다리면 잠금이 걸릴 수 있어서 상태만 바꾼다.
    const { data } = supabase.auth.onAuthStateChange((event, next) => {
      if (event === 'PASSWORD_RECOVERY' && next?.user.id) {
        markRecovery(next.user.id)
        setRecoveryVersion((value) => value + 1)
      }
      setSession(next)
      if (event === 'SIGNED_OUT') setSignedOut(true)
      else if (event === 'SIGNED_IN') setSignedOut(false)
      setLoading(false)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  const userId = session?.user.id
  useEffect(() => {
    if (!userId) return
    let cancelled = false
    supabase
      .from('profiles')
      .select('nickname')
      .eq('id', userId)
      .single()
      .then(({ data }) => {
        if (!cancelled && data) setProfile({ userId, nickname: data.nickname })
      })
    return () => {
      cancelled = true
    }
  }, [userId])

  useEffect(() => {
    if (!userId) return
    const channel = supabase
      .channel(`my-profile:${userId}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'profiles', filter: `id=eq.${userId}` },
        (change) => {
          if (change.new.id === userId && typeof change.new.nickname === 'string') {
            setProfile({ userId, nickname: change.new.nickname })
          }
        },
      )
      .subscribe()
    return () => {
      void supabase.removeChannel(channel)
    }
  }, [userId])

  // 다른 계정으로 바뀌었을 때 이전 닉네임이 잠깐 보이지 않게 사용자 id까지 맞춰 본다.
  const nickname = profile && profile.userId === userId ? profile.nickname : null
  const clearSignedOut = useCallback(() => setSignedOut(false), [])
  const setNickname = useCallback(
    (id: string, value: string) => setProfile({ userId: id, nickname: value }),
    [],
  )

  return (
    <SessionContext.Provider
      value={{
        loading,
        session,
        signedOut,
        clearSignedOut,
        nickname,
        setNickname,
        recoveryVersion,
      }}
    >
      {children}
    </SessionContext.Provider>
  )
}
