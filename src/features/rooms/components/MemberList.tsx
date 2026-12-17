import { Crown, MoreHorizontal, UserMinus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import type { RoomMember } from '../useRoom'

const joinedFormat = new Intl.DateTimeFormat('ko-KR', { month: 'long', day: 'numeric' })

/** 멤버 목록. 방장에게만 다른 멤버 옆에 방장 넘기기·내보내기 메뉴가 보인다. */
export function MemberList({
  members,
  meId,
  canManage,
  onTransfer,
  onKick,
}: {
  members: RoomMember[]
  meId: string
  canManage: boolean
  onTransfer: (member: RoomMember) => void
  onKick: (member: RoomMember) => void
}) {
  return (
    <ul className="divide-y divide-line">
      {members.map((m) => {
        const isMe = m.userId === meId
        return (
          <li key={m.userId} className="flex items-center gap-3 px-5 py-3">
            <span
              aria-hidden
              className="grid size-9 shrink-0 place-items-center rounded-full bg-wine-100 text-[14px] font-bold text-wine-900"
            >
              {m.nickname.slice(0, 1)}
            </span>
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-1.5 text-[15px] font-semibold text-ink">
                <span className="truncate">{m.nickname}</span>
                {isMe && (
                  <span className="shrink-0 rounded-sm bg-secondary px-1.5 py-0.5 text-[11px] font-semibold text-ink-muted">
                    나
                  </span>
                )}
              </p>
              <p className="mt-0.5 flex items-center gap-1 text-[13px] text-ink-muted">
                {m.role === 'owner' && (
                  <>
                    <Crown className="size-3.5 text-wine-600" aria-hidden />
                    방장 ·{' '}
                  </>
                )}
                <span className="tabular">{joinedFormat.format(new Date(m.joinedAt))} 입장</span>
              </p>
            </div>
            {canManage && !isMe && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon-lg"
                    className="text-ink-muted"
                    aria-label={`${m.nickname} 관리`}
                  >
                    <MoreHorizontal />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="min-w-44">
                  <DropdownMenuItem onSelect={() => onTransfer(m)}>
                    <Crown />
                    방장 넘기기
                  </DropdownMenuItem>
                  <DropdownMenuItem variant="destructive" onSelect={() => onKick(m)}>
                    <UserMinus />
                    내보내기
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </li>
        )
      })}
    </ul>
  )
}
