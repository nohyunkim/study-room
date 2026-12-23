import { describe, expect, it } from 'vitest'
import { AiError, generateQuiz, isAiConfigured, MAX_AI_RESPONSE_BYTES } from './ai'

const makeEnv = (overrides: Record<string, string | undefined> = {}) => {
  const base: Record<string, string | undefined> = {
    AI_PROVIDER: 'gemini',
    AI_MODEL: 'gemini-test-model',
    AI_API_KEY: 'stub-secret-key-do-not-leak',
    AI_BASE_URL: 'http://127.0.0.1:41234/v1beta',
    AI_TIMEOUT_MS: '500',
    ...overrides,
  }
  return (key: string) => base[key]
}

describe('AI 제공사 설정 검증 (ai.ts)', () => {
  it('필수 환경변수가 있으면 설정 완료로 판단한다', () => {
    expect(isAiConfigured(makeEnv())).toBe(true)
  })

  it('AI_API_KEY가 없으면 config 오류를 던진다', async () => {
    expect(isAiConfigured(makeEnv({ AI_API_KEY: '' }))).toBe(false)
    await expect(generateQuiz('test', { env: makeEnv({ AI_API_KEY: '' }) })).rejects.toMatchObject({
      kind: 'config',
    })
  })

  it('비허용 HTTP 원격 AI_BASE_URL은 차단한다', () => {
    expect(isAiConfigured(makeEnv({ AI_BASE_URL: 'http://evil.example.com/v1beta' }))).toBe(false)
  })

  it('로컬 루프백 및 HTTPS AI_BASE_URL은 허용한다', () => {
    expect(
      isAiConfigured(makeEnv({ AI_BASE_URL: 'http://host.docker.internal:9999/v1beta' })),
    ).toBe(true)
    expect(
      isAiConfigured(makeEnv({ AI_BASE_URL: 'https://generativelanguage.googleapis.com/v1beta' })),
    ).toBe(true)
  })
})

describe('Gemini 어댑터 응답·오류·보안 처리 (테스트 대역)', () => {
  it('정상 Gemini 응답에서 텍스트와 모델명을 추출한다', async () => {
    const fetchMock: typeof fetch = async (input, init) => {
      expect(String(input)).toBe(
        'http://127.0.0.1:41234/v1beta/models/gemini-test-model:generateContent',
      )
      const headers = (init?.headers ?? {}) as Record<string, string>
      expect(headers['x-goog-api-key']).toBe('stub-secret-key-do-not-leak')
      return new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: '{"questions":[]}' }] } }],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      )
    }
    const res = await generateQuiz('prompt', { env: makeEnv(), fetch: fetchMock })
    expect(res).toEqual({ text: '{"questions":[]}', model: 'gemini-test-model' })
  })

  it('HTTP 429는 rate_limited로 분류한다', async () => {
    const fetchMock: typeof fetch = async () => new Response('quota exceeded', { status: 429 })
    await expect(
      generateQuiz('prompt', { env: makeEnv(), fetch: fetchMock }),
    ).rejects.toMatchObject({
      kind: 'rate_limited',
    })
  })

  it.each([500, 503])(
    'HTTP %i는 upstream으로 분류하고 API 키를 노출하지 않는다',
    async (status) => {
      const fetchMock: typeof fetch = async () => new Response('backend failure', { status })
      try {
        await generateQuiz('prompt', { env: makeEnv(), fetch: fetchMock })
        expect.unreachable()
      } catch (e) {
        expect(e).toBeInstanceOf(AiError)
        expect((e as AiError).kind).toBe('upstream')
        expect((e as AiError).message).not.toContain('stub-secret-key-do-not-leak')
      }
    },
  )

  it('빈 응답 또는 안전 필터 차단은 empty로 분류한다', async () => {
    const fetchMock: typeof fetch = async () =>
      new Response(JSON.stringify({ promptFeedback: { blockReason: 'SAFETY' } }), { status: 200 })
    await expect(
      generateQuiz('prompt', { env: makeEnv(), fetch: fetchMock }),
    ).rejects.toMatchObject({
      kind: 'empty',
    })
  })

  it('타임아웃은 upstream 시간 초과로 분류한다', async () => {
    const fetchMock: typeof fetch = async () => {
      throw new DOMException('timed out', 'TimeoutError')
    }
    await expect(
      generateQuiz('prompt', { env: makeEnv(), fetch: fetchMock }),
    ).rejects.toMatchObject({
      kind: 'upstream',
      message: 'Gemini 응답 시간 초과',
    })
  })

  it('네트워크 단절은 upstream 연결 실패로 분류한다', async () => {
    const fetchMock: typeof fetch = async () => {
      throw new TypeError('fetch failed')
    }
    await expect(
      generateQuiz('prompt', { env: makeEnv(), fetch: fetchMock }),
    ).rejects.toMatchObject({
      kind: 'upstream',
      message: 'Gemini에 연결하지 못함',
    })
  })

  it('과도하게 큰 응답 본문은 파싱 전에 거부한다', async () => {
    const fetchMock: typeof fetch = async () =>
      new Response('a'.repeat(MAX_AI_RESPONSE_BYTES + 10), { status: 200 })
    await expect(
      generateQuiz('prompt', { env: makeEnv(), fetch: fetchMock }),
    ).rejects.toMatchObject({
      kind: 'upstream',
    })
  })
})
