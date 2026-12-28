import { ChevronDown, LogOut, NotebookPen, Plus, UserRound } from 'lucide-react'
import { Link } from 'react-router'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'

export type HeaderRoom = {
  id: string
  name: string
  /** 지금 접속 중인 인원. 없으면 탭에 인원수를 표시하지 않는다 */
  online?: number
  capacity?: number
  active?: boolean
}

/** 와인색 헤더: 브랜드, 내 방 탭, 계정. 칸막이 색을 화면 맨 위에 둬서 서비스 정체성을 드러낸다. */
export function AppHeader({
  rooms,
  nickname,
  email,
  onSignOut,
  onCreateRoom,
  current,
}: {
  rooms: HeaderRoom[]
  /** 불러오는 중이면 null */
  nickname: string | null
  email?: string
  onSignOut?: () => void
  /** 없으면 헤더의 "방 만들기"를 숨긴다 */
  onCreateRoom?: () => void
  /** 지금 보고 있는 방 밖의 화면 (헤더 링크를 강조한다) */
  current?: 'logs'
}) {
  const name = nickname ?? ''
  return (
    <header className="bg-wine-700 text-white">
      {/* 좁은 화면: 1줄 브랜드·기록·계정, 2줄 방 탭. 넓은 화면: 한 줄 */}
      <div className="mx-auto flex max-w-[1400px] flex-wrap items-center gap-x-2 px-4 sm:h-[72px] sm:flex-nowrap sm:gap-6 sm:px-8">
        <Link
          to="/"
          className="mr-auto flex h-14 shrink-0 items-center gap-2.5 rounded-md sm:mr-0 sm:h-auto"
          aria-label="StudyRoom 홈"
        >
          <BrandMark />
          <span className="text-[19px] font-extrabold tracking-[-0.02em] sm:text-[21px]">
            StudyRoom
          </span>
        </Link>

        {(rooms.length > 0 || onCreateRoom) && (
          <nav
            aria-label="내 방"
            className="order-last -mx-4 -mb-px flex w-[calc(100%+2rem)] min-w-0 gap-1 self-end overflow-x-auto px-3 [mask-image:linear-gradient(to_right,#000_calc(100%-2rem),transparent)] [scrollbar-width:none] sm:order-none sm:mx-0 sm:w-auto sm:flex-1 sm:px-0 sm:[mask-image:none]"
          >
            {rooms.map((r) => (
              <Link
                key={r.id}
                to={`/rooms/${r.id}`}
                aria-current={r.active ? 'page' : undefined}
                title={r.name}
                className={cn(
                  'flex shrink-0 items-center gap-2 rounded-t-lg px-4 py-3 text-[14px] font-medium transition-colors',
                  r.active ? 'bg-background text-ink' : 'text-wine-100 hover:bg-wine-800',
                )}
              >
                <span className="max-w-[16ch] truncate">{r.name}</span>
                {r.online !== undefined && r.capacity !== undefined && (
                  <span
                    className={cn('tabular text-xs', r.active ? 'text-ink-muted' : 'text-wine-200')}
                  >
                    {r.online}/{r.capacity}
                  </span>
                )}
              </Link>
            ))}
            {onCreateRoom && (
              <button
                type="button"
                onClick={onCreateRoom}
                className="flex shrink-0 items-center gap-1 rounded-t-lg px-3 py-3 text-[14px] text-wine-100 hover:bg-wine-800"
              >
                <Plus className="size-4" aria-hidden />방 만들기
              </button>
            )}
          </nav>
        )}

        <Link
          to="/logs"
          aria-current={current === 'logs' ? 'page' : undefined}
          aria-label="학습 기록"
          className={cn(
            'flex shrink-0 items-center gap-1.5 rounded-lg px-2 py-2 text-[14px] font-medium transition-colors sm:px-3',
            current === 'logs'
              ? 'bg-wine-100 text-wine-900'
              : 'text-wine-100 hover:bg-wine-800 hover:text-white',
          )}
        >
          <NotebookPen className="size-[18px]" aria-hidden />
          <span className="hidden sm:inline">학습 기록</span>
        </Link>

        <DropdownMenu>
          <DropdownMenuTrigger
            className="flex shrink-0 items-center gap-2 rounded-lg px-1.5 py-1.5 text-[14px] font-medium hover:bg-wine-800 data-[state=open]:bg-wine-800 sm:px-2"
            aria-label={name ? `내 계정: ${name}` : '내 계정'}
          >
            <span className="grid size-8 place-items-center rounded-full bg-wine-100 text-[13px] font-bold text-wine-900">
              {name.slice(0, 1)}
            </span>
            <span className="hidden sm:inline">{name}</span>
            <ChevronDown className="hidden size-4 text-wine-200 sm:block" aria-hidden />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-52">
            <DropdownMenuLabel className="font-normal">
              <p className="truncate text-[14px] font-semibold text-ink">{name}</p>
              {email && <p className="truncate text-[13px] text-ink-muted">{email}</p>}
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild>
              <Link to="/account">
                <UserRound />내 계정
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={onSignOut} disabled={!onSignOut}>
              <LogOut />
              로그아웃
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  )
}

/** 로고: 칸막이 책상과 켜진 스탠드 */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn('size-8', className)} aria-hidden>
      <rect x="2" y="2" width="28" height="28" rx="7" fill="#fff" />
      <path
        d="M7 9 V25 M25 9 V25 M7 9 H25"
        stroke="#7b3f4c"
        strokeWidth="3"
        strokeLinecap="round"
        fill="none"
      />
      <path d="M7 21 H25" stroke="#4e2530" strokeWidth="2" strokeLinecap="round" />
      <path d="M15 12 H22 L20.5 15.5 H16.5 Z" fill="#f08a5d" />
      <path d="M14 21 L18.5 15.5 L22 21 Z" fill="#fde1d2" />
    </svg>
  )
}
