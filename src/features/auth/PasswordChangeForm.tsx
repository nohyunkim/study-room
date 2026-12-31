import { useState, type FormEvent } from 'react'
import { createClient } from '@supabase/supabase-js'
import { Eye, EyeOff, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { env } from '@/lib/env'
import { supabase } from '@/lib/supabase'
import { passwordConfirmationError, passwordError } from './accountValidation'
import { authErrorMessage } from './authErrors'

export function PasswordChangeForm({ userId, email }: { userId: string; email: string }) {
  const [current, setCurrent] = useState('')
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [visible, setVisible] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (pending) return
    const validation = passwordError(password) ?? passwordConfirmationError(password, confirmation)
    if (validation) {
      setError(validation)
      return
    }
    setPending(true)
    setError(null)
    setSuccess(false)
    try {
      // 메인 클라이언트에서 재로그인하면 다른 탭/경로의 세션이 바뀔 수 있다.
      // 별도 메모리 세션에서 현재 비밀번호를 확인하고 바로 그 계정만 갱신한다.
      const verifier = createClient(env.supabaseUrl, env.supabasePublishableKey, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      })
      const signedIn = await verifier.auth.signInWithPassword({ email, password: current })
      if (signedIn.error || signedIn.data.user?.id !== userId) {
        setError('현재 비밀번호를 확인할 수 없어요.')
        return
      }
      const active = await supabase.auth.getUser()
      if (active.error || active.data.user?.id !== userId) {
        setError('계정이 바뀌었어요. 다시 로그인해 주세요.')
        return
      }
      const changed = await verifier.auth.updateUser({ password })
      if (changed.error) {
        setError(authErrorMessage(changed.error))
        return
      }
      setCurrent('')
      setPassword('')
      setConfirmation('')
      setSuccess(true)
    } catch {
      setError('서버에 연결할 수 없어요. 잠시 후 다시 시도해 주세요.')
    } finally {
      setPending(false)
    }
  }

  return (
    <form onSubmit={submit} className="mt-5 space-y-4">
      <p className="text-sm text-ink-muted">새 비밀번호는 8~72자로 정해 주세요.</p>
      <div className="space-y-2">
        <Label htmlFor="current-password">현재 비밀번호</Label>
        <Input
          id="current-password"
          type={visible ? 'text' : 'password'}
          autoComplete="current-password"
          value={current}
          onChange={(e) => setCurrent(e.target.value)}
          required
          disabled={pending}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="new-password">새 비밀번호</Label>
        <Input
          id="new-password"
          type={visible ? 'text' : 'password'}
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          minLength={8}
          maxLength={72}
          required
          disabled={pending}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="confirm-password">새 비밀번호 확인</Label>
        <Input
          id="confirm-password"
          type={visible ? 'text' : 'password'}
          autoComplete="new-password"
          value={confirmation}
          onChange={(e) => setConfirmation(e.target.value)}
          required
          disabled={pending}
        />
      </div>
      <button
        type="button"
        className="inline-flex min-h-11 items-center gap-2 text-sm text-wine-700"
        aria-pressed={visible}
        onClick={() => setVisible((value) => !value)}
      >
        {visible ? (
          <EyeOff className="size-4" aria-hidden />
        ) : (
          <Eye className="size-4" aria-hidden />
        )}
        {visible ? '비밀번호 숨기기' : '비밀번호 보기'}
      </button>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {success && (
        <p role="status" className="text-sm text-wine-700">
          비밀번호가 변경됐어요. 다른 기기의 로그인 상태는 해당 기기의 세션 만료 시점에 달라질 수
          있어요.
        </p>
      )}
      <div>
        <Button type="submit" disabled={pending}>
          {pending && <Loader2 className="animate-spin" aria-hidden />}
          {pending ? '변경 중…' : '비밀번호 변경'}
        </Button>
      </div>
    </form>
  )
}
