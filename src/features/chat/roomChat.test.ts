import { describe, expect, it } from 'vitest'
import { mergeRoomMessages, type RoomMessageRow } from './roomChat'

const roomA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const roomB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'

function message(id: number, roomId: string, body: string): RoomMessageRow {
  return {
    id,
    room_id: roomId,
    user_id: null,
    nickname: '테스트',
    body,
    created_at: '2026-12-23T00:00:00Z',
  }
}

describe('방별 채팅 상태 격리', () => {
  it('이전 방의 메시지를 새 방 조회 결과에 합치지 않는다', () => {
    const result = mergeRoomMessages(roomB, [message(1, roomA, 'A만')], [message(2, roomB, 'B만')])
    expect(result.map((row) => row.body)).toEqual(['B만'])
  })

  it('이전 방이나 다른 방의 실시간 이벤트를 버린다', () => {
    const result = mergeRoomMessages(
      roomB,
      [message(2, roomB, 'B만')],
      [message(3, roomA, 'A 이벤트'), message(4, roomB, 'B 이벤트')],
    )
    expect(result.map((row) => row.body)).toEqual(['B만', 'B 이벤트'])
  })

  it('같은 방의 중복 메시지는 한 번만 남긴다', () => {
    const result = mergeRoomMessages(
      roomB,
      [message(2, roomB, '원본')],
      [message(2, roomB, '갱신')],
    )
    expect(result.map((row) => row.body)).toEqual(['갱신'])
  })
})
