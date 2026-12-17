import { Coffee, LampDesk, MoonStar, PowerOff, type LucideIcon } from 'lucide-react'

// 참여자 상태의 이름과 아이콘은 여기서만 정의한다. 색에만 의존하지 않도록 항상 아이콘과 글자를 같이 쓴다.

/** Presence로 주고받는 상태. 자리비움은 화면을 떠나면 자동으로 바뀐다. */
export type PresenceStatus = 'focus' | 'break' | 'away'

/** 좌석에 보여주는 상태: Presence 상태 + 접속하지 않은 멤버 */
export type SeatStatus = PresenceStatus | 'offline'

export const PRESENCE_STATUS: Record<SeatStatus, { label: string; icon: LucideIcon }> = {
  focus: { label: '집중 중', icon: LampDesk },
  break: { label: '휴식 중', icon: Coffee },
  away: { label: '자리비움', icon: MoonStar },
  offline: { label: '미접속', icon: PowerOff },
}

/** 사용자가 직접 고르는 상태 (자리비움·미접속은 자동) */
export const SELECTABLE_STATUSES = ['focus', 'break'] as const satisfies readonly PresenceStatus[]
export type SelectableStatus = (typeof SELECTABLE_STATUSES)[number]

/** 같은 사람이 여러 탭에서 접속했을 때 대표 상태를 고르는 순서 (작을수록 우선) */
export const STATUS_PRIORITY: Record<PresenceStatus, number> = { focus: 0, break: 1, away: 2 }
