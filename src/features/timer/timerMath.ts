/**
 * 공유 타이머 계산 (순수 함수).
 *
 * 서버는 상태가 바뀔 때만 started_at(서버 now())과 elapsed_before_sec을 기록한다.
 * 화면은 그 값과 "서버 기준 현재 시각"으로 남은 시간을 직접 계산한다.
 *   running: 남은 시간 = duration - elapsed_before - (serverNow - started_at)
 *   paused/idle: 남은 시간 = duration - elapsed_before
 * serverNow = Date.now() + offset. offset은 입장할 때 server_now()를 한 번 불러 구한다.
 */

export type TimerStatus = 'idle' | 'running' | 'paused'
export type TimerPhase = 'focus' | 'break'

export type TimerState = {
  status: TimerStatus
  phase: TimerPhase
  round: number
  durationSec: number
  elapsedBeforeSec: number
  /** 마지막으로 시작·재개한 서버 시각(ms). running일 때만 값이 있다. */
  startedAtMs: number | null
  focusSec: number
  breakSec: number
}

/** room_timers 행 (src/types/database.ts의 Row와 같은 모양) */
export type TimerRow = {
  status: string
  phase: string
  round: number
  duration_sec: number
  elapsed_before_sec: number
  started_at: string | null
  focus_sec: number
  break_sec: number
}

export function timerFromRow(row: TimerRow): TimerState {
  const startedAtMs = row.started_at ? Date.parse(row.started_at) : null
  const status: TimerStatus =
    row.status === 'running' || row.status === 'paused' ? row.status : 'idle'
  return {
    // started_at이 없으면 running이라도 시간이 흐를 기준이 없으니 멈춘 것으로 본다
    status: status === 'running' && startedAtMs === null ? 'paused' : status,
    phase: row.phase === 'break' ? 'break' : 'focus',
    round: row.round,
    durationSec: row.duration_sec,
    elapsedBeforeSec: row.elapsed_before_sec,
    startedAtMs,
    focusSec: row.focus_sec,
    breakSec: row.break_sec,
  }
}

/**
 * 서버 시계와 내 시계의 차이(ms). serverNow = Date.now() + offset.
 * 요청이 오가는 동안의 지연은 반씩 나눠 가졌다고 보고, 서버 시각을 요청 중간 시점에 맞춘다.
 */
export function clockOffset(serverNowMs: number, sentAtMs: number, receivedAtMs: number): number {
  return serverNowMs - (sentAtMs + receivedAtMs) / 2
}

/** 이번 페이즈에서 흐른 시간(ms). 0 ~ duration 사이로 자른다. */
export function elapsedMs(t: TimerState, serverNowMs: number): number {
  let ms = t.elapsedBeforeSec * 1000
  if (t.status === 'running' && t.startedAtMs !== null) {
    // 시계 오차가 남아 시작 시각이 미래로 보여도 시간을 되돌리지 않는다
    ms += Math.max(0, serverNowMs - t.startedAtMs)
  }
  return clamp(ms, 0, t.durationSec * 1000)
}

/** 남은 시간(ms). 0 아래로 내려가지 않는다. */
export function remainingMs(t: TimerState, serverNowMs: number): number {
  return t.durationSec * 1000 - elapsedMs(t, serverNowMs)
}

/** 이번 페이즈 진행 비율 0~1 */
export function progress(t: TimerState, serverNowMs: number): number {
  if (t.durationSec <= 0) return 1
  return elapsedMs(t, serverNowMs) / (t.durationSec * 1000)
}

/** 시간이 다 됐는지. 다음 페이즈로 넘기는 건 방장이 버튼으로 한다. */
export function isFinished(t: TimerState, serverNowMs: number): boolean {
  return remainingMs(t, serverNowMs) === 0
}

export function nextPhase(phase: TimerPhase): TimerPhase {
  return phase === 'focus' ? 'break' : 'focus'
}

/**
 * 남은 시간을 "MM:SS"로 (한 시간 이상이면 "H:MM:SS").
 * 초는 올림한다: 0.2초 남았을 때 00:00이 아니라 00:01로 보여야 끝나는 순간과 0이 맞는다.
 */
export function formatRemaining(ms: number): string {
  const total = Math.ceil(Math.max(0, ms) / 1000)
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const mmss = `${pad(m)}:${pad(s)}`
  return h > 0 ? `${h}:${mmss}` : mmss
}

function pad(n: number) {
  return String(n).padStart(2, '0')
}

function clamp(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, n))
}

/**
 * 타이머가 정해 주는 참여 상태.
 * key는 "타이머 단계"를 나타낸다: 시작 전이면 'idle', 그 밖에는 페이즈와 회차.
 * 화면은 key가 바뀌는 순간에만 내 상태를 status로 맞춘다. 그래서 일시정지·재개나 시간이 다 된 것으로는
 * 바뀌지 않고, 그 사이 직접 고른 상태는 다음 단계까지 유지된다.
 */
export function timerPresence(t: TimerState): { key: string; status: TimerPhase | null } {
  if (t.status === 'idle') return { key: 'idle', status: null }
  return { key: `${t.phase}:${t.round}`, status: t.phase }
}
