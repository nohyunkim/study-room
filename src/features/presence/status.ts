import { Coffee, LampDesk, MoonStar, type LucideIcon } from 'lucide-react'

// 참여자 상태의 이름과 아이콘은 여기서만 정의한다. 색에만 의존하지 않도록 항상 아이콘과 글자를 같이 쓴다.
export type PresenceStatus = 'focus' | 'break' | 'away'

export const PRESENCE_STATUS: Record<PresenceStatus, { label: string; icon: LucideIcon }> = {
  focus: { label: '집중 중', icon: LampDesk },
  break: { label: '휴식 중', icon: Coffee },
  away: { label: '자리비움', icon: MoonStar },
}
