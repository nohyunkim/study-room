import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ArrowDown, Loader2, MessageSquare, RotateCw, SendHorizontal } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { formatClock, formatDay, kstDateKey } from '@/lib/format'
import { cn } from '@/lib/utils'
import { MESSAGE_MAX, type RoomMessageRow } from '../roomChat'

/** 같은 사람이 이 시간 안에 이어 보낸 메시지는 이름·시각을 한 번만 보여준다 */
const GROUP_GAP_MS = 5 * 60_000

type Group = {
  key: string
  userId: string | null
  name: string
  mine: boolean
  at: number
  day: string | null
  messages: RoomMessageRow[]
}

/**
 * 방 채팅. 최근 메시지를 날짜·보낸 사람별로 묶어 보여주고, 아래 입력창으로 보낸다.
 * 맨 아래를 보고 있으면 새 메시지를 따라 내려가고, 위를 읽는 중이면 "새 메시지" 버튼만 띄운다.
 */
export function RoomChat({
  messages,
  status,
  meId,
  names,
  now,
  onSend,
  onRetry,
}: {
  messages: RoomMessageRow[]
  status: 'loading' | 'ready' | 'error'
  meId: string
  /** 지금 멤버의 닉네임 (바꾼 닉네임을 반영). 없으면 보낼 때 저장한 닉네임을 쓴다 */
  names: Record<string, string>
  now: number
  /** 성공하면 null, 실패하면 보여줄 문장 */
  onSend: (body: string) => Promise<string | null>
  onRetry: () => void
}) {
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [atBottom, setAtBottom] = useState(true)
  const [seenId, setSeenId] = useState(0)
  const listRef = useRef<HTMLOListElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const lastId = messages.at(-1)?.id ?? 0
  const unread = atBottom ? 0 : messages.filter((m) => m.id > seenId && m.user_id !== meId).length

  function scrollToBottom(smooth = false) {
    const el = listRef.current
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' })
  }

  // 맨 아래를 보고 있었으면 새 메시지를 따라 내려간다 (스크롤 이벤트가 읽은 위치를 갱신한다).
  // 새 메시지가 올 때만 움직이도록, 위치는 렌더와 상관없는 ref로 읽는다.
  const atBottomRef = useRef(true)
  useEffect(() => {
    const el = listRef.current
    if (el && atBottomRef.current) el.scrollTop = el.scrollHeight
  }, [lastId])

  function onScroll() {
    const el = listRef.current
    if (!el) return
    const bottom = el.scrollHeight - el.scrollTop - el.clientHeight < 48
    // 맨 아래에 있거나 막 위로 올라가는 순간까지 온 메시지는 읽은 것으로 본다.
    if (bottom || atBottomRef.current) setSeenId(lastId)
    atBottomRef.current = bottom
    setAtBottom(bottom)
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    const body = draft.trim()
    if (!body || sending) return
    setSending(true)
    setError(null)
    const failed = await onSend(body)
    setSending(false)
    if (failed) {
      setError(failed)
      return
    }
    setDraft('')
    atBottomRef.current = true
    setAtBottom(true)
    requestAnimationFrame(() => scrollToBottom())
    inputRef.current?.focus()
  }

  const groups = groupMessages(messages, meId, names, now)
  const length = draft.trim().length

  return (
    <section
      aria-labelledby="chat-title"
      className="order-3 flex h-[min(440px,62dvh)] min-h-[280px] min-w-0 flex-col rounded-xl border border-line bg-surface lg:order-none lg:col-start-2 lg:row-start-3"
    >
      <header className="flex items-baseline justify-between gap-3 border-b border-line px-5 py-3">
        <h2 id="chat-title" className="text-[15px] font-semibold text-ink">
          채팅
        </h2>
        <p className="text-[13px] text-ink-muted">이 방 멤버만 볼 수 있어요</p>
      </header>

      <div className="relative min-h-0 flex-1">
        {status === 'loading' && messages.length === 0 ? (
          <div className="flex h-full flex-col justify-end gap-2 px-5 py-4" aria-busy>
            <div className="h-9 w-2/5 animate-pulse rounded-2xl bg-wine-50" />
            <div className="h-9 w-3/5 animate-pulse rounded-2xl bg-wine-50" />
            <div className="h-9 w-1/3 self-end animate-pulse rounded-2xl bg-wine-100" />
          </div>
        ) : status === 'error' && messages.length === 0 ? (
          <div
            className="flex h-full flex-col items-center justify-center px-5 text-center"
            role="alert"
          >
            <p className="text-[15px] font-semibold text-ink">메시지를 불러오지 못했어요</p>
            <Button variant="outline" size="lg" className="mt-3 h-9 px-3" onClick={onRetry}>
              <RotateCw />
              다시 불러오기
            </Button>
          </div>
        ) : messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center px-5 text-center">
            <MessageSquare className="size-7 text-wine-600" aria-hidden />
            <p className="mt-2 text-[15px] font-semibold text-ink">아직 대화가 없어요</p>
            <p className="mt-1 max-w-[30ch] text-[13px] text-ink-muted">
              오늘 목표나 짧은 응원 한마디로 시작해 보세요.
            </p>
          </div>
        ) : (
          <ol
            ref={listRef}
            onScroll={onScroll}
            role="log"
            aria-label="채팅 메시지"
            aria-live="polite"
            className="flex h-full flex-col gap-3 overflow-y-auto overscroll-contain px-4 py-4 sm:px-5"
          >
            {groups.map((g) => (
              <li key={g.key} className="flex flex-col">
                {g.day && (
                  <p className="tabular mb-3 self-center rounded-full bg-secondary px-3 py-0.5 text-[12px] text-ink-muted">
                    {g.day}
                  </p>
                )}
                <div className={cn('flex flex-col gap-1', g.mine ? 'items-end' : 'items-start')}>
                  <p className="tabular flex items-baseline gap-2 px-1 text-[12px] text-ink-muted">
                    {!g.mine && (
                      <span className="min-w-0 font-semibold [overflow-wrap:anywhere] text-ink">
                        {g.name}
                      </span>
                    )}
                    <time dateTime={new Date(g.at).toISOString()}>{formatClock(g.at)}</time>
                  </p>
                  {g.messages.map((m) => (
                    <p
                      key={m.id}
                      className={cn(
                        'max-w-[85%] rounded-2xl px-3.5 py-2 text-[15px] leading-snug whitespace-pre-wrap [overflow-wrap:anywhere]',
                        g.mine ? 'bg-wine-700 text-white' : 'bg-wine-50 text-ink',
                      )}
                    >
                      {g.mine && <span className="sr-only">나: </span>}
                      {m.body}
                    </p>
                  ))}
                </div>
              </li>
            ))}
          </ol>
        )}

        {unread > 0 && (
          <button
            type="button"
            onClick={() => scrollToBottom(true)}
            className="tabular absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-full bg-wine-900 px-3 py-1.5 text-[13px] font-semibold text-white shadow-[0_4px_12px_rgb(0_0_0/0.16)]"
          >
            <ArrowDown className="size-3.5" aria-hidden />새 메시지 {unread}개
          </button>
        )}
      </div>

      <form
        onSubmit={submit}
        className="border-t border-line px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5"
      >
        <div className="flex gap-2">
          <Input
            ref={inputRef}
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value)
              if (error) setError(null)
            }}
            maxLength={MESSAGE_MAX}
            placeholder="메시지 보내기"
            aria-label="메시지"
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? 'chat-error' : undefined}
            autoComplete="off"
            enterKeyHint="send"
            className="h-11 min-w-0"
          />
          <Button type="submit" size="lg" className="min-h-11 px-3.5" disabled={!length || sending}>
            {sending ? <Loader2 className="animate-spin" aria-hidden /> : <SendHorizontal />}
            <span className="sr-only sm:not-sr-only">보내기</span>
          </Button>
        </div>
        {error ? (
          <p id="chat-error" role="alert" className="mt-1.5 text-[13px] text-destructive">
            {error}
          </p>
        ) : (
          length > MESSAGE_MAX - 50 && (
            <p className="tabular mt-1.5 text-right text-[12px] text-ink-muted">
              {length}/{MESSAGE_MAX}
            </p>
          )
        )}
      </form>
    </section>
  )
}

function groupMessages(
  messages: RoomMessageRow[],
  meId: string,
  names: Record<string, string>,
  now: number,
): Group[] {
  const groups: Group[] = []
  let lastDay: string | null = null
  for (const m of messages) {
    const at = Date.parse(m.created_at)
    const dayKey = kstDateKey(at)
    const newDay = dayKey !== lastDay
    lastDay = dayKey
    const last = groups.at(-1)
    const lastAt = last ? Date.parse(last.messages.at(-1)!.created_at) : 0
    if (last && !newDay && last.userId === m.user_id && at - lastAt < GROUP_GAP_MS) {
      last.messages.push(m)
      continue
    }
    groups.push({
      key: String(m.id),
      userId: m.user_id,
      name: (m.user_id && names[m.user_id]) || m.nickname,
      mine: m.user_id === meId,
      at,
      day: newDay ? formatDay(at, now) : null,
      messages: [m],
    })
  }
  return groups
}
