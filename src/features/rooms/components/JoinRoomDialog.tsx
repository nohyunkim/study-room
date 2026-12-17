import { useId, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { supabase } from '@/lib/supabase'
import { formatInviteCode, normalizeInviteCode } from '../inviteCode'
import { roomErrorMessage } from '../roomErrors'

/** 초대 코드로 방에 들어가기. 성공하면 바로 그 방으로 간다. */
export function JoinRoomDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="gap-0 p-0 sm:max-w-[400px]">
        {/* 닫을 때마다 입력값을 비우려고 열릴 때 새로 그린다 */}
        {open && <JoinForm onDone={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  )
}

function JoinForm({ onDone }: { onDone: () => void }) {
  const id = useId()
  const navigate = useNavigate()
  const [code, setCode] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const normalized = normalizeInviteCode(code)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (normalized.length !== 8) {
      setError('초대 코드 8자리를 모두 입력해 주세요.')
      return
    }
    setPending(true)
    setError(null)
    const { data: roomId, error: rpcError } = await supabase.rpc('join_room_by_code', {
      p_code: normalized,
    })
    setPending(false)
    if (rpcError || !roomId) {
      setError(roomErrorMessage(rpcError))
      return
    }
    toast.success('방에 들어왔어요')
    onDone()
    navigate(`/rooms/${roomId}`)
  }

  const errorId = `${id}-error`
  return (
    <form onSubmit={onSubmit}>
      <DialogHeader className="border-b border-line px-5 py-4">
        <DialogTitle className="text-[17px] font-bold text-ink">초대 코드로 입장</DialogTitle>
        <DialogDescription className="text-[14px] text-ink-muted">
          방장에게 받은 8자리 코드를 입력해 주세요.
        </DialogDescription>
      </DialogHeader>
      <div className="flex flex-col gap-2 px-5 py-5">
        <Label htmlFor={`${id}-code`} className="text-[14px] font-semibold text-ink">
          초대 코드
        </Label>
        <Input
          id={`${id}-code`}
          value={formatInviteCode(normalized)}
          onChange={(e) => {
            setCode(normalizeInviteCode(e.target.value))
            setError(null)
          }}
          placeholder="K7PM-Q2XR"
          autoFocus
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={9}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          className="tabular h-12 bg-surface text-center font-mono text-[20px] font-semibold tracking-[0.2em]"
        />
        {error && (
          <p id={errorId} role="alert" className="text-[14px] text-destructive">
            {error}
          </p>
        )}
      </div>
      <DialogFooter className="mx-0 mb-0 border-t border-line bg-wine-50/60 px-5 py-4">
        <Button type="submit" size="lg" className="h-10 px-5" disabled={pending}>
          {pending && <Loader2 className="animate-spin" aria-hidden />}
          입장하기
        </Button>
      </DialogFooter>
    </form>
  )
}
