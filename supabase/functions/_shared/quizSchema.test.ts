import { describe, expect, it } from 'vitest'
import { parseQuizResponse, QUIZ_MAX_QUESTIONS } from './quizSchema'

const good = {
  question: '행정행위의 하자가 중대하고 명백하면?',
  choices: ['무효', '취소', '철회', '치유'],
  answer_index: 0,
  explanation: '중대명백설에 따라 무효가 된다.',
}

const parse = (v: unknown) => parseQuizResponse(typeof v === 'string' ? v : JSON.stringify(v))

describe('parseQuizResponse: 정상 응답', () => {
  it('{ questions: [...] } 모양을 받는다', () => {
    const r = parse({ questions: [good, good] })
    expect(r.ok && r.questions.length).toBe(2)
  })

  it('배열만 와도 받는다', () => {
    expect(parse([good]).ok).toBe(true)
  })

  it('```json 코드블록으로 감싼 응답을 받는다', () => {
    const r = parse('```json\n' + JSON.stringify({ questions: [good] }) + '\n```')
    expect(r).toEqual({ ok: true, questions: [good] })
  })

  it('언어 표시 없는 코드블록과 앞뒤 공백도 받는다', () => {
    expect(parse('\n  ```\n' + JSON.stringify([good]) + '\n```  \n').ok).toBe(true)
  })

  it('앞뒤 공백을 정리하고 정해진 필드만 남긴다', () => {
    const r = parse([
      { ...good, question: '  질문  ', choices: [' 가', '나 ', '다', '라'], extra: '버림' },
    ])
    expect(r).toEqual({
      ok: true,
      questions: [{ ...good, question: '질문', choices: ['가', '나', '다', '라'] }],
    })
  })
})

describe('parseQuizResponse: 거부', () => {
  const rejects = (v: unknown, reason: string) => {
    const r = parse(v)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error).toContain(reason)
  }

  it('JSON이 아니면 거부', () => rejects('퀴즈를 만들 수 없습니다.', 'JSON'))
  it('문제 목록이 없으면 거부', () => rejects({ items: [good] }, '목록'))
  it('빈 목록 거부', () => rejects({ questions: [] }, '문제 수'))
  it('너무 많은 문제 거부', () =>
    rejects({ questions: Array(QUIZ_MAX_QUESTIONS + 1).fill(good) }, '문제 수'))

  it('필드가 빠지면 몇 번 문제인지 알려준다', () => {
    const { explanation: _omit, ...noExplanation } = good
    void _omit
    rejects([good, noExplanation], '2번: explanation')
  })

  it('빈 질문 거부', () => rejects([{ ...good, question: '   ' }], 'question'))
  it('보기가 4개가 아니면 거부', () => rejects([{ ...good, choices: ['a', 'b', 'c'] }], 'choices'))
  it('빈 보기 거부', () => rejects([{ ...good, choices: ['a', 'b', 'c', ''] }], 'choices'))
  it('겹치는 보기 거부', () => rejects([{ ...good, choices: ['a', 'b', 'a', 'c'] }], '겹침'))
  it('보기가 문자열이 아니면 거부', () => rejects([{ ...good, choices: [1, 2, 3, 4] }], 'choices'))
  it('정답 번호가 범위를 벗어나면 거부', () =>
    rejects([{ ...good, answer_index: 4 }], 'answer_index'))
  it('정답 번호가 정수가 아니면 거부', () =>
    rejects([{ ...good, answer_index: 1.5 }], 'answer_index'))
  it('정답 번호가 문자열이면 거부', () => rejects([{ ...good, answer_index: '0' }], 'answer_index'))
  it('너무 긴 해설 거부', () => rejects([{ ...good, explanation: 'a'.repeat(501) }], 'explanation'))
  it('빈 응답 거부', () => rejects('   ', '빈 응답'))
  it('과도하게 긴 원본 응답 거부', () => rejects('x'.repeat(32_001), '너무 김'))
})
