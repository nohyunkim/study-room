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
import { nicknameError } from '@/features/auth/accountValidation'
import { PasswordChangeForm } from '@/features/auth/PasswordChangeForm'
import { useDailyGoal } from '@/features/study-logs/dailyGoal'
import { GoalDialog } from '@/features/study-logs/components/GoalDialog'
import { supabase } from '@/lib/supabase'

export function AccountPage() {
  const { session, nickname, setNickname } = useSession()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [typedEmail, setTypedEmail] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const email = session?.user.email ?? ''
  const userId = session?.user.id ?? ''
  const goal = useDailyGoal(userId)
  const [goalOpen, setGoalOpen] = useState(false)
  const [draft, setDraft] = useState<string | null>(null)
  const [profilePending, setProfilePending] = useState(false)
  const [profileError, setProfileError] = useState<string | null>(null)
  const [profileSuccess, setProfileSuccess] = useState(false)
  const nicknameDraft = draft ?? nickname ?? ''

  async function saveNickname(event: React.FormEvent) {
    event.preventDefault()
    if (profilePending) return
    const value = nicknameDraft.trim()
    const validation = nicknameError(value)
    if (validation) {
      setProfileError(validation)
      return
    }
    setProfilePending(true)
    setProfileError(null)
    setProfileSuccess(false)
    try {
      const active = await supabase.auth.getUser()
      if (active.error || active.data.user?.id !== userId) throw new Error('account-changed')
      const { error: updateError, count } = await supabase
        .from('profiles')
        .update({ nickname: value }, { count: 'exact' })
        .eq('id', userId)
      if (updateError || count !== 1) throw new Error('save-failed')
      setNickname(userId, value)
      setDraft(null)
      setProfileSuccess(true)
    } catch {
      setProfileError('닉네임을 저장하지 못했어요. 로그인 상태를 확인하고 다시 시도해 주세요.')
    } finally {
      setProfilePending(false)
    }
  }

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
        <section className="mt-8 rounded-xl border border-line bg-surface p-5">
          <h2 className="text-[18px] font-semibold text-ink">프로필 정보</h2>
          <form onSubmit={saveNickname} className="mt-4 space-y-4">
            <div className="space-y-2">
              <Label htmlFor="account-nickname">닉네임</Label>
              <Input
                id="account-nickname"
                value={nicknameDraft}
                onChange={(e) => {
                  setDraft(e.target.value)
                  setProfileSuccess(false)
                }}
                minLength={2}
                maxLength={20}
                disabled={profilePending || nickname === null}
                required
              />
              <p className="text-xs text-ink-muted">2~20자. 문자, 숫자, 공백, _, -, . 사용 가능</p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="account-email">가입 이메일</Label>
              <Input id="account-email" type="email" value={email} readOnly aria-readonly="true" />
            </div>
            {profileError && (
              <p role="alert" className="text-sm text-destructive">
                {profileError}
              </p>
            )}
            {profileSuccess && (
              <p role="status" className="text-sm text-wine-700">
                닉네임을 저장했어요.
              </p>
            )}
            <Button
              type="submit"
              disabled={profilePending || !nickname || nicknameDraft.trim() === nickname}
            >
              {profilePending ? '저장 중…' : '변경사항 저장'}
            </Button>
          </form>
          <p className="mt-3 text-xs text-ink-muted">
            채팅은 현재 방 참여자의 이름을 우선 표시하고, 탈퇴한 작성자의 과거 메시지는 전송 당시
            저장된 이름을 표시해요.
          </p>
        </section>
        <section className="mt-5 rounded-xl border border-line bg-surface p-5">
          <h2 className="text-[18px] font-semibold text-ink">하루 학습 목표</h2>
          <p className="mt-2 text-sm text-ink-muted">
            {goal.minutes === null ? '목표를 불러오는 중…' : `현재 목표 ${goal.minutes}분`}
          </p>
          <Button
            className="mt-4"
            variant="outline"
            disabled={goal.minutes === null}
            onClick={() => setGoalOpen(true)}
          >
            목표 변경
          </Button>
          {goal.minutes !== null && (
            <GoalDialog
              open={goalOpen}
              onOpenChange={setGoalOpen}
              minutes={goal.minutes}
              onSave={goal.save}
            />
          )}
        </section>
        <section className="mt-5 rounded-xl border border-line bg-surface p-5">
          <h2 className="text-[18px] font-semibold text-ink">계정 보안 · 비밀번호 변경</h2>
          {userId && email && <PasswordChangeForm key={userId} userId={userId} email={email} />}
        </section>
        <section className="mt-5 rounded-xl border border-line bg-surface p-5">
          <h2 className="text-[18px] font-semibold text-ink">로그아웃</h2>
          <Button className="mt-4" variant="outline" onClick={() => void signOut()}>
            로그아웃
          </Button>
        </section>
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
