import { useId, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { DoorOpen, Loader2 } from 'lucide-react'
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
import { cn } from '@/lib/utils'
import { roomErrorMessage } from '../roomErrors'
import { InviteCodeBox } from './InviteCodeBox'

const CAPACITIES = [2, 3, 4, 5, 6, 7, 8] as const

type Created = { id: string; name: string; inviteCode: string }

/** 방 만들기. 만든 뒤에는 초대 코드를 바로 보여줘서 친구에게 보낼 수 있게 한다. */
export function CreateRoomDialog({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** 방이 만들어졌을 때 (목록 새로고침용) */
  onCreated: () => void
}) {
  const [created, setCreated] = useState<Created | null>(null)

  function handleOpenChange(next: boolean) {
    onOpenChange(next)
    if (!next) setCreated(null)
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="gap-0 p-0 sm:max-w-[440px]">
        {created ? (
          <CreatedStep room={created} onClose={() => handleOpenChange(false)} />
        ) : (
          <CreateForm
            onCreated={(room) => {
              setCreated(room)
              onCreated()
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

function CreateForm({ onCreated }: { onCreated: (room: Created) => void }) {
  const id = useId()
  const [name, setName] = useState('')
  const [capacity, setCapacity] = useState<number>(8)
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
    const { data, error: rpcError } = await supabase.rpc('create_room', {
      p_name: trimmed,
      p_max_members: capacity,
    })
    setPending(false)
    if (rpcError || !data) {
      setError(roomErrorMessage(rpcError))
      return
    }
    onCreated({ id: data.id, name: data.name, inviteCode: data.invite_code })
  }

  return (
    <form onSubmit={onSubmit}>
      <DialogHeader className="border-b border-line px-5 py-4">
        <DialogTitle className="text-[17px] font-bold text-ink">방 만들기</DialogTitle>
        <DialogDescription className="text-[14px] text-ink-muted">
          만든 사람이 방장이 되고, 초대 코드로 친구를 불러요.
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
            placeholder="예: 국가직 9급 아침반"
            maxLength={40}
            required
            autoFocus
            className="h-11 bg-surface text-[15px]"
          />
        </div>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-[14px] font-semibold text-ink">정원</legend>
          <div className="grid grid-cols-7 gap-1.5">
            {CAPACITIES.map((n) => (
              <label
                key={n}
                className={cn(
                  'tabular grid h-10 cursor-pointer place-items-center rounded-lg border text-[15px] font-semibold transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-wine-600',
                  capacity === n
                    ? 'border-wine-700 bg-wine-700 text-white'
                    : 'border-line-strong bg-surface text-ink hover:bg-wine-50',
                )}
              >
                <input
                  type="radio"
                  name="capacity"
                  value={n}
                  checked={capacity === n}
                  onChange={() => setCapacity(n)}
                  className="sr-only"
                />
                {n}
              </label>
            ))}
          </div>
          <p className="text-[13px] text-ink-muted">
            방장을 포함한 인원이에요. 나중에 바꿀 수 있어요.
          </p>
        </fieldset>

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
          만들기
        </Button>
      </DialogFooter>
    </form>
  )
}

function CreatedStep({ room, onClose }: { room: Created; onClose: () => void }) {
  const navigate = useNavigate()
  return (
    <>
      <DialogHeader className="border-b border-line px-5 py-4">
        <DialogTitle className="text-[17px] font-bold text-ink">방을 만들었어요</DialogTitle>
        <DialogDescription className="text-[14px] text-ink-muted">
          아래 코드를 친구에게 보내면 「{room.name}」에 들어올 수 있어요.
        </DialogDescription>
      </DialogHeader>
      <div className="px-5 py-6">
        <InviteCodeBox code={room.inviteCode} />
        <p className="mt-3 text-[13px] text-ink-muted">
          코드는 방 화면에서 언제든 다시 볼 수 있고, 방장은 새로 만들 수도 있어요.
        </p>
      </div>
      <DialogFooter className="mx-0 mb-0 border-t border-line bg-wine-50/60 px-5 py-4">
        <Button variant="outline" size="lg" className="h-10 px-4" onClick={onClose}>
          닫기
        </Button>
        <Button
          size="lg"
          className="h-10 px-5"
          onClick={() => {
            onClose()
            navigate(`/rooms/${room.id}`)
          }}
        >
          <DoorOpen />
          방에 들어가기
        </Button>
      </DialogFooter>
    </>
  )
}
