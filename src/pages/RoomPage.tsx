import { ArrowLeft } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router'
import { AppHeader } from '@/components/layout/AppHeader'
import { signOut } from '@/features/auth/signOut'
import { useSession } from '@/features/auth/session'
import { InviteCodeBox } from '@/features/rooms/components/InviteCodeBox'
import { useMyRooms } from '@/features/rooms/useMyRooms'

/**
 * 방 화면. 지금은 이름·인원·초대 코드만 보여준다.
 * 멤버 목록·나가기·강퇴는 #10, 실시간 참여 상태는 #11, 타이머는 #15에서 붙인다.
 */
export function RoomPage() {
  const { roomId } = useParams()
  const navigate = useNavigate()
  const { session, nickname } = useSession()
  const { status, rooms } = useMyRooms(session?.user.id)
  const room = rooms.find((r) => r.id === roomId)

  return (
    <div className="min-h-dvh">
      <AppHeader
        rooms={rooms.map((r) => ({ id: r.id, name: r.name, active: r.id === roomId }))}
        nickname={nickname}
        email={session?.user.email}
        onSignOut={signOut}
        onCreateRoom={() => navigate('/', { state: { openCreate: true } })}
      />

      <main className="mx-auto flex max-w-[1400px] flex-col gap-5 px-4 py-6 sm:px-8 sm:py-8">
        {status === 'loading' && !room ? (
          <div className="h-16 w-64 animate-pulse rounded-lg bg-wine-50" aria-busy />
        ) : !room ? (
          // 멤버가 아니면 RLS 때문에 방이 보이지 않는다. 없는 방과 같은 안내를 한다.
          <div className="rounded-xl border border-line bg-surface px-5 py-12 text-center">
            <h1 className="text-[18px] font-semibold text-ink">방을 찾을 수 없어요</h1>
            <p className="mt-1 text-[14px] text-ink-muted">
              없어졌거나 내보내진 방일 수 있어요. 초대 코드가 있다면 로비에서 다시 들어와 주세요.
            </p>
            <Link
              to="/"
              className="mt-5 inline-flex items-center gap-1 text-[14px] font-semibold text-wine-700 underline-offset-4 hover:underline"
            >
              <ArrowLeft className="size-4" aria-hidden />
              로비로 가기
            </Link>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <h1 className="text-[28px] leading-tight font-bold tracking-[-0.02em] text-ink">
                  {room.name}
                </h1>
                <p className="tabular mt-1 text-[14px] text-ink-muted">
                  {room.isOwner ? '내가 방장' : `방장 ${room.ownerNickname ?? '알 수 없음'}`} ·{' '}
                  {room.maxMembers}석 중 {room.memberCount}석 사용 중
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[13px] text-ink-muted">초대 코드</span>
                <InviteCodeBox code={room.inviteCode} />
              </div>
            </div>
            <div className="rounded-xl border border-dashed border-line-strong px-5 py-12 text-center text-[14px] text-ink-muted">
              열람실 좌석과 공유 타이머가 이 자리에 들어와요.
            </div>
          </>
        )}
      </main>
    </div>
  )
}
