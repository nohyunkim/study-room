import assert from 'node:assert/strict'
import { execSync } from 'node:child_process'
import crypto from 'node:crypto'
import { createClient } from '@supabase/supabase-js'

const status = JSON.parse(execSync('npx supabase status --output json', { encoding: 'utf8' }))
const apiUrl = status.API_URL?.replace(/\/+$/, '')
assert.ok(apiUrl && ['127.0.0.1', 'localhost'].includes(new URL(apiUrl).hostname))
const admin = createClient(apiUrl, status.SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
})
const anon = createClient(apiUrl, status.ANON_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
})
const email = `edge-${crypto.randomUUID()}@test.local`
const password = `Edge-${crypto.randomBytes(8).toString('hex')}!1`
let userId

async function call(token, method, body) {
  const response = await fetch(`${apiUrl}/functions/v1/generate-quiz`, {
    method,
    headers: {
      apikey: status.ANON_KEY,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      'content-type': 'application/json',
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  return { status: response.status, body: await response.json() }
}

try {
  const created = await admin.auth.admin.createUser({ email, password, email_confirm: true })
  assert.ifError(created.error)
  userId = created.data.user.id
  const signed = await anon.auth.signInWithPassword({ email, password })
  assert.ifError(signed.error)
  const token = signed.data.session.access_token
  const inserted = await admin
    .from('study_logs')
    .insert({ user_id: userId, subject: 'Edge HTTP smoke', content: 'local', duration_min: 1 })
    .select('id')
    .single()
  assert.ifError(inserted.error)

  assert.equal((await call(null, 'GET')).status, 401)
  assert.equal((await call(token, 'GET')).body.usage.used, 0)
  const requestId = crypto.randomUUID()
  const body = { study_log_id: inserted.data.id, request_id: requestId }
  const generated = await call(token, 'POST', body)
  assert.equal(generated.status, 201, JSON.stringify(generated.body))
  assert.equal(generated.body.quiz.questions.length, 5)
  assert.equal((await call(token, 'GET')).body.usage.used, 1)
  const retry = await call(token, 'POST', body)
  assert.equal(retry.status, 200)
  assert.equal(retry.body.quiz.id, generated.body.quiz.id)
  assert.equal((await call(token, 'GET')).body.usage.used, 1)
  console.log('PASS: real Edge Runtime HTTP routing, Auth, local provider, quota, retry')
} finally {
  if (userId) {
    const removed = await admin.auth.admin.deleteUser(userId)
    assert.ifError(removed.error)
  }
}
