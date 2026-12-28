/** #73: 별도 로컬 Supabase에서 실제 RPC 병렬 경합을 검증한다. Gemini 호출 없음. */
import assert from 'node:assert/strict'
import { execSync } from 'node:child_process'
import crypto from 'node:crypto'
import { createClient } from '@supabase/supabase-js'

const workdir = process.env.SUPABASE_TEST_WORKDIR
assert.ok(workdir || process.env.CI, 'SUPABASE_TEST_WORKDIR is required outside CI')
const command = workdir
  ? `npx supabase status --workdir "${workdir}" --output json`
  : 'npx supabase status --output json'
const status = JSON.parse(execSync(command, { encoding: 'utf8' }))
const apiUrl = status.API_URL
assert.equal(new URL(apiUrl).hostname, '127.0.0.1')
assert.equal(new URL(apiUrl).port, workdir ? '55521' : '54321')
const admin = createClient(apiUrl, status.SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
})
const createdIds = []
const reqId = () => crypto.randomUUID()
const questions = [
  { question: '검증?', choices: ['1', '2', '3', '4'], answer_index: 0, explanation: '로컬 검증' },
]

async function reserve(userId, logId, requestId) {
  const { data, error } = await admin
    .rpc('reserve_ai_quota', {
      p_user_id: userId,
      p_study_log_id: logId,
      p_request_id: requestId,
      p_limit: 100,
    })
    .single()
  assert.ifError(error)
  assert.equal(data.outcome, 'reserved')
}
async function expire(requestId) {
  const { error } = await admin
    .from('ai_quota_requests')
    .update({ lease_expires_at: new Date(Date.now() - 1000).toISOString() })
    .eq('request_id', requestId)
  assert.ifError(error)
}
async function reclaim() {
  const { data, error } = await admin.rpc('reclaim_expired_ai_quota', { p_limit: 100 })
  assert.ifError(error)
  return data
}
async function complete(userId, requestId) {
  return admin
    .rpc('complete_ai_quiz_request', {
      p_user_id: userId,
      p_request_id: requestId,
      p_questions: questions,
      p_model: 'local-test',
    })
    .single()
}

try {
  const email = `step7b-${crypto.randomBytes(6).toString('hex')}@test.local`
  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email,
    password: `Test-${crypto.randomBytes(8).toString('hex')}!A1`,
    email_confirm: true,
  })
  assert.ifError(createError)
  const userId = created.user.id
  createdIds.push(userId)
  const { data: log, error: logError } = await admin
    .from('study_logs')
    .insert({ user_id: userId, subject: '경합', content: '회수와 저장', duration_min: 10 })
    .select('id')
    .single()
  assert.ifError(logError)

  // 아직 만료되지 않은 요청은 회수 대상이 아니다.
  const activeId = reqId()
  await reserve(userId, log.id, activeId)
  assert.equal(await reclaim(), 0)
  assert.ifError((await complete(userId, activeId)).error)
  assert.equal(await reclaim(), 0)
  console.log('PASS: active request and completed quiz protected')

  // 회수가 먼저 확정되면 중복 회수·늦은 저장은 모두 막힌다.
  const expiredId = reqId()
  await reserve(userId, log.id, expiredId)
  await expire(expiredId)
  const duplicate = await Promise.all(Array.from({ length: 5 }, () => reclaim()))
  assert.equal(
    duplicate.reduce((a, b) => a + b, 0),
    1,
  )
  assert.match((await complete(userId, expiredId)).error?.message ?? '', /REQUEST_ALREADY_REFUNDED/)
  const { data: duplicateRefund, error: refundError } = await admin
    .rpc('refund_ai_quota_request', {
      p_user_id: userId,
      p_request_id: expiredId,
      p_reason: 'retry',
    })
    .single()
  assert.ifError(refundError)
  assert.equal(duplicateRefund.already_refunded, true)
  console.log('PASS: parallel reclaim happens once and late save is rejected')

  // 실제 병렬 경합에서는 완료 또는 환불 중 정확히 하나만 확정된다.
  for (let i = 0; i < 12; i++) {
    const id = reqId()
    await reserve(userId, log.id, id)
    await expire(id)
    const [recovered, saved] = await Promise.all([reclaim(), complete(userId, id)])
    const { data: row, error: rowError } = await admin
      .from('ai_quota_requests')
      .select('status,quiz_id')
      .eq('request_id', id)
      .single()
    assert.ifError(rowError)
    if (row.status === 'refunded') {
      assert.equal(recovered, 1)
      assert.match(saved.error?.message ?? '', /REQUEST_ALREADY_REFUNDED/)
      assert.equal(row.quiz_id, null)
    } else {
      assert.equal(row.status, 'completed')
      assert.equal(recovered, 0)
      assert.ifError(saved.error)
      assert.equal(row.quiz_id, saved.data.quiz_id)
    }
  }
  const { data: diagnostic, error: diagnosticError } = await admin
    .rpc('inspect_ai_quota_recovery')
    .single()
  assert.ifError(diagnosticError)
  assert.equal(diagnostic.expired_reservations, 0)
  console.log('PASS: 12 parallel reclaim/save races are serializable; diagnostics clear')
} finally {
  for (const id of createdIds) {
    const { error } = await admin.auth.admin.deleteUser(id)
    if (error) {
      console.error('Test account cleanup failed:', error.message)
      process.exitCode = 1
    }
  }
}
