import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { Loader2 } from 'lucide-react'
import { BrandMark } from '@/components/layout/AppHeader'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { recoveryRequestErrorMessage } from '@/features/auth/authErrors'
import { emailError } from '@/features/auth/accountValidation'
import { supabase } from '@/lib/supabase'

const COOLDOWN_MS = 60_000

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState(false)
  const [cooldown, setCooldown] = useState(false)
  useEffect(() => {
    if (!cooldown) return
    const timer = window.setTimeout(() => setCooldown(false), COOLDOWN_MS)
    return () => window.clearTimeout(timer)
  }, [cooldown])

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (pending || cooldown) return
    const validation = emailError(email)
    if (validation) {
      setError(validation)
      return
    }
    setPending(true)
    setError(null)
    try {
      const { error: requestError } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${window.location.origin}/reset-password`,
      })
      if (requestError) {
        const message = recoveryRequestErrorMessage(requestError)
        if (message) {
          setError(message)
          return
        }
      }
      setCooldown(true)
      setSent(true)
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
      <h1 className="text-[28px] font-bold text-ink">비밀번호 찾기</h1>
      <p className="mt-2 text-sm text-ink-muted">가입할 때 사용한 이메일 주소를 입력해 주세요.</p>
      <form
        onSubmit={submit}
        className="mt-7 space-y-4 rounded-xl border border-line bg-surface p-5"
      >
        <div className="space-y-2">
          <Label htmlFor="recovery-email">이메일</Label>
          <Input
            id="recovery-email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            disabled={pending}
          />
        </div>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        {sent && (
          <p role="status" className="text-sm text-ink-muted">
            계정이 있다면 복구 안내 메일을 받을 수 있어요. 메일함을 확인해 주세요. 이 안내는 실제
            메일 도착을 보장하지 않아요.
          </p>
        )}
        <Button type="submit" disabled={pending || cooldown} className="w-full">
          {pending && <Loader2 className="animate-spin" aria-hidden />}
          {pending ? '요청 중…' : sent ? '다시 요청하기' : '복구 메일 요청'}
        </Button>
        {sent && cooldown && (
          <p className="text-xs text-ink-muted">잠시 후 다시 요청할 수 있어요.</p>
        )}
      </form>
      <Link to="/login" className="mt-6 text-center text-sm text-wine-700 underline">
        로그인 화면으로 돌아가기
      </Link>
    </main>
  )
}
