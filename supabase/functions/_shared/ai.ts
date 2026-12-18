// ★ AI 제공사·모델 분리 지점. 제공사 API와 모델 이름은 이 파일과 환경변수에만 둔다.
//
// 환경변수 (Edge Function 비밀값: 로컬은 supabase/functions/.env, 클라우드는 supabase secrets)
//   AI_PROVIDER  제공사 (지금은 gemini만). 없으면 gemini
//   AI_MODEL     모델 이름. 없으면 제공사별 기본값
//   AI_API_KEY   API 키. 로그나 응답에 절대 남기지 않는다
//
// 제공사를 바꾸려면 PROVIDERS에 어댑터를 하나 더하고 AI_PROVIDER만 바꾼다.

import { QUIZ_JSON_SCHEMA } from './quizSchema.ts'

export type AiErrorKind =
  /** 환경변수가 없거나 잘못됨 (서버 설정 문제) */
  | 'config'
  /** 제공사 쪽 한도 초과 (429) */
  | 'rate_limited'
  /** 제공사 오류·네트워크·시간 초과 */
  | 'upstream'
  /** 응답은 왔지만 글이 없음 (안전 필터 차단 등) */
  | 'empty'

export class AiError extends Error {
  readonly kind: AiErrorKind
  constructor(kind: AiErrorKind, message: string) {
    super(message)
    this.name = 'AiError'
    this.kind = kind
  }
}

type Adapter = (args: { prompt: string; model: string; apiKey: string }) => Promise<string>

const PROVIDERS: Record<string, { defaultModel: string; call: Adapter }> = {
  // 무료 티어 한도는 모델마다 다르고 자주 바뀐다. AI Studio의 Rate limit 화면에서 확인한 뒤 AI_MODEL로 바꾼다.
  gemini: { defaultModel: 'gemini-3.5-flash-lite', call: callGemini },
}

const TIMEOUT_MS = 30_000

/**
 * 퀴즈 JSON을 만들어 달라고 요청하고, 모델이 돌려준 글을 그대로 돌려준다.
 * 검사는 부르는 쪽에서 quizSchema.parseQuizResponse로 한다.
 */
export async function generateQuiz(prompt: string): Promise<{ text: string; model: string }> {
  const name = (Deno.env.get('AI_PROVIDER') || 'gemini').trim().toLowerCase()
  const provider = PROVIDERS[name]
  if (!provider) throw new AiError('config', `지원하지 않는 AI_PROVIDER: ${name}`)
  const apiKey = Deno.env.get('AI_API_KEY')?.trim()
  if (!apiKey) throw new AiError('config', 'AI_API_KEY가 설정되지 않음')
  const model = Deno.env.get('AI_MODEL')?.trim() || provider.defaultModel

  const text = await provider.call({ prompt, model, apiKey })
  return { text, model }
}

// Gemini (generateContent REST) ------------------------------------------------------

async function callGemini({ prompt, model, apiKey }: Parameters<Adapter>[0]): Promise<string> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`
  let res: Response
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: {
          responseMimeType: 'application/json',
          responseJsonSchema: QUIZ_JSON_SCHEMA,
          temperature: 0.4,
        },
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
  } catch (e) {
    const timedOut = e instanceof DOMException && e.name === 'TimeoutError'
    throw new AiError('upstream', timedOut ? 'Gemini 응답 시간 초과' : 'Gemini에 연결하지 못함')
  }

  if (res.status === 429) throw new AiError('rate_limited', 'Gemini 한도 초과 (429)')
  if (!res.ok) {
    // 오류 본문에는 키가 들어 있지 않다. 원인 확인용으로 앞부분만 남긴다.
    const detail = (await res.text().catch(() => '')).slice(0, 300)
    throw new AiError('upstream', `Gemini 오류 ${res.status}: ${detail}`)
  }

  const data = (await res.json().catch(() => null)) as GeminiResponse | null
  const text = data?.candidates?.[0]?.content?.parts
    ?.map((p) => p.text ?? '')
    .join('')
    .trim()
  if (!text) {
    const reason = data?.promptFeedback?.blockReason ?? data?.candidates?.[0]?.finishReason
    throw new AiError('empty', `Gemini 응답에 글이 없음${reason ? ` (${reason})` : ''}`)
  }
  return text
}

type GeminiResponse = {
  candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[]
  promptFeedback?: { blockReason?: string }
}
