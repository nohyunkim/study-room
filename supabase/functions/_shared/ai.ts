// ★ AI 제공사·모델 분리 지점. 제공사 API와 모델 이름은 이 파일과 환경변수에만 둔다.
//
// 환경변수 (Edge Function 비밀값: 로컬은 supabase/functions/.env, 클라우드는 supabase secrets)
//   AI_PROVIDER    제공사 (지금은 gemini만). 없으면 gemini
//   AI_MODEL       모델 이름. 없으면 제공사별 기본값
//   AI_API_KEY     API 키. 로그나 응답에 절대 남기지 않는다
//   AI_BASE_URL    (선택, 서버 전용) Gemini REST 기본 URL. 미설정 시 공식 엔드포인트 사용
//   AI_TIMEOUT_MS  (선택, 서버 전용) 요청 타임아웃(ms, 100~60000). 미설정 시 30000
//
// 제공사를 바꾸려면 PROVIDERS에 어댑터를 하나 더하고 AI_PROVIDER만 바꾼다.

import { QUIZ_JSON_SCHEMA, QUIZ_MAX_RAW_CHARS } from './quizSchema.ts'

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

export type EnvGetter = (key: string) => string | undefined

export type GenerateQuizOptions = {
  env?: EnvGetter
  fetch?: typeof fetch
}

type Adapter = (args: {
  prompt: string
  model: string
  apiKey: string
  baseUrl: string
  timeoutMs: number
  fetchImpl: typeof fetch
}) => Promise<string>

const DEFAULT_GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta'
const DEFAULT_TIMEOUT_MS = 30_000
const MIN_TIMEOUT_MS = 100
const MAX_TIMEOUT_MS = 60_000
export const MAX_AI_RESPONSE_BYTES = 128_000

const PROVIDERS: Record<string, { defaultModel: string; call: Adapter }> = {
  // 무료 티어 한도는 모델마다 다르고 자주 바뀐다. AI Studio의 Rate limit 화면에서 확인한 뒤 AI_MODEL로 바꾼다.
  gemini: { defaultModel: 'gemini-3.5-flash-lite', call: callGemini },
}

const defaultEnv: EnvGetter = (key) => {
  const denoGlobal = globalThis as { Deno?: { env?: { get?: (k: string) => string | undefined } } }
  return denoGlobal.Deno?.env?.get?.(key)
}

function resolveBaseUrl(raw: string | undefined): string {
  const trimmed = raw?.trim()
  if (!trimmed) return DEFAULT_GEMINI_BASE_URL
  let parsed: URL
  try {
    parsed = new URL(trimmed)
  } catch {
    throw new AiError('config', 'AI_BASE_URL 형식이 올바르지 않음')
  }
  const isHttps = parsed.protocol === 'https:'
  const isLocalHttp =
    parsed.protocol === 'http:' &&
    (parsed.hostname === '127.0.0.1' ||
      parsed.hostname === 'localhost' ||
      parsed.hostname === 'host.docker.internal')
  if (!isHttps && !isLocalHttp) {
    throw new AiError('config', '허용되지 않는 AI_BASE_URL 프로토콜')
  }
  return trimmed.replace(/\/+$/, '')
}

function resolveTimeoutMs(raw: string | undefined): number {
  if (!raw?.trim()) return DEFAULT_TIMEOUT_MS
  const n = Number(raw)
  if (!Number.isInteger(n) || n < MIN_TIMEOUT_MS || n > MAX_TIMEOUT_MS) return DEFAULT_TIMEOUT_MS
  return n
}

function resolveConfig(env: EnvGetter) {
  const name = (env('AI_PROVIDER') || 'gemini').trim().toLowerCase()
  const provider = PROVIDERS[name]
  if (!provider) throw new AiError('config', `지원하지 않는 AI_PROVIDER: ${name}`)
  const apiKey = env('AI_API_KEY')?.trim()
  if (!apiKey) throw new AiError('config', 'AI_API_KEY가 설정되지 않음')
  const model = env('AI_MODEL')?.trim() || provider.defaultModel
  const baseUrl = resolveBaseUrl(env('AI_BASE_URL'))
  const timeoutMs = resolveTimeoutMs(env('AI_TIMEOUT_MS'))
  return { provider, apiKey, model, baseUrl, timeoutMs }
}

/** 쿼터를 차감하기 전에 AI 제공사 설정이 유효한지 먼저 확인한다. */
export function isAiConfigured(env: EnvGetter = defaultEnv): boolean {
  try {
    resolveConfig(env)
    return true
  } catch {
    return false
  }
}

/**
 * 퀴즈 JSON을 만들어 달라고 요청하고, 모델이 돌려준 글을 그대로 돌려준다.
 * 검사는 부르는 쪽에서 quizSchema.parseQuizResponse로 한다.
 */
export async function generateQuiz(
  prompt: string,
  options: GenerateQuizOptions = {},
): Promise<{ text: string; model: string }> {
  const env = options.env ?? defaultEnv
  const fetchImpl = options.fetch ?? fetch
  const { provider, apiKey, model, baseUrl, timeoutMs } = resolveConfig(env)

  const text = await provider.call({ prompt, model, apiKey, baseUrl, timeoutMs, fetchImpl })
  return { text, model }
}

// Gemini (generateContent REST) ------------------------------------------------------

async function readBoundedText(res: Response, maxBytes: number): Promise<string> {
  const declared = Number(res.headers.get('content-length') ?? '')
  if (Number.isFinite(declared) && declared > maxBytes) {
    throw new AiError('upstream', 'Gemini 응답 크기가 제한을 넘음')
  }
  const raw = await res.text()
  if (raw.length > maxBytes) {
    throw new AiError('upstream', 'Gemini 응답 크기가 제한을 넘음')
  }
  return raw
}

async function callGemini({
  prompt,
  model,
  apiKey,
  baseUrl,
  timeoutMs,
  fetchImpl,
}: Parameters<Adapter>[0]): Promise<string> {
  const url = `${baseUrl}/models/${encodeURIComponent(model)}:generateContent`
  let res: Response
  try {
    res = await fetchImpl(url, {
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
      signal: AbortSignal.timeout(timeoutMs),
    })
  } catch (e) {
    const timedOut =
      (e instanceof DOMException && (e.name === 'TimeoutError' || e.name === 'AbortError')) ||
      (e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError'))
    throw new AiError('upstream', timedOut ? 'Gemini 응답 시간 초과' : 'Gemini에 연결하지 못함')
  }

  if (res.status === 429) throw new AiError('rate_limited', 'Gemini 한도 초과 (429)')
  if (!res.ok) {
    // 오류 본문에는 키가 들어 있지 않다. 원인 확인용으로 앞부분만 남긴다.
    const detail = (await res.text().catch(() => '')).slice(0, 300)
    throw new AiError('upstream', `Gemini 오류 ${res.status}: ${detail}`)
  }

  const rawBody = await readBoundedText(res, MAX_AI_RESPONSE_BYTES)
  let data: GeminiResponse | null = null
  try {
    data = JSON.parse(rawBody) as GeminiResponse
  } catch {
    throw new AiError('upstream', 'Gemini 응답 본문이 JSON이 아님')
  }

  const text = data?.candidates?.[0]?.content?.parts
    ?.map((p) => p.text ?? '')
    .join('')
    .trim()
  if (!text) {
    const reason = data?.promptFeedback?.blockReason ?? data?.candidates?.[0]?.finishReason
    throw new AiError('empty', `Gemini 응답에 글이 없음${reason ? ` (${reason})` : ''}`)
  }
  if (text.length > QUIZ_MAX_RAW_CHARS) {
    throw new AiError('upstream', 'Gemini 응답 텍스트가 제한 길이를 넘음')
  }
  return text
}

type GeminiResponse = {
  candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[]
  promptFeedback?: { blockReason?: string }
}
