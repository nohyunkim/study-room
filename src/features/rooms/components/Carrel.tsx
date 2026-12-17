import { cn } from '@/lib/utils'
import { PRESENCE_STATUS, type PresenceStatus, type SeatStatus } from '@/features/presence/status'

export type CarrelSeat =
  | {
      kind: 'taken'
      no: number
      nickname: string
      /** 실시간 상태. 아직 모르면(연결 전) 비워 두고, 그때는 스탠드를 끄고 상태 줄을 숨긴다 */
      status?: SeatStatus
      isOwner?: boolean
      isMe?: boolean
      note?: string
    }
  | { kind: 'empty'; no: number }

const seatNo = (no: number) => String(no).padStart(2, '0')

/**
 * 독서실 칸막이 책상 한 칸.
 * 와인색 뒷판(번호판·스탠드)과 양옆 칸막이 사이에 책상이 있고, 책상 위 소품이 상태를 보여준다.
 * - 집중 중: 스탠드가 켜지고 빛줄기가 펼친 책 위로 떨어진다.
 * - 휴식 중: 스탠드는 꺼지고 머그컵이 놓인다.
 * - 자리비움: 스탠드는 꺼지고 덮인 책만 남는다.
 * - 미접속·상태 없음: 스탠드가 꺼진 빈 책상.
 */
export function Carrel({ seat }: { seat: CarrelSeat }) {
  if (seat.kind === 'empty') {
    return (
      <div
        className="flex aspect-[1/1] sm:aspect-[5/6] flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed border-line-strong bg-surface/50 text-ink-muted"
        aria-label={`${seatNo(seat.no)}번 빈자리`}
      >
        <span className="tabular text-sm font-semibold">{seatNo(seat.no)}</span>
        <span className="text-xs">빈자리</span>
      </div>
    )
  }

  const lit = seat.status === 'focus'
  const info = seat.status ? PRESENCE_STATUS[seat.status] : null

  return (
    <figure
      className="relative flex aspect-[1/1] sm:aspect-[5/6] flex-col overflow-hidden rounded-lg bg-wine-800 shadow-[0_3px_8px_-3px_rgb(47_21_28/0.45)]"
      aria-label={`${seatNo(seat.no)}번 ${seat.nickname}${seat.isMe ? '(나)' : ''}${info ? `, ${info.label}` : ''}`}
    >
      {/* 뒷판: 좌석 번호판과 스탠드 */}
      <div className="relative z-10 flex h-[30%] items-start justify-between bg-wine-700 pt-2 pr-1 pl-2.5">
        <span className="tabular rounded-sm bg-wine-950/45 px-1.5 py-0.5 text-[11px] font-semibold tracking-wider text-wine-100">
          {seatNo(seat.no)}
          {seat.isOwner && <span className="ml-1 font-medium text-wine-200">방장</span>}
          {seat.isMe && <span className="ml-1 font-medium text-white">나</span>}
        </span>
        <Lamp lit={lit} />
      </div>

      {/* 책상: 양옆 칸막이(바깥 와인색 테두리) 사이 */}
      <div
        className={cn(
          'relative mx-2 mb-1.5 flex flex-1 flex-col rounded-b-md px-2.5 pb-2.5',
          lit ? 'bg-wine-50' : 'bg-desk',
        )}
      >
        {lit && (
          <>
            {/* 스탠드에서 떨어지는 빛줄기와 책상 위 빛 웅덩이 */}
            <div
              aria-hidden
              className="pointer-events-none absolute top-0 right-[6%] animate-lamp-on h-[70%] w-[78%] bg-[linear-gradient(180deg,rgb(240_138_93/0.38),rgb(253_225_210/0.18)_70%,transparent)] [clip-path:polygon(62%_0,82%_0,100%_100%,8%_100%)]"
            />
            <div
              aria-hidden
              className="pointer-events-none absolute top-[48%] animate-lamp-on left-1/2 h-[34%] w-[86%] -translate-x-1/2 rounded-[50%] bg-[radial-gradient(closest-side,rgb(253_225_210/0.95),rgb(253_225_210/0)_100%)]"
            />
          </>
        )}

        <div className="relative flex flex-1 items-center justify-center pt-2">
          {seat.status && seat.status !== 'offline' && <DeskItem status={seat.status} />}
        </div>

        <div className="relative">
          <p className="truncate text-[15px] font-semibold text-ink">{seat.nickname}</p>
          {info && (
            <p
              className={cn(
                'mt-0.5 flex items-center gap-1 text-[13px] font-medium',
                lit ? 'text-lamp-ink' : 'text-ink-muted',
              )}
            >
              <info.icon className="size-3.5 shrink-0" aria-hidden />
              {info.label}
              {seat.note && (
                <span className="tabular font-normal text-ink-muted">· {seat.note}</span>
              )}
            </p>
          )}
        </div>
      </div>
    </figure>
  )
}

/** 뒷판에 달린 스탠드. 켜지면 갓이 살구빛으로 빛난다. */
function Lamp({ lit }: { lit: boolean }) {
  return (
    <svg viewBox="0 0 48 36" className="h-9 w-12 shrink-0" aria-hidden>
      <path
        d="M10 34 V16 Q10 9 18 9 H26"
        fill="none"
        stroke="#2f151c"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <path
        d="M22 4 H42 L37 15 H27 Z"
        fill={lit ? '#f08a5d' : '#4e2530'}
        className="transition-[fill] duration-300"
        stroke="#2f151c"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      {lit && (
        <ellipse cx="32" cy="16.5" rx="6" ry="2" fill="#fde1d2" className="animate-lamp-on" />
      )}
    </svg>
  )
}

/** 책상 위 소품: 상태를 그림으로 보여준다. 글자 상태 표시와 항상 함께 쓴다. */
function DeskItem({ status }: { status: PresenceStatus }) {
  if (status === 'focus') {
    // 펼친 책과 연필
    return (
      <svg viewBox="0 0 64 36" className="h-auto w-[62%] max-w-20" aria-hidden>
        <path
          d="M32 8 C24 4 12 4 4 7 V31 C12 28 24 28 32 32 Z"
          fill="#fff"
          stroke="#64303c"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <path
          d="M32 8 C40 4 52 4 60 7 V31 C52 28 40 28 32 32 Z"
          fill="#fff"
          stroke="#64303c"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <path d="M32 8 V32" stroke="#64303c" strokeWidth="1.6" />
        <path
          d="M9 12 H26 M9 16 H26 M9 20 H22 M38 12 H55 M38 16 H51"
          stroke="#c2b5bb"
          strokeWidth="1.4"
          strokeLinecap="round"
        />
        <path d="M44 22 L57 14" stroke="#e06b38" strokeWidth="3" strokeLinecap="round" />
        <path d="M44 22 L42.5 23.5" stroke="#2f151c" strokeWidth="3" strokeLinecap="round" />
      </svg>
    )
  }
  if (status === 'break') {
    // 김이 오르는 머그컵
    return (
      <svg viewBox="0 0 40 36" className="h-auto w-[40%] max-w-12" aria-hidden>
        <path
          d="M14 3 Q11 6 14 9 M20 2 Q17 5.5 20 9"
          fill="none"
          stroke="#94505e"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        <path
          d="M6 12 H28 V27 Q28 33 22 33 H12 Q6 33 6 27 Z"
          fill="#fff"
          stroke="#64303c"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        <path
          d="M28 16 H31 Q35 16 35 20.5 Q35 25 31 25 H28"
          fill="none"
          stroke="#64303c"
          strokeWidth="1.8"
        />
        <path d="M6 17 H28" stroke="#7b3f4c" strokeWidth="3" />
      </svg>
    )
  }
  // 자리비움: 덮어 둔 책
  return (
    <svg viewBox="0 0 56 28" className="h-auto w-[52%] max-w-16 opacity-80" aria-hidden>
      <rect
        x="4"
        y="8"
        width="44"
        height="15"
        rx="2"
        fill="#94505e"
        stroke="#4e2530"
        strokeWidth="1.6"
      />
      <path
        d="M8 23 V25 H50 V10 H48"
        fill="none"
        stroke="#4e2530"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path d="M12 13 H30" stroke="#e4c9d0" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  )
}
