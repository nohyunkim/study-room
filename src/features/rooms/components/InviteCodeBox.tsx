import { Copy } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { formatInviteCode } from '../inviteCode'

/** 초대 코드 상자 + 복사 버튼 */
export function InviteCodeBox({ code, className }: { code: string; className?: string }) {
  const formatted = formatInviteCode(code)

  async function copy() {
    try {
      await navigator.clipboard.writeText(formatted)
      toast.success('초대 코드를 복사했어요')
    } catch {
      toast.error('복사하지 못했어요. 코드를 직접 적어 주세요.')
    }
  }

  return (
    <div className={cn('flex items-center gap-2', className)}>
      <code
        className="tabular rounded-md border border-line-strong bg-surface px-3 py-1.5 font-mono text-[15px] font-semibold tracking-[0.18em] text-ink"
        aria-label={`초대 코드 ${formatted.split('').join(' ')}`}
      >
        {formatted}
      </code>
      <Button variant="outline" size="lg" className="h-9" onClick={copy}>
        <Copy />
        복사
      </Button>
    </div>
  )
}
