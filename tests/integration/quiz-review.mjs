import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import { createFixtureManager, resolveLocalSupabaseConfig } from '../e2e/helpers.mjs'

const config = resolveLocalSupabaseConfig()
const fixtures = createFixtureManager(config)
const questions = [
  {
    question: 'Which answer is correct?',
    choices: ['A', 'B', 'C', 'D'],
    answer_index: 1,
    explanation: 'B is correct.',
  },
  {
    question: 'Which number is correct?',
    choices: ['1', '2', '3', '4'],
    answer_index: 2,
    explanation: '3 is correct.',
  },
]

async function rpc(token, attemptId, quizId, answers, mode = 'full') {
  const response = await fetch(`${config.apiUrl}/rest/v1/rpc/submit_quiz_attempt`, {
    method: 'POST',
    headers: {
      apikey: config.anonKey,
      Authorization: `Bearer ${token}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      p_attempt_id: attemptId,
      p_quiz_id: quizId,
      p_mode: mode,
      p_answers: answers,
      p_duration_seconds: 8,
    }),
  })
  return { status: response.status, body: await response.json() }
}

try {
  const owner = await fixtures.createUser('review-owner', 'Review Owner')
  const stranger = await fixtures.createUser('review-stranger', 'Review Stranger')
  const log = await fixtures.adminFetch('/rest/v1/study_logs?select=id', {
    method: 'POST',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify({
      user_id: owner.id,
      subject: 'Math',
      content: 'Source text',
      duration_min: 20,
    }),
  })
  assert.equal(log.status, 201, JSON.stringify(log.data))
  const logId = log.data[0].id
  const quiz = await fixtures.adminFetch('/rest/v1/quizzes?select=id', {
    method: 'POST',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify({ user_id: owner.id, study_log_id: logId, questions, model: 'fixture' }),
  })
  assert.equal(quiz.status, 201, JSON.stringify(quiz.data))
  const quizId = quiz.data[0].id
  const attemptId = crypto.randomUUID()
  const answers = [
    { question_index: 0, choice_index: 0 },
    { question_index: 1, choice_index: 2 },
  ]
  const results = await Promise.all(
    Array.from({ length: 8 }, () => rpc(owner.token, attemptId, quizId, answers)),
  )
  assert.ok(
    results.every((result) => result.status === 200),
    JSON.stringify(results),
  )
  assert.ok(
    results.every((result) => result.body.attemptId === attemptId && result.body.score === 1),
  )
  const attempts = await fixtures.adminFetch(
    `/rest/v1/quiz_attempts?select=id&quiz_id=eq.${quizId}`,
  )
  assert.equal(attempts.data.length, 1, 'same ID across requests stores once')
  const notes = await fixtures.adminFetch(
    `/rest/v1/quiz_review_items?select=wrong_count&quiz_id=eq.${quizId}`,
  )
  assert.deepEqual(
    notes.data.map((item) => item.wrong_count),
    [1],
    'same request updates review once',
  )
  const distinct = await Promise.all(
    Array.from({ length: 2 }, () => rpc(owner.token, crypto.randomUUID(), quizId, answers)),
  )
  assert.ok(
    distinct.every((result) => result.status === 200),
    'parallel distinct attempts save',
  )
  const afterParallel = await fixtures.adminFetch(
    `/rest/v1/quiz_review_items?select=wrong_count&quiz_id=eq.${quizId}`,
  )
  assert.deepEqual(
    afterParallel.data.map((item) => item.wrong_count),
    [3],
    'distinct attempts update one review item serially',
  )
  const conflict = await rpc(owner.token, attemptId, quizId, [
    { question_index: 0, choice_index: 1 },
    answers[1],
  ])
  assert.equal(conflict.status, 409, 'different payload cannot reuse an attempt ID')
  const forged = await rpc(owner.token, crypto.randomUUID(), quizId, [
    { ...answers[0], is_correct: true },
    answers[1],
  ])
  assert.equal(forged.status, 400, 'client cannot submit grading result')
  const unauthorized = await rpc(stranger.token, crypto.randomUUID(), quizId, answers)
  assert.equal(unauthorized.status, 404, 'other user cannot submit this quiz')
  const otherRead = await fetch(
    `${config.apiUrl}/rest/v1/quiz_attempts?select=id&quiz_id=eq.${quizId}`,
    {
      headers: { apikey: config.anonKey, Authorization: `Bearer ${stranger.token}` },
    },
  )
  assert.deepEqual(await otherRead.json(), [], 'other user cannot read attempts')
  const usage = await fixtures.adminFetch(`/rest/v1/ai_usage?select=count&user_id=eq.${owner.id}`)
  assert.deepEqual(usage.data, [], 'replay does not consume AI quota')
  const deleted = await fixtures.adminFetch(`/rest/v1/study_logs?id=eq.${logId}`, {
    method: 'DELETE',
  })
  assert.equal(deleted.status, 204)
  const afterDelete = await fixtures.adminFetch(
    `/rest/v1/quiz_attempts?select=id&quiz_id=eq.${quizId}`,
  )
  assert.deepEqual(afterDelete.data, [], 'source log deletion cascades attempts')
  const reviewsAfterDelete = await fixtures.adminFetch(
    `/rest/v1/quiz_review_items?select=quiz_id&quiz_id=eq.${quizId}`,
  )
  assert.deepEqual(reviewsAfterDelete.data, [], 'source log deletion cascades review notes')
  console.log(
    'PASS quiz review DB: concurrent idempotency, server scoring, ownership, RLS, quota, source deletion',
  )
} finally {
  await fixtures.cleanup()
}
