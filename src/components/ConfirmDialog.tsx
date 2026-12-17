import { useState, type ReactNode } from 'react'
import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'

/**
 * 되돌리기 어려운 동작 전에 한 번 더 묻는 창.
 * onConfirm이 오류 문장을 돌려주면 창을 닫지 않고 그 문장을 보여준다.
 */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  destructive = false,
  onConfirm,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description: ReactNode
  confirmLabel: string
  destructive?: boolean
  onConfirm: () => Promise<string | null | void>
}) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function confirm() {
    setPending(true)
    setError(null)
    const message = await onConfirm()
    setPending(false)
    if (message) setError(message)
    else onOpenChange(false)
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (pending) return
        if (!next) setError(null)
        onOpenChange(next)
      }}
    >
      <DialogContent className="gap-0 p-0 sm:max-w-[420px]" showCloseButton={false}>
        <DialogHeader className="px-5 pt-5 pb-4">
          <DialogTitle className="text-[17px] font-bold text-ink">{title}</DialogTitle>
          <DialogDescription className="text-[14px] leading-relaxed text-ink-muted">
            {description}
          </DialogDescription>
          {error && (
            <p role="alert" className="mt-2 text-[14px] text-destructive">
              {error}
            </p>
          )}
        </DialogHeader>
        <DialogFooter className="mx-0 mb-0 border-t border-line bg-wine-50/60 px-5 py-4">
          <Button
            variant="outline"
            size="lg"
            className="h-10 px-4"
            onClick={() => onOpenChange(false)}
            disabled={pending}
          >
            취소
          </Button>
          <Button
            size="lg"
            variant={destructive ? 'destructive' : 'default'}
            className="h-10 px-4"
            onClick={confirm}
            disabled={pending}
          >
            {pending && <Loader2 className="animate-spin" aria-hidden />}
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
