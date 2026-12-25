import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { toast } from 'sonner'
import { AppHeader } from '@/components/layout/AppHeader'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { signOut } from '@/features/auth/signOut'
import { useSession } from '@/features/auth/session'
import { supabase } from '@/lib/supabase'

export function AccountPage() {
  const { session, nickname } = useSession()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [typedEmail, setTypedEmail] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const email = session?.user.email ?? ''

  async function deleteAccount() {
    if (typedEmail !== email || !email) return
    setPending(true)
    setError(null)
    const { error: functionError } = await supabase.functions.invoke('delete-account', {
      body: { email: typedEmail },
    })
    if (functionError) {
      // 삭제는 성공했지만 응답을 받지 못한 경우, Auth 서버에서 본인 존재 여부를 재확인한다.
      const { data, error: verifyError } = await supabase.auth.getUser()
      if (data.user || (verifyError && verifyError.status !== 401 && verifyError.status !== 403)) {
        setError('계정을 삭제하지 못했어요. 잠시 후 다시 시도해 주세요.')
        setPending(false)
        return
      }
    }
    await supabase.auth.signOut({ scope: 'local' })
    setPending(false)
    setOpen(false)
    toast.success('계정이 삭제됐어요.')
    navigate('/login', { replace: true })
  }

  return (
    <div className="min-h-dvh">
      <AppHeader rooms={[]} nickname={nickname} email={email} onSignOut={signOut} />
      <main className="mx-auto max-w-[720px] px-4 py-8 sm:px-8">
        <h1 className="text-[28px] font-bold text-ink">내 계정</h1>
        <p className="mt-2 text-[14px] text-ink-muted">가입한 이메일: {email}</p>
        <section className="mt-8 rounded-xl border border-line bg-surface p-5">
          <h2 className="text-[18px] font-semibold text-ink">회원 탈퇴</h2>
          <p className="mt-2 text-[14px] leading-relaxed text-ink-muted">
            탈퇴하면 계정, 프로필, 학습 기록, 퀴즈, AI 사용량과 내가 보낸 채팅 메시지가 삭제돼요.
            내가 방장인 방은 남은 참여자에게 방장 권한이 이전돼요. 남은 참여자가 없으면 방과 공유
            데이터는 비활성 상태로 보존돼요. 다른 사용자의 채팅과 학습 기록은 유지돼요.
          </p>
          <p className="mt-3 text-[14px] font-medium text-destructive">
            삭제한 데이터는 되돌릴 수 없어요.
          </p>
          <Button className="mt-5" variant="destructive" onClick={() => setOpen(true)}>
            회원 탈퇴
          </Button>
        </section>
        <Link to="/privacy" className="mt-6 inline-block text-[14px] text-wine-700 underline">
          개인정보 처리 안내
        </Link>
      </main>

      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (!pending) {
            setOpen(next)
            setError(null)
            setTypedEmail('')
          }
        }}
      >
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>계정을 삭제할까요?</DialogTitle>
            <DialogDescription>
              계속하려면 아래에 가입한 이메일 주소를 입력해 주세요. 삭제 후에는 복구할 수 없어요.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="delete-email">이메일 주소</Label>
            <Input
              id="delete-email"
              type="email"
              autoComplete="off"
              value={typedEmail}
              onChange={(event) => setTypedEmail(event.target.value)}
              disabled={pending}
            />
            {error && (
              <p role="alert" className="text-[14px] text-destructive">
                {error}
              </p>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={pending}>
              취소
            </Button>
            <Button
              variant="destructive"
              onClick={deleteAccount}
              disabled={pending || !email || typedEmail !== email}
            >
              {pending ? '삭제 중…' : '계정 영구 삭제'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
