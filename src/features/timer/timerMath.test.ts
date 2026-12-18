import { describe, expect, it } from 'vitest'
import {
  clockOffset,
  elapsedMs,
  formatRemaining,
  isFinished,
  nextPhase,
  progress,
  remainingMs,
  timerFromRow,
  timerPresence,
  type TimerState,
} from './timerMath'

const T0 = Date.parse('2026-12-19T09:00:00Z')
const SEC = 1000

function timer(over: Partial<TimerState> = {}): TimerState {
  return {
    status: 'idle',
    phase: 'focus',
    round: 1,
    durationSec: 1500,
    elapsedBeforeSec: 0,
    startedAtMs: null,
    focusSec: 1500,
    breakSec: 300,
    ...over,
  }
}

describe('remainingMs', () => {
  it('idle이면 전체 길이가 남는다', () => {
    expect(remainingMs(timer(), T0 + 999 * SEC)).toBe(1500 * SEC)
  })

  it('running이면 started_at부터 흐른 시간을 뺀다', () => {
    const t = timer({ status: 'running', startedAtMs: T0 })
    expect(remainingMs(t, T0 + 90 * SEC)).toBe(1410 * SEC)
  })

  it('running이면 일시정지 전 누계도 함께 뺀다', () => {
    const t = timer({ status: 'running', startedAtMs: T0, elapsedBeforeSec: 600 })
    expect(remainingMs(t, T0 + 60 * SEC)).toBe(840 * SEC)
  })

  it('paused면 시간이 흘러도 누계만 뺀 값에 머문다', () => {
    const t = timer({ status: 'paused', elapsedBeforeSec: 600 })
    expect(remainingMs(t, T0)).toBe(900 * SEC)
    expect(remainingMs(t, T0 + 3600 * SEC)).toBe(900 * SEC)
  })

  it('0 아래로 내려가지 않는다', () => {
    const t = timer({ status: 'running', startedAtMs: T0 })
    expect(remainingMs(t, T0 + 2000 * SEC)).toBe(0)
    expect(isFinished(t, T0 + 2000 * SEC)).toBe(true)
    expect(isFinished(t, T0 + 1499 * SEC)).toBe(false)
  })

  it('누계가 길이를 넘어도 0으로 자른다', () => {
    expect(remainingMs(timer({ status: 'paused', elapsedBeforeSec: 9999 }), T0)).toBe(0)
  })

  it('시작 시각이 미래로 보여도(시계 오차) 전체 길이를 넘지 않는다', () => {
    const t = timer({ status: 'running', startedAtMs: T0 + 5 * SEC })
    expect(remainingMs(t, T0)).toBe(1500 * SEC)
  })
})

describe('elapsedMs', () => {
  it('재개한 뒤에는 누계에 이어서 흐른다', () => {
    const t = timer({ status: 'running', startedAtMs: T0, elapsedBeforeSec: 90 })
    expect(elapsedMs(t, T0 + 10 * SEC)).toBe(100 * SEC)
  })
})

describe('progress', () => {
  it('지난 비율을 0~1로 돌려준다', () => {
    const t = timer({ status: 'running', startedAtMs: T0 })
    expect(progress(t, T0)).toBe(0)
    expect(progress(t, T0 + 375 * SEC)).toBe(0.25)
    expect(progress(t, T0 + 9999 * SEC)).toBe(1)
  })
})

describe('시계 오차 보정', () => {
  it('요청 왕복의 중간 시점에 서버 시각을 맞춘다', () => {
    // 내 시계가 서버보다 3초 느림, 왕복 200ms
    const sent = T0 - 3 * SEC
    const received = sent + 200
    const server = T0 + 100
    expect(clockOffset(server, sent, received)).toBe(3 * SEC)
  })

  it('보정한 시각으로 계산하면 내 시계가 틀려도 모두 같은 값을 본다', () => {
    const t = timer({ status: 'running', startedAtMs: T0 })
    const serverNow = T0 + 60 * SEC
    const slowClock = serverNow - 3 * SEC // 3초 느린 사람
    const fastClock = serverNow + 7 * SEC // 7초 빠른 사람
    expect(remainingMs(t, slowClock + 3 * SEC)).toBe(remainingMs(t, fastClock - 7 * SEC))
    expect(remainingMs(t, slowClock)).not.toBe(remainingMs(t, fastClock))
  })
})

describe('formatRemaining', () => {
  it('MM:SS로 보여준다', () => {
    expect(formatRemaining(1500 * SEC)).toBe('25:00')
    expect(formatRemaining(65 * SEC)).toBe('01:05')
    expect(formatRemaining(0)).toBe('00:00')
  })

  it('초는 올림해서 끝나는 순간에 00:00이 된다', () => {
    expect(formatRemaining(200)).toBe('00:01')
    expect(formatRemaining(59_001)).toBe('01:00')
  })

  it('한 시간 이상은 H:MM:SS', () => {
    expect(formatRemaining(3 * 3600 * SEC)).toBe('3:00:00')
    expect(formatRemaining(3661 * SEC)).toBe('1:01:01')
  })

  it('음수는 00:00', () => {
    expect(formatRemaining(-5000)).toBe('00:00')
  })
})

describe('timerFromRow', () => {
  const row = {
    status: 'running',
    phase: 'break',
    round: 2,
    duration_sec: 600,
    elapsed_before_sec: 30,
    started_at: '2026-12-19T09:00:00+00:00',
    focus_sec: 3000,
    break_sec: 600,
  }

  it('DB 행을 계산용 상태로 바꾼다', () => {
    expect(timerFromRow(row)).toEqual({
      status: 'running',
      phase: 'break',
      round: 2,
      durationSec: 600,
      elapsedBeforeSec: 30,
      startedAtMs: T0,
      focusSec: 3000,
      breakSec: 600,
    })
  })

  it('started_at 없는 running은 멈춘 것으로 본다', () => {
    expect(timerFromRow({ ...row, started_at: null }).status).toBe('paused')
  })
})

describe('nextPhase', () => {
  it('집중 다음은 휴식, 휴식 다음은 집중', () => {
    expect(nextPhase('focus')).toBe('break')
    expect(nextPhase('break')).toBe('focus')
  })
})

describe('timerPresence', () => {
  it('시작 전에는 상태를 정하지 않는다', () => {
    expect(timerPresence(timer())).toEqual({ key: 'idle', status: null })
  })

  it('집중·휴식 페이즈를 그대로 상태로 쓴다', () => {
    expect(timerPresence(timer({ status: 'running', startedAtMs: T0 })).status).toBe('focus')
    expect(
      timerPresence(timer({ status: 'running', startedAtMs: T0, phase: 'break' })).status,
    ).toBe('break')
  })

  it('일시정지·재개로는 단계(key)가 바뀌지 않는다', () => {
    const running = timerPresence(timer({ status: 'running', startedAtMs: T0, round: 2 }))
    const paused = timerPresence(timer({ status: 'paused', elapsedBeforeSec: 60, round: 2 }))
    expect(paused.key).toBe(running.key)
  })

  it('넘기거나 회차가 바뀌면 단계가 바뀐다', () => {
    const focus1 = timerPresence(timer({ status: 'running', startedAtMs: T0 }))
    const break1 = timerPresence(timer({ status: 'running', startedAtMs: T0, phase: 'break' }))
    const focus2 = timerPresence(timer({ status: 'running', startedAtMs: T0, round: 2 }))
    expect(new Set([focus1.key, break1.key, focus2.key]).size).toBe(3)
  })
})
