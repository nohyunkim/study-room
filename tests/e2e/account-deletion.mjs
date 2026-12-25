/** STEP 7A: 격리된 로컬 Supabase에서 이번 실행에 만든 계정만 삭제한다. */
import assert from 'node:assert/strict'
import { execSync } from 'node:child_process'
import crypto from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { chromium } from 'playwright-core'
import { ensureAppServer, resolveChromiumExecutable } from './helpers.mjs'

const workdir = process.env.STEP7A_ISOLATED_WORKDIR
assert.ok(workdir || process.env.CI, 'STEP7A_ISOLATED_WORKDIR is required outside CI')
const statusCommand = workdir
  ? `npx supabase status --workdir "${workdir}" --output json`
  : 'npx supabase status --output json'
const status = JSON.parse(execSync(statusCommand, { encoding: 'utf8' }))
const apiUrl = status.API_URL
assert.equal(new URL(apiUrl).hostname, '127.0.0.1')
assert.equal(new URL(apiUrl).port, workdir ? '55421' : '54321', 'dedicated local stack only')
const config = {
  apiUrl,
  anonKey: status.ANON_KEY,
  publishableKey: status.PUBLISHABLE_KEY,
  serviceRoleKey: status.SERVICE_ROLE_KEY,
}
const admin = createClient(apiUrl, status.SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
})
const anon = createClient(apiUrl, status.ANON_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
})
const runId = crypto.randomBytes(6).toString('hex')
const createdIds = []
let browser
let app

async function createUser(label) {
  const email = `step7a-${label}-${runId}@test.local`
  const password = `Test-${runId}!A1`
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { nickname: label },
  })
  assert.ifError(error)
  createdIds.push(data.user.id)
  const { data: signed, error: signError } = await anon.auth.signInWithPassword({ email, password })
  assert.ifError(signError)
  return { id: data.user.id, email, password, token: signed.session.access_token }
}

function asUser(token) {
  return createClient(apiUrl, status.ANON_KEY, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

try {
  const owner = await createUser('owner')
  const member = await createUser('member')
  const ownerClient = asUser(owner.token)
  const memberClient = asUser(member.token)
  const mismatch = await fetch(`${apiUrl}/functions/v1/delete-account`, {
    method: 'POST',
    headers: {
      apikey: status.ANON_KEY,
      Authorization: `Bearer ${owner.token}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ email: 'wrong@test.local' }),
  })
  assert.equal(mismatch.status, 400, 'wrong email cannot delete account')
  assert.ok(
    (await admin.auth.admin.getUserById(owner.id)).data?.user,
    'failed request retains Auth user',
  )
  const { data: room, error: roomError } = await ownerClient.rpc('create_room', {
    p_name: '7A E2E room',
  })
  assert.ifError(roomError)
  assert.ok(room?.id)
  const { error: joinError } = await memberClient.rpc('join_room_by_code', {
    p_code: room.invite_code,
  })
  assert.ifError(joinError)
  const { data: log, error: logError } = await memberClient
    .from('study_logs')
    .insert({ subject: '공부', content: '다른 사람 기록', duration_min: 30, room_id: room.id })
    .select()
    .single()
  assert.ifError(logError)
  assert.ok(log?.id)
  assert.ifError(
    (await ownerClient.rpc('send_room_message', { p_room_id: room.id, p_body: '삭제할 글' })).error,
  )
  assert.ifError(
    (await memberClient.rpc('send_room_message', { p_room_id: room.id, p_body: '보존할 글' }))
      .error,
  )

  app = await ensureAppServer(config, 5179)
  browser = await chromium.launch({
    executablePath: resolveChromiumExecutable(chromium),
    headless: true,
  })
  const page = await browser.newPage()
  await page.goto(`${app.baseUrl}/login`)
  await page.fill('input[name="email"]', owner.email)
  await page.fill('input[name="password"]', owner.password)
  await page.click('button[type="submit"]')
  await page.waitForURL((url) => url.pathname === '/')
  await page.getByRole('button', { name: /내 계정/ }).click()
  await page.getByRole('menuitem', { name: '내 계정' }).click()
  await page.waitForURL((url) => url.pathname === '/account')
  await page.getByRole('button', { name: '회원 탈퇴' }).click()
  await page.getByLabel('이메일 주소').fill(owner.email)
  await page.getByRole('button', { name: '계정 영구 삭제' }).click()
  await page.waitForURL((url) => url.pathname === '/login', { timeout: 15000 })

  assert.equal(
    (await admin.auth.admin.getUserById(owner.id)).data?.user ?? null,
    null,
    'Auth user deleted',
  )
  const { data: survivingRoom, error: readError } = await memberClient
    .from('rooms')
    .select('owner_id,is_active')
    .eq('id', room.id)
    .single()
  assert.ifError(readError)
  assert.equal(survivingRoom.owner_id, member.id, 'remaining member becomes owner')
  assert.equal(survivingRoom.is_active, true)
  const { data: messages } = await memberClient
    .from('room_messages')
    .select('body,nickname,user_id')
    .eq('room_id', room.id)
  assert.deepEqual(
    messages.map((m) => m.body),
    ['보존할 글'],
    'departing author content removed',
  )
  assert.equal(messages[0].user_id, member.id)
  const { data: savedLog } = await memberClient
    .from('study_logs')
    .select('room_id')
    .eq('id', log.id)
    .single()
  assert.equal(savedLog.room_id, room.id, 'other user log retained')
  const { data: oldUser } = await ownerClient.auth.getUser(owner.token)
  assert.equal(oldUser.user, null, 'old access token fails Auth lookup')
  const { data: oldRooms } = await ownerClient.from('rooms').select('id').eq('id', room.id)
  assert.equal(oldRooms?.length ?? 0, 0, 'old access token cannot read protected room')
  for (const fn of ['get_my_ai_usage', 'today_study_summary', 'server_now']) {
    const { error } = await ownerClient.rpc(fn)
    assert.equal(error?.message, 'NOT_AUTHENTICATED', `old token cannot invoke ${fn}`)
  }
  const { error: oldCreateError } = await ownerClient.rpc('create_room', { p_name: 'blocked' })
  assert.equal(oldCreateError?.message, 'NOT_AUTHENTICATED', 'old token cannot create room')
  const repeated = await fetch(`${apiUrl}/functions/v1/delete-account`, {
    method: 'POST',
    headers: {
      apikey: status.ANON_KEY,
      Authorization: `Bearer ${owner.token}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ email: owner.email }),
  })
  assert.ok(
    [401, 403].includes(repeated.status),
    'repeated request with revoked identity is rejected',
  )
  console.log(
    'PASS: browser deletion, owner transfer, chat/log retention, old token blocked, duplicate rejected',
  )

  const solo = await createUser('solo')
  const soloClient = asUser(solo.token)
  const { data: soloRoom, error: soloRoomError } = await soloClient.rpc('create_room', {
    p_name: '7A orphan room',
  })
  assert.ifError(soloRoomError)
  assert.ifError(
    (await memberClient.rpc('join_room_by_code', { p_code: soloRoom.invite_code })).error,
  )
  assert.ifError(
    (
      await memberClient.rpc('send_room_message', {
        p_room_id: soloRoom.id,
        p_body: '남겨둔 공유 글',
      })
    ).error,
  )
  assert.ifError(
    (
      await memberClient
        .from('room_members')
        .delete()
        .eq('room_id', soloRoom.id)
        .eq('user_id', member.id)
    ).error,
  )
  const soloDelete = await fetch(`${apiUrl}/functions/v1/delete-account`, {
    method: 'POST',
    headers: {
      apikey: status.ANON_KEY,
      Authorization: `Bearer ${solo.token}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ email: solo.email }),
  })
  assert.equal(soloDelete.status, 200, 'solo owner deleted')
  const { data: inactive } = await admin
    .from('rooms')
    .select('owner_id,is_active')
    .eq('id', soloRoom.id)
    .single()
  assert.deepEqual(inactive, { owner_id: null, is_active: false }, 'orphan room disabled')
  const { data: retained } = await admin
    .from('room_messages')
    .select('body')
    .eq('room_id', soloRoom.id)
  assert.equal(retained?.length, 1, 'other author message retained in inactive room')
  const { error: inactiveJoinError } = await memberClient.rpc('join_room_by_code', {
    p_code: soloRoom.invite_code,
  })
  assert.equal(inactiveJoinError?.message, 'ROOM_NOT_FOUND')
  console.log('PASS: orphan room and shared data retained, inactive invitation blocked')

  // 참여·채팅·AI 저장 RPC가 탈퇴와 겹쳐도 최종 상태에 탈퇴자 데이터가 남지 않는다.
  const racing = await createUser('racing')
  const joiner = await createUser('joiner')
  const racingClient = asUser(racing.token)
  const joinerClient = asUser(joiner.token)
  const { data: raceRoom, error: raceRoomError } = await racingClient.rpc('create_room', {
    p_name: '7A race room',
  })
  assert.ifError(raceRoomError)
  const { data: raceLog, error: raceLogError } = await racingClient
    .from('study_logs')
    .insert({ subject: '경합', content: 'AI 저장 경합', duration_min: 10 })
    .select()
    .single()
  assert.ifError(raceLogError)
  const requestId = crypto.randomUUID()
  const { error: reserveError } = await admin.rpc('reserve_ai_quota', {
    p_user_id: racing.id,
    p_study_log_id: raceLog.id,
    p_request_id: requestId,
    p_limit: 5,
  })
  assert.ifError(reserveError)
  const questions = [
    {
      question: '경합?',
      choices: ['하나', '둘', '셋', '넷'],
      answer_index: 0,
      explanation: '검증',
    },
  ]
  const [deleted, joined] = await Promise.allSettled([
    fetch(`${apiUrl}/functions/v1/delete-account`, {
      method: 'POST',
      headers: {
        apikey: status.ANON_KEY,
        Authorization: `Bearer ${racing.token}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ email: racing.email }),
    }),
    joinerClient.rpc('join_room_by_code', { p_code: raceRoom.invite_code }),
    racingClient.rpc('send_room_message', { p_room_id: raceRoom.id, p_body: '경합 메시지' }),
    admin.rpc('complete_ai_quiz_request', {
      p_user_id: racing.id,
      p_request_id: requestId,
      p_questions: questions,
      p_model: 'test-only',
    }),
  ])
  assert.equal(deleted.status, 'fulfilled')
  assert.equal(deleted.value.status, 200, 'concurrent deletion succeeds')
  const { data: finalRaceRoom } = await admin
    .from('rooms')
    .select('owner_id,is_active')
    .eq('id', raceRoom.id)
    .single()
  if (joined.status === 'fulfilled' && !joined.value.error) {
    assert.equal(finalRaceRoom.owner_id, joiner.id)
  } else {
    assert.deepEqual(finalRaceRoom, { owner_id: null, is_active: false })
  }
  const { count: authoredMessages } = await admin
    .from('room_messages')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', racing.id)
  const { count: authoredQuizzes } = await admin
    .from('quizzes')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', racing.id)
  const { count: reservedRows } = await admin
    .from('ai_quota_requests')
    .select('request_id', { count: 'exact', head: true })
    .eq('user_id', racing.id)
  assert.equal(authoredMessages, 0)
  assert.equal(authoredQuizzes, 0)
  assert.equal(reservedRows, 0)
  console.log('PASS: deletion concurrent with join, chat and AI save leaves no departing user data')
} finally {
  if (browser) await browser.close()
  if (app) await app.stop()
  for (const id of createdIds) {
    const { data } = await admin.auth.admin.getUserById(id)
    if (data?.user) {
      const { error } = await admin.auth.admin.deleteUser(id)
      if (error) {
        console.error(`Test account cleanup failed (${id}):`, error.message)
        process.exitCode = 1
      }
    }
  }
}
