import { useId, useState, type FormEvent } from 'react'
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
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { updateRoom } from '../roomActions'
import { CapacityPicker } from './CapacityPicker'

/** 방장 전용: 방 이름과 정원 바꾸기. 정원은 지금 인원보다 적게 줄일 수 없다. */
export function RoomSettingsDialog({
  open,
  onOpenChange,
  room,
  memberCount,
  onSaved,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  room: { id: string; name: string; maxMembers: number }
  memberCount: number
  onSaved: () => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="gap-0 p-0 sm:max-w-[440px]">
        {open && (
          <SettingsForm
            room={room}
            memberCount={memberCount}
            onSaved={() => {
              onSaved()
              onOpenChange(false)
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

function SettingsForm({
  room,
  memberCount,
  onSaved,
}: {
  room: { id: string; name: string; maxMembers: number }
  memberCount: number
  onSaved: () => void
}) {
  const id = useId()
  const [name, setName] = useState(room.name)
  const [capacity, setCapacity] = useState(room.maxMembers)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    const trimmed = name.trim()
    if (trimmed.length < 1 || trimmed.length > 40) {
      setError('방 이름은 1~40자로 정해 주세요.')
      return
    }
    setPending(true)
    setError(null)
    const message = await updateRoom(room.id, { name: trimmed, maxMembers: capacity })
    setPending(false)
    if (message) setError(message)
    else onSaved()
  }

  return (
    <form onSubmit={onSubmit}>
      <DialogHeader className="border-b border-line px-5 py-4">
        <DialogTitle className="text-[17px] font-bold text-ink">방 설정</DialogTitle>
        <DialogDescription className="text-[14px] text-ink-muted">
          바꾼 이름과 정원은 모든 멤버에게 보여요.
        </DialogDescription>
      </DialogHeader>
      <div className="flex flex-col gap-5 px-5 py-5">
        <div className="flex flex-col gap-2">
          <div className="flex items-baseline justify-between">
            <Label htmlFor={`${id}-name`} className="text-[14px] font-semibold text-ink">
              방 이름
            </Label>
            <span className="tabular text-[13px] text-ink-muted">{name.trim().length}/40</span>
          </div>
          <Input
            id={`${id}-name`}
            value={name}
            onChange={(e) => {
              setName(e.target.value)
              setError(null)
            }}
            maxLength={40}
            required
            className="h-11 bg-surface text-[15px]"
          />
        </div>
        <CapacityPicker
          value={capacity}
          onChange={setCapacity}
          min={Math.max(2, memberCount)}
          hint={`지금 ${memberCount}명이 있어서 ${Math.max(2, memberCount)}명보다 적게 줄일 수 없어요.`}
        />
        {error && (
          <p
            role="alert"
            className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-[14px] text-destructive"
          >
            {error}
          </p>
        )}
      </div>
      <DialogFooter className="mx-0 mb-0 border-t border-line bg-wine-50/60 px-5 py-4">
        <Button type="submit" size="lg" className="h-10 px-5" disabled={pending}>
          {pending && <Loader2 className="animate-spin" aria-hidden />}
          저장
        </Button>
      </DialogFooter>
    </form>
  )
}
