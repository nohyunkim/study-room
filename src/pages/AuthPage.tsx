import { useId, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router'
import { Eye, EyeOff, Loader2, MailCheck } from 'lucide-react'
import { BrandMark } from '@/components/layout/AppHeader'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { authErrorMessage } from '@/features/auth/authErrors'
import { Carrel, type CarrelSeat } from '@/features/rooms/components/Carrel'
import { supabase } from '@/lib/supabase'

type Mode = 'login' | 'signup'

const COPY = {
  login: {
    title: '로그인',
    sub: '내 자리로 돌아가서 이어서 공부해요.',
    submit: '로그인',
    switchText: '처음이신가요?',
    switchLink: '회원가입',
    switchTo: '/signup',
  },
  signup: {
    title: '회원가입',
    sub: '닉네임은 같은 방 사람들에게 보여요.',
    submit: '가입하고 시작하기',
    switchText: '이미 계정이 있나요?',
    switchLink: '로그인',
    switchTo: '/login',
  },
} as const

/** 왼쪽 와인색 판에 놓이는 장식용 좌석 한 줄 */
const DECOR_SEATS: CarrelSeat[] = [
  { kind: 'taken', no: 1, nickname: '새벽다섯시', status: 'focus' },
  { kind: 'taken', no: 2, nickname: '합격가즈아', status: 'focus' },
  { kind: 'taken', no: 3, nickname: '커피는아아', status: 'break' },
  { kind: 'taken', no: 4, nickname: '열공중', status: 'focus' },
]

export function AuthPage({ mode }: { mode: Mode }) {
  const copy = COPY[mode]
  const location = useLocation()

  return (
    <div className="grid min-h-dvh grid-rows-[auto_1fr] lg:grid-cols-[11fr_10fr] lg:grid-rows-none">
      {/* 브랜드 판: 데스크톱은 왼쪽 전체, 모바일은 위쪽 띠 */}
      <aside className="flex flex-col bg-wine-700 px-5 py-5 text-white sm:px-10 sm:py-8 lg:px-14 lg:py-12">
        <Link to="/login" className="flex w-fit items-center gap-2.5 rounded-md">
          <BrandMark />
          <span className="text-[21px] font-extrabold tracking-[-0.02em]">StudyRoom</span>
        </Link>
        <p className="mt-2 text-[14px] text-wine-100 sm:hidden">같이 앉아서, 각자 집중.</p>
        <div className="mt-6 hidden sm:block lg:mt-auto">
          <p className="text-[clamp(1.75rem,3.2vw,2.75rem)] leading-[1.2] font-bold tracking-[-0.03em]">
            같이 앉아서,
            <br />
            각자 집중.
          </p>
          <p className="mt-3 max-w-[32ch] text-[15px] leading-relaxed text-wine-100">
            같은 타이머로 공부하고, 옆자리 스탠드가 켜진 걸 보며 버티고, 오늘 쓴 기록으로 퀴즈를
            풀어요.
          </p>
        </div>
        <div aria-hidden className="mt-8 hidden grid-cols-4 gap-3 sm:grid lg:mt-12 lg:mb-auto">
          {DECOR_SEATS.map((s) => (
            <div key={s.no} inert>
              <Carrel seat={s} />
            </div>
          ))}
        </div>
      </aside>

      <main className="flex items-start justify-center px-5 py-8 sm:items-center sm:px-10">
        <div className="w-full max-w-[400px]">
          <h1 className="text-[28px] leading-tight font-bold tracking-[-0.02em] text-ink">
            {copy.title}
          </h1>
          <p className="mt-1.5 text-[15px] text-ink-muted">{copy.sub}</p>

          <AuthForm key={mode} mode={mode} />

          <p className="mt-5 text-center text-[13px] text-ink-muted">
            <Link to="/privacy" className="underline underline-offset-4">
              개인정보 처리 안내
            </Link>
          </p>

          <p className="mt-6 text-center text-[14px] text-ink-muted">
            {copy.switchText}{' '}
            <Link
              to={copy.switchTo}
              state={location.state}
              className="font-semibold text-wine-700 underline-offset-4 hover:underline"
            >
              {copy.switchLink}
            </Link>
          </p>
        </div>
      </main>
    </div>
  )
}

function AuthForm({ mode }: { mode: Mode }) {
  const id = useId()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sentTo, setSentTo] = useState<string | null>(null)
  const [showPassword, setShowPassword] = useState(false)

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (pending) return
    const form = new FormData(e.currentTarget)
    const email = String(form.get('email') ?? '').trim()
    const password = String(form.get('password') ?? '')
    const nickname = String(form.get('nickname') ?? '').trim()

    if (mode === 'signup' && (nickname.length < 2 || nickname.length > 20)) {
      setError('닉네임은 2~20자로 정해 주세요.')
      return
    }

    setPending(true)
    setError(null)
    // 성공하면 세션이 바뀌고, GuestOnly가 원래 가려던 화면으로 옮겨 준다.
    const { data, error: authError } =
      mode === 'login'
        ? await supabase.auth.signInWithPassword({ email, password })
        : await supabase.auth.signUp({
            email,
            password,
            options: { data: { nickname }, emailRedirectTo: window.location.origin },
          })
    setPending(false)

    if (authError) {
      setError(authErrorMessage(authError))
      return
    }
    // 메일 인증을 켠 환경에서는 가입 직후 세션이 없다.
    if (mode === 'signup' && !data.session) setSentTo(email)
  }

  if (sentTo) {
    return (
      <div className="mt-8 rounded-xl border border-line bg-surface p-5" role="status">
        <MailCheck className="size-6 text-wine-700" aria-hidden />
        <p className="mt-3 font-semibold text-ink">메일함을 확인해 주세요</p>
        <p className="mt-1 text-[14px] text-ink-muted">
          {sentTo}로 보낸 인증 링크를 누르면 가입이 끝나요.
        </p>
      </div>
    )
  }

  const errorId = `${id}-error`
  return (
    <form className="mt-8 flex flex-col gap-5" onSubmit={onSubmit}>
      {mode === 'signup' && (
        <Field label="닉네임" htmlFor={`${id}-nickname`} hint="2~20자">
          <Input
            id={`${id}-nickname`}
            name="nickname"
            autoComplete="nickname"
            required
            minLength={2}
            maxLength={20}
            className="h-11 bg-surface text-[15px]"
          />
        </Field>
      )}
      <Field label="이메일" htmlFor={`${id}-email`}>
        <Input
          id={`${id}-email`}
          name="email"
          type="email"
          autoComplete="email"
          inputMode="email"
          required
          className="h-11 bg-surface text-[15px]"
          aria-describedby={error ? errorId : undefined}
        />
      </Field>
      <Field
        label="비밀번호"
        htmlFor={`${id}-password`}
        hint={mode === 'signup' ? '8자 이상' : undefined}
      >
        <div className="relative">
          <Input
            id={`${id}-password`}
            name="password"
            type={showPassword ? 'text' : 'password'}
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            required
            minLength={8}
            className="h-11 bg-surface pr-12 text-[15px]"
            aria-describedby={error ? errorId : undefined}
          />
          <button
            type="button"
            className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-r-md text-ink-muted hover:text-ink"
            aria-label={showPassword ? '비밀번호 숨기기' : '비밀번호 보기'}
            aria-pressed={showPassword}
            onClick={() => setShowPassword((value) => !value)}
          >
            {showPassword ? (
              <EyeOff className="size-5" aria-hidden />
            ) : (
              <Eye className="size-5" aria-hidden />
            )}
          </button>
        </div>
      </Field>

      {mode === 'login' && (
        <Link
          to="/forgot-password"
          className="-mt-2 text-right text-[13px] text-wine-700 underline"
        >
          비밀번호를 잊으셨나요?
        </Link>
      )}

      {error && (
        <p
          id={errorId}
          role="alert"
          className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-[14px] text-destructive"
        >
          {error}
        </p>
      )}

      <Button type="submit" size="lg" className="mt-1 h-11 text-[15px]" disabled={pending}>
        {pending && <Loader2 className="animate-spin" aria-hidden />}
        {pending ? '처리하는 중…' : mode === 'login' ? COPY.login.submit : COPY.signup.submit}
      </Button>
    </form>
  )
}

function Field({
  label,
  htmlFor,
  hint,
  children,
}: {
  label: string
  htmlFor: string
  hint?: string
  children: ReactNode
}) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between">
        <Label htmlFor={htmlFor} className="text-[14px] font-semibold text-ink">
          {label}
        </Label>
        {hint && <span className="text-[13px] text-ink-muted">{hint}</span>}
      </div>
      {children}
    </div>
  )
}
