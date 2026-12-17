import { ChevronRight, Crown } from 'lucide-react'
import { Link } from 'react-router'
import { cn } from '@/lib/utils'
import type { MyRoom } from '../useMyRooms'

/** 내 방 목록. 방마다 한 줄이고, 정원만큼 작은 좌석을 그려 몇 자리가 찼는지 보여준다. */
export function RoomList({ rooms }: { rooms: MyRoom[] }) {
  return (
    <ul className="divide-y divide-line">
      {rooms.map((room) => (
        <li key={room.id}>
          <Link
            to={`/rooms/${room.id}`}
            className="group flex items-center gap-4 px-5 py-4 transition-colors hover:bg-wine-50 focus-visible:bg-wine-50"
          >
            <div className="min-w-0 flex-1">
              <p className="truncate text-[16px] font-semibold text-ink">{room.name}</p>
              <p className="mt-0.5 flex items-center gap-1 text-[13px] text-ink-muted">
                {room.isOwner ? (
                  <>
                    <Crown className="size-3.5 text-wine-600" aria-hidden />
                    내가 방장
                  </>
                ) : (
                  <>방장 {room.ownerNickname ?? '알 수 없음'}</>
                )}
              </p>
            </div>
            <SeatStrip taken={room.memberCount} total={room.maxMembers} />
            <ChevronRight
              className="size-5 shrink-0 text-ink-muted transition-transform group-hover:translate-x-0.5"
              aria-hidden
            />
          </Link>
        </li>
      ))}
    </ul>
  )
}

/** 정원만큼의 미니 좌석: 찬 자리는 와인색 칸막이, 빈자리는 점선 */
function SeatStrip({ taken, total }: { taken: number; total: number }) {
  return (
    <div className="flex shrink-0 items-center gap-3">
      <div className="hidden gap-1 sm:flex" aria-hidden>
        {Array.from({ length: total }, (_, i) => (
          <span
            key={i}
            className={cn(
              'h-4 w-3 rounded-[3px]',
              i < taken
                ? 'bg-wine-700 shadow-[inset_0_-5px_0_var(--color-wine-200)]'
                : 'border border-dashed border-line-strong',
            )}
          />
        ))}
      </div>
      <span className="tabular w-12 text-right text-[14px] text-ink-muted">
        <span className="sr-only">참여 인원 </span>
        <span className="font-semibold text-ink">{taken}</span>/{total}명
      </span>
    </div>
  )
}
