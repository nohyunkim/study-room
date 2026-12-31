import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { Eye, EyeOff, Loader2 } from 'lucide-react'
import { BrandMark } from '@/components/layout/AppHeader'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { passwordConfirmationError, passwordError } from '@/features/auth/accountValidation'
import { authErrorMessage } from '@/features/auth/authErrors'
import { clearRecovery, hasRecoveryProof } from '@/features/auth/recoveryProof'
import { useSession } from '@/features/auth/session'
import { supabase } from '@/lib/supabase'

export function ResetPasswordPage() {
  const { loading, session, recoveryVersion } = useSession()
  const navigate = useNavigate()
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [visible, setVisible] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)
  // The version causes a render when Supabase finishes the recovery exchange.
  void recoveryVersion
  const verified = hasRecoveryProof(session?.user.id, window.history.state)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (pending || !verified) return
    const validation = passwordError(password) ?? passwordConfirmationError(password, confirmation)
    if (validation) {
      setError(validation)
      return
    }
    setPending(true)
    setError(null)
    try {
      const active = await supabase.auth.getUser()
      if (active.error) {
        setError(authErrorMessage(active.error))
        return
      }
      if (
        active.data.user?.id !== session?.user.id ||
        !hasRecoveryProof(active.data.user.id, window.history.state)
      ) {
        setError('복구 링크를 다시 요청해 주세요.')
        return
      }
      const changed = await supabase.auth.updateUser({ password })
      if (changed.error) {
        setError(authErrorMessage(changed.error))
        return
      }
      clearRecovery()
      setPassword('')
      setConfirmation('')
      await supabase.auth.signOut({ scope: 'local' })
      setDone(true)
      navigate('/login', { replace: true, state: null })
    } catch {
      setError('서버에 연결할 수 없어요. 잠시 후 다시 시도해 주세요.')
    } finally {
      setPending(false)
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-[440px] flex-col justify-center px-5 py-8">
      <Link to="/login" className="mb-8 inline-flex w-fit items-center gap-2 text-wine-700">
        <BrandMark /> <span className="font-bold">StudyRoom</span>
      </Link>
      <h1 className="text-[28px] font-bold text-ink">비밀번호 재설정</h1>
      {loading ? (
        <p role="status" className="mt-4 text-sm text-ink-muted">
          복구 링크를 확인하는 중…
        </p>
      ) : done ? (
        <p role="status" className="mt-4 text-sm">
          변경됐어요. 새 비밀번호로 로그인해 주세요.
        </p>
      ) : !verified ? (
        <div className="mt-6 rounded-xl border border-line bg-surface p-5">
          <p role="alert" className="text-sm text-ink">
            복구 링크가 유효하지 않거나 만료됐어요. 새 복구 메일을 요청해 주세요.
          </p>
          <Link to="/forgot-password" className="mt-4 inline-block text-sm text-wine-700 underline">
            다시 요청하기
          </Link>
        </div>
      ) : (
        <form
          onSubmit={submit}
          className="mt-6 space-y-4 rounded-xl border border-line bg-surface p-5"
        >
          <p className="text-sm text-ink-muted">새 비밀번호를 8~72자로 정해 주세요.</p>
          <div className="space-y-2">
            <Label htmlFor="reset-password">새 비밀번호</Label>
            <Input
              id="reset-password"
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
            <Label htmlFor="reset-confirmation">새 비밀번호 확인</Label>
            <Input
              id="reset-confirmation"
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
          <Button type="submit" disabled={pending} className="w-full">
            {pending && <Loader2 className="animate-spin" aria-hidden />}
            {pending ? '변경 중…' : '새 비밀번호 저장'}
          </Button>
        </form>
      )}
      <Link to="/login" className="mt-6 text-center text-sm text-wine-700 underline">
        로그인으로 돌아가기
      </Link>
    </main>
  )
}
