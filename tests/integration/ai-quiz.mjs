/** Real local Auth/PostgREST/SQL plus a local HTTP stand-in for Gemini. */
import assert from 'node:assert/strict'
import { execSync } from 'node:child_process'
import crypto from 'node:crypto'
import http from 'node:http'
import { createClient } from '@supabase/supabase-js'
import { generateQuiz } from '../../supabase/functions/_shared/ai.ts'
import { createGenerateQuizHandler } from '../../supabase/functions/generate-quiz/handler.ts'

process.env.SUPABASE_TELEMETRY_DISABLED = '1'
const statusCommand = process.env.SUPABASE_TEST_WORKDIR
  ? `npx supabase status --workdir "${process.env.SUPABASE_TEST_WORKDIR}" --output json`
  : 'npx supabase status --output json'
const status = JSON.parse(execSync(statusCommand, { encoding: 'utf8' }))
const apiUrl = status.API_URL?.replace(/\/+$/, '')
assert.ok(
  apiUrl && ['127.0.0.1', 'localhost'].includes(new URL(apiUrl).hostname),
  'local Supabase only',
)
assert.ok(status.ANON_KEY && status.SERVICE_ROLE_KEY, 'local Supabase keys required')
const anonKey = status.ANON_KEY
const serviceKey = status.SERVICE_ROLE_KEY
const admin = createClient(apiUrl, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
})
const anon = createClient(apiUrl, anonKey, {
  auth: { persistSession: false, autoRefreshToken: false },
})
const runId = crypto.randomBytes(5).toString('hex')
const users = []
let mode = 'ok'
let onProviderRequest = () => {}
let checks = 0

const questions = Array.from({ length: 5 }, (_, i) => ({
  question: `테스트 질문 ${i + 1}?`,
  choices: ['첫째', '둘째', '셋째', '넷째'],
  answer_index: 0,
  explanation: '로컬 HTTP 대역 응답',
}))
const provider = http.createServer(async (_req, res) => {
  onProviderRequest()
  if (mode === 'delay') await new Promise((resolve) => setTimeout(resolve, 300))
  if (mode === 'timeout') await new Promise((resolve) => setTimeout(resolve, 350))
  if (mode === 'error') {
    res.writeHead(503).end('local stand-in failure')
    return
  }
  const text = mode === 'bad' ? '{bad-json' : JSON.stringify({ questions })
  res.writeHead(200, { 'content-type': 'application/json' })
  res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }))
})
await new Promise((resolve) => provider.listen(0, '127.0.0.1', resolve))
const providerUrl = `http://127.0.0.1:${provider.address().port}/v1beta`

function makeHandler({ refundFailure = false } = {}) {
  return createGenerateQuizHandler({
    dailyLimit: () => 5,
    isAiConfigured: () => true,
    generateQuiz: (prompt) =>
      generateQuiz(prompt, {
        env: (name) =>
          ({
            AI_PROVIDER: 'gemini',
            AI_MODEL: 'local-stand-in',
            AI_API_KEY: 'local-placeholder',
            AI_BASE_URL: providerUrl,
            AI_TIMEOUT_MS: mode === 'delay' ? '1000' : '100',
          })[name],
      }),
    createUserClient: (authorization) => {
      const client = createClient(apiUrl, anonKey, {
        global: { headers: { Authorization: authorization } },
        auth: { persistSession: false, autoRefreshToken: false },
      })
      return {
        async getUser(token) {
          const { data, error } = await client.auth.getUser(token)
          return { user: data.user ? { id: data.user.id } : null, error }
        },
        async getMyAiUsage() {
          const { data, error } = await client.rpc('get_my_ai_usage').single()
          return { data, error }
        },
        async getStudyLog(id) {
          const { data, error } = await client
            .from('study_logs')
            .select('id, subject, content')
            .eq('id', id)
            .maybeSingle()
          return { data, error }
        },
      }
    },
    createAdminClient: () => ({
      async renewLease({ userId, requestId }) {
        const { data, error } = await admin.rpc('renew_ai_quota_lease', {
          p_user_id: userId,
          p_request_id: requestId,
        })
        return { data, error }
      },
      async reserveQuota({ userId, studyLogId, requestId, limit }) {
        const { data, error } = await admin
          .rpc('reserve_ai_quota', {
            p_user_id: userId,
            p_study_log_id: studyLogId,
            p_request_id: requestId,
            p_limit: limit,
          })
          .single()
        return { data, error }
      },
      async completeQuiz({ userId, requestId, questions: items, model }) {
        const { data, error } = await admin
          .rpc('complete_ai_quiz_request', {
            p_user_id: userId,
            p_request_id: requestId,
            p_questions: items,
            p_model: model,
          })
          .single()
        return { data, error }
      },
      async refundQuota({ userId, requestId, reason }) {
        if (refundFailure)
          return { data: null, error: { message: 'injected local refund failure' } }
        const { data, error } = await admin
          .rpc('refund_ai_quota_request', {
            p_user_id: userId,
            p_request_id: requestId,
            p_reason: reason,
          })
          .single()
        return { data, error }
      },
      async getQuizById(userId, quizId) {
        const { data, error } = await admin
          .from('quizzes')
          .select('id, study_log_id, questions, created_at')
          .eq('id', quizId)
          .eq('user_id', userId)
          .maybeSingle()
        return { data, error }
      },
    }),
    log: { error: () => {}, warn: () => {} },
  })
}

const handler = makeHandler()
async function createUser(label) {
  const email = `ai-${label}-${runId}@test.local`
  const password = `Ai-${crypto.randomBytes(8).toString('hex')}!1`
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  })
  assert.ifError(error)
  users.push(data.user.id)
  const signed = await anon.auth.signInWithPassword({ email, password })
  assert.ifError(signed.error)
  return { id: data.user.id, token: signed.data.session.access_token }
}
async function addLog(userId, subject) {
  const { data, error } = await admin
    .from('study_logs')
    .insert({ user_id: userId, subject, content: '로컬 AI 통합 테스트 기록', duration_min: 10 })
    .select('id')
    .single()
  assert.ifError(error)
  return data.id
}
async function call(user, method, body, target = handler) {
  const req = new Request(`${apiUrl}/functions/v1/generate-quiz`, {
    method,
    headers: {
      ...(user ? { Authorization: `Bearer ${user.token}` } : {}),
      'content-type': 'application/json',
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  const res = await target(req)
  return { status: res.status, body: await res.json() }
}
async function check(name, test) {
  await test()
  checks++
  console.log(`PASS | ${name}`)
}
const reqId = () => crypto.randomUUID()

let testFailure
let cleanupFailures = 0
try {
  const a = await createUser('a')
  const b = await createUser('b')
  const logA = await addLog(a.id, '기록 A')
  const otherA = await addLog(a.id, '기록 A 2')
  const logB = await addLog(b.id, '기록 B')

  await check('unauthenticated GET', async () =>
    assert.equal((await call(null, 'GET')).status, 401),
  )
  await check('invalid bearer token', async () =>
    assert.equal((await call({ token: 'bad' }, 'GET')).status, 401),
  )
  await check('initial usage', async () => assert.equal((await call(a, 'GET')).body.usage.used, 0))
  await check('foreign log denied before quota', async () =>
    assert.equal((await call(b, 'POST', { study_log_id: logA })).status, 404),
  )
  await check('foreign denial leaves usage zero', async () =>
    assert.equal((await call(b, 'GET')).body.usage.used, 0),
  )
  await check('invalid request id', async () =>
    assert.equal((await call(a, 'POST', { study_log_id: logA, request_id: 'bad' })).status, 400),
  )

  const normalId = reqId()
  const normal = await call(a, 'POST', { study_log_id: logA, request_id: normalId })
  await check('normal quiz generated', async () => {
    assert.equal(normal.status, 201)
    assert.equal(normal.body.quiz.questions.length, 5)
  })
  await check('quota charged once', async () =>
    assert.equal((await call(a, 'GET')).body.usage.used, 1),
  )
  await check('request idempotency', async () => {
    const retry = await call(a, 'POST', { study_log_id: logA, request_id: normalId })
    assert.equal(retry.status, 200)
    assert.equal(retry.body.quiz.id, normal.body.quiz.id)
  })
  await check('request id conflict', async () =>
    assert.equal(
      (await call(a, 'POST', { study_log_id: otherA, request_id: normalId })).status,
      409,
    ),
  )

  const lostId = reqId()
  const discarded = await call(a, 'POST', { study_log_id: logA, request_id: lostId })
  assert.equal(discarded.status, 201)
  await check('lost response retry returns same quiz', async () => {
    const retry = await call(a, 'POST', { study_log_id: logA, request_id: lostId })
    assert.equal(retry.status, 200)
    assert.equal(retry.body.quiz.id, discarded.body.quiz.id)
  })
  await check('lost response does not double charge', async () =>
    assert.equal((await call(a, 'GET')).body.usage.used, 2),
  )

  mode = 'error'
  await check('provider error refunds', async () => {
    const result = await call(a, 'POST', { study_log_id: logA, request_id: reqId() })
    assert.equal(result.status, 502)
    assert.equal(result.body.refunded, true)
  })
  await check('provider error leaves usage', async () =>
    assert.equal((await call(a, 'GET')).body.usage.used, 2),
  )
  mode = 'timeout'
  await check('provider timeout refunds', async () => {
    const result = await call(a, 'POST', { study_log_id: logA, request_id: reqId() })
    assert.equal(result.status, 502)
    assert.equal(result.body.refunded, true)
  })
  mode = 'bad'
  const refundedId = reqId()
  await check('malformed response retries then refunds', async () => {
    const result = await call(a, 'POST', { study_log_id: logA, request_id: refundedId })
    assert.equal(result.status, 502)
    assert.equal(result.body.refunded, true)
  })
  await check('refunded request cannot reuse id', async () =>
    assert.equal(
      (await call(a, 'POST', { study_log_id: logA, request_id: refundedId })).status,
      409,
    ),
  )
  await check('refund failure is explicit', async () => {
    const result = await call(
      a,
      'POST',
      { study_log_id: logA, request_id: reqId() },
      makeHandler({ refundFailure: true }),
    )
    assert.equal(result.status, 502)
    assert.equal(result.body.refunded, false)
  })
  mode = 'ok'
  await check('refund failure retains reservation', async () =>
    assert.equal((await call(a, 'GET')).body.usage.used, 3),
  )

  mode = 'delay'
  let signal
  const reachedProvider = new Promise((resolve) => {
    signal = resolve
  })
  onProviderRequest = signal
  const inFlightId = reqId()
  const first = call(a, 'POST', { study_log_id: logA, request_id: inFlightId })
  await reachedProvider
  await check('parallel same request reports in progress', async () =>
    assert.equal(
      (await call(a, 'POST', { study_log_id: logA, request_id: inFlightId })).status,
      409,
    ),
  )
  await check('first in-progress request completes', async () =>
    assert.equal((await first).status, 201),
  )
  onProviderRequest = () => {}
  mode = 'ok'

  const parallel = await Promise.all(
    Array.from({ length: 10 }, () => call(b, 'POST', { study_log_id: logB, request_id: reqId() })),
  )
  await check('parallel requests honor five-per-day limit', async () => {
    const statuses = parallel.map((x) => x.status)
    assert.equal(statuses.filter((status) => status === 201).length, 5, statuses.join(','))
    assert.equal(statuses.filter((status) => status === 429).length, 5, statuses.join(','))
  })
  await check('daily limit persisted', async () =>
    assert.equal((await call(b, 'GET')).body.usage.used, 5),
  )
  await check('further request rejected at limit', async () =>
    assert.equal((await call(b, 'POST', { study_log_id: logB, request_id: reqId() })).status, 429),
  )
  await check('user usage isolated', async () =>
    assert.equal((await call(a, 'GET')).body.usage.used, 4),
  )
} catch (error) {
  testFailure = error
} finally {
  await new Promise((resolve) => provider.close(resolve))
  for (const id of users) {
    const { error } = await admin.auth.admin.deleteUser(id)
    if (error) cleanupFailures++
  }
}
if (testFailure && cleanupFailures) {
  throw new AggregateError(
    [testFailure, new Error(`Failed to clean ${cleanupFailures} test users`)],
    'AI integration test and cleanup failed',
  )
}
if (testFailure) throw testFailure
if (cleanupFailures) throw new Error(`Failed to clean ${cleanupFailures} test users from this run`)
console.log(`ALL ${checks} AI HTTP INTEGRATION CHECKS PASSED`)
