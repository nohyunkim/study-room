// AI가 돌려준 퀴즈 응답을 검사하고 다듬는다. 제공사와 상관없는 순수 함수라 Vitest로 테스트한다.
// 모양: [{ question, choices[4], answer_index, explanation }]
// 모델이 코드블록(```json)으로 감싸거나 { questions: [...] }로 감싸 보내도 받아 준다.

export const QUIZ_QUESTION_COUNT = 5
export const QUIZ_MAX_QUESTIONS = 10
export const QUIZ_MAX_RAW_CHARS = 32_000
const CHOICE_COUNT = 4
const MAX = { question: 300, choice: 200, explanation: 500 } as const

export type QuizQuestion = {
  question: string
  choices: [string, string, string, string]
  answer_index: 0 | 1 | 2 | 3
  explanation: string
}

export type ParseResult = { ok: true; questions: QuizQuestion[] } | { ok: false; error: string }

/** 모델에 넘기는 JSON 스키마 (구조화 출력). 검사는 아래 parseQuizResponse가 다시 한다. */
export const QUIZ_JSON_SCHEMA = {
  type: 'object',
  properties: {
    questions: {
      type: 'array',
      minItems: 1,
      maxItems: QUIZ_MAX_QUESTIONS,
      items: {
        type: 'object',
        properties: {
          question: { type: 'string' },
          choices: {
            type: 'array',
            items: { type: 'string' },
            minItems: CHOICE_COUNT,
            maxItems: CHOICE_COUNT,
          },
          answer_index: { type: 'integer', minimum: 0, maximum: CHOICE_COUNT - 1 },
          explanation: { type: 'string' },
        },
        required: ['question', 'choices', 'answer_index', 'explanation'],
      },
    },
  },
  required: ['questions'],
} as const

/** 응답 문자열 → 검사를 통과한 문제 목록. 실패하면 이유를 돌려준다 (재시도·로그용). */
export function parseQuizResponse(raw: string): ParseResult {
  if (raw.length > QUIZ_MAX_RAW_CHARS) {
    return { ok: false, error: '응답이 너무 김' }
  }
  if (!raw.trim()) {
    return { ok: false, error: '빈 응답' }
  }
  let data: unknown
  try {
    data = JSON.parse(stripCodeFence(raw))
  } catch {
    return { ok: false, error: 'JSON이 아님' }
  }

  const list = Array.isArray(data) ? data : isRecord(data) ? data.questions : undefined
  if (!Array.isArray(list)) return { ok: false, error: '문제 목록이 없음' }
  if (list.length < 1 || list.length > QUIZ_MAX_QUESTIONS) {
    return { ok: false, error: `문제 수가 1~${QUIZ_MAX_QUESTIONS}개가 아님 (${list.length})` }
  }

  const questions: QuizQuestion[] = []
  for (const [i, item] of list.entries()) {
    const checked = checkQuestion(item)
    if (typeof checked === 'string') return { ok: false, error: `${i + 1}번: ${checked}` }
    questions.push(checked)
  }
  return { ok: true, questions }
}

function checkQuestion(item: unknown): QuizQuestion | string {
  if (!isRecord(item)) return '객체가 아님'

  const question = text(item.question, MAX.question)
  if (!question) return 'question이 비었거나 너무 김'

  if (!Array.isArray(item.choices) || item.choices.length !== CHOICE_COUNT) {
    return `choices가 ${CHOICE_COUNT}개가 아님`
  }
  const choices = item.choices.map((c) => text(c, MAX.choice))
  if (choices.some((c) => !c)) return 'choices에 빈 값이나 너무 긴 값이 있음'
  if (new Set(choices).size !== CHOICE_COUNT) return 'choices가 겹침'

  const answer = item.answer_index
  if (
    typeof answer !== 'number' ||
    !Number.isInteger(answer) ||
    answer < 0 ||
    answer >= CHOICE_COUNT
  ) {
    return 'answer_index가 0~3 정수가 아님'
  }

  const explanation = text(item.explanation, MAX.explanation)
  if (!explanation) return 'explanation이 비었거나 너무 김'

  // 정해진 필드만 남긴다 (모델이 덧붙인 값은 저장하지 않는다)
  return {
    question,
    choices: choices as QuizQuestion['choices'],
    answer_index: answer as QuizQuestion['answer_index'],
    explanation,
  }
}

/** ```json … ``` 처럼 감싼 응답에서 안쪽만 꺼낸다 */
function stripCodeFence(raw: string) {
  const trimmed = raw.trim()
  const fenced = /^```[a-zA-Z]*\s*\n?([\s\S]*?)\n?```$/.exec(trimmed)
  return fenced ? fenced[1].trim() : trimmed
}

/** 앞뒤 공백을 정리한 문자열. 비었거나 max자를 넘으면 null */
function text(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null
  const t = value.trim()
  return t.length >= 1 && t.length <= max ? t : null
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}
