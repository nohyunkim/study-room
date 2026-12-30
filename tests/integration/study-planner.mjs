import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import { createFixtureManager, resolveLocalSupabaseConfig } from '../e2e/helpers.mjs'

const config = resolveLocalSupabaseConfig()
const fixtures = createFixtureManager(config)
const today = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Seoul',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
}).format(new Date())
async function rpc(token, name, payload) {
  const response = await fetch(`${config.apiUrl}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: {
      apikey: config.anonKey,
      Authorization: `Bearer ${token}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify(payload),
  })
  return { status: response.status, data: await response.json() }
}
const headers = (token) => ({
  apikey: config.anonKey,
  Authorization: `Bearer ${token}`,
  'content-type': 'application/json',
})

try {
  const owner = await fixtures.createUser('planner-owner', 'Plan Owner')
  const stranger = await fixtures.createUser('planner-other', 'Plan Other')
  const id = crypto.randomUUID()
  const requestId = crypto.randomUUID()
  const input = {
    p_id: id,
    p_request_id: requestId,
    p_expected_updated_at: null,
    p_title: 'Math review',
    p_subject: 'Math',
    p_details: null,
    p_planned_date: today,
    p_estimated_minutes: 40,
    p_priority: 2,
    p_completed: false,
  }
  const retries = await Promise.all(
    Array.from({ length: 8 }, () => rpc(owner.token, 'save_study_plan', input)),
  )
  assert.ok(
    retries.every((result) => result.status === 200 && result.data.id === id),
    JSON.stringify(retries),
  )
  const plans = await fixtures.adminFetch(
    `/rest/v1/study_plans?select=id,updated_at&user_id=eq.${owner.id}`,
  )
  assert.equal(plans.data.length, 1, 'concurrent retries make one plan')
  const version = plans.data[0].updated_at
  const competing = await Promise.all([
    rpc(owner.token, 'save_study_plan', {
      ...input,
      p_request_id: crypto.randomUUID(),
      p_expected_updated_at: version,
      p_title: 'First tab',
    }),
    rpc(owner.token, 'save_study_plan', {
      ...input,
      p_request_id: crypto.randomUUID(),
      p_expected_updated_at: version,
      p_title: 'Second tab',
    }),
  ])
  assert.deepEqual(
    competing.map((item) => item.status).sort(),
    [200, 409],
    'stale parallel tab cannot overwrite',
  )
  const otherPlans = await fetch(`${config.apiUrl}/rest/v1/study_plans?select=id`, {
    headers: headers(stranger.token),
  })
  assert.deepEqual(await otherPlans.json(), [], 'RLS isolates plans')
  const forged = await rpc(stranger.token, 'save_study_plan', {
    ...input,
    p_request_id: crypto.randomUUID(),
    p_expected_updated_at: version,
  })
  assert.equal(forged.status, 404, 'other user cannot update a plan')
  const otherLink = await fetch(`${config.apiUrl}/rest/v1/study_logs`, {
    method: 'POST',
    headers: headers(stranger.token),
    body: JSON.stringify({
      subject: 'Math',
      content: 'Foreign plan',
      duration_min: 10,
      plan_id: id,
    }),
  })
  assert.equal(otherLink.status, 409, 'other user cannot link a plan')
  const log = await fetch(`${config.apiUrl}/rest/v1/study_logs?select=id`, {
    method: 'POST',
    headers: { ...headers(owner.token), Prefer: 'return=representation' },
    body: JSON.stringify({
      subject: 'Math',
      content: 'Linked study',
      duration_min: 25,
      plan_id: id,
    }),
  })
  const logBody = await log.json()
  assert.equal(log.status, 201, JSON.stringify(logBody))
  const logId = logBody[0].id
  const minutes = await rpc(owner.token, 'study_plan_item_minutes', { p_ids: [id] })
  assert.equal(minutes.data[0].minutes, 25, 'linked minutes use real log duration')
  const usage = await fixtures.adminFetch(`/rest/v1/ai_usage?select=count&user_id=eq.${owner.id}`)
  assert.deepEqual(usage.data, [], 'planner consumes no AI quota')
  const current = await fixtures.adminFetch(`/rest/v1/study_plans?select=updated_at&id=eq.${id}`)
  const removed = await rpc(owner.token, 'delete_study_plan', {
    p_id: id,
    p_expected_updated_at: current.data[0].updated_at,
  })
  assert.equal(removed.status, 200)
  const preserved = await fixtures.adminFetch(
    `/rest/v1/study_logs?select=id,plan_id&id=eq.${logId}`,
  )
  assert.deepEqual(
    preserved.data,
    [{ id: logId, plan_id: null }],
    'plan deletion preserves and unlinks log',
  )
  console.log(
    'PASS planner HTTP: 8 concurrent retries, stale-tab conflict, RLS, foreign link, actual minutes, AI quota, deletion',
  )
} finally {
  await fixtures.cleanup()
}
