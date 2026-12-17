import { DoorOpen, KeyRound, Plus } from 'lucide-react'
import { Link } from 'react-router'
import { AppHeader } from '@/components/layout/AppHeader'
import { Button } from '@/components/ui/button'
import { signOut } from '@/features/auth/signOut'
import { useSession } from '@/features/auth/session'

/**
 * 로그인 후 첫 화면. 내 방 목록·방 만들기·코드 입장은 로비 이슈에서 채운다.
 * 지금은 로그인 흐름 확인과 방 화면 미리보기로 가는 길만 둔다.
 */
export function LobbyPage() {
  const { session, nickname } = useSession()

  return (
    <div className="min-h-dvh">
      <AppHeader rooms={[]} nickname={nickname} email={session?.user.email} onSignOut={signOut} />

      <main className="mx-auto flex max-w-[1400px] flex-col gap-5 px-4 py-6 sm:px-8 sm:py-8">
        <div>
          <h1 className="text-[28px] leading-tight font-bold tracking-[-0.02em] text-ink">
            {nickname ? `${nickname}님, 어서 오세요` : '어서 오세요'}
          </h1>
          <p className="mt-1 text-[14px] text-ink-muted">들어갈 방을 고르거나 새로 만들어요.</p>
        </div>

        <section
          aria-labelledby="my-rooms-title"
          className="rounded-xl border border-line bg-surface"
        >
          <header className="flex items-center justify-between border-b border-line px-5 py-3">
            <h2 id="my-rooms-title" className="text-[15px] font-semibold text-ink">
              내 방
            </h2>
            <span className="tabular text-[13px] text-ink-muted">0개</span>
          </header>
          <div className="flex flex-col items-center px-5 py-12 text-center">
            <DoorOpen className="size-8 text-wine-600" aria-hidden />
            <p className="mt-3 text-[16px] font-semibold text-ink">아직 들어간 방이 없어요</p>
            <p className="mt-1 max-w-[36ch] text-[14px] text-ink-muted">
              방을 만들어 친구를 초대하거나, 받은 초대 코드로 들어가요. 방 만들기와 코드 입장은 곧
              열려요.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              <Button size="lg" className="h-10 px-4" disabled>
                <Plus />방 만들기
              </Button>
              <Button size="lg" variant="outline" className="h-10 px-4" disabled>
                <KeyRound />
                초대 코드로 입장
              </Button>
            </div>
            <Link
              to="/preview"
              className="mt-6 text-[14px] font-medium text-wine-700 underline underline-offset-4"
            >
              방 화면 미리보기
            </Link>
          </div>
        </section>
      </main>
    </div>
  )
}
