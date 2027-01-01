/**
 * StudyRoom 핵심 브라우저 E2E 테스트 (main 기준 독립 실행 가능)
 *
 * 검증 범위:
 * 1. 인증 (회원가입·로그인·로그아웃, 비로그인 보호 경로 차단 및 복귀, SR-12 계정 전환, 다중 탭 로그아웃 동기화)
 * 2. 학습 방 (방 생성·초대코드 입장, 방장/참여자 권한, 비참여자 차단, 실시간 채팅·Presence·타이머 동기화,
 *             SR-01 방 전환 격리, 오프라인 단절 및 복구)
 * 3. 학습 기록 (작성·수정·삭제, 30개 초과 커서 페이지네이션·동일 시각 정렬·동시 삽입 중복 방지(SR-02),
 *              오늘 학습 시간 집계·목표 달성률(SR-03), 사용자 격리)
 */

import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import {
  createFixtureManager,
  ensureAppServer,
  resolveChromiumExecutable,
  resolveLocalSupabaseConfig,
  saveFailureScreenshot,
} from './helpers.mjs'

async function login(page, baseUrl, email, password) {
  await page.goto(`${baseUrl}/login`, { waitUntil: 'networkidle' })
  await page.fill('input[name="email"]', email)
  await page.fill('input[name="password"]', password)
  await page.click('button[type="submit"]')
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 12000 })
}

async function signOutViaHeader(page) {
  await page.getByRole('button', { name: /내 계정/ }).click()
  try {
    await page.getByRole('menuitem', { name: '로그아웃' }).click()
  } catch (error) {
    console.error('Sign-out menu interaction failed at', page.url())
    throw error
  }
  await page.waitForURL((u) => u.pathname === '/login', { timeout: 12000 })
}

async function rpcAsUser(config, token, fnName, args) {
  const res = await fetch(`${config.apiUrl}/rest/v1/rpc/${fnName}`, {
    method: 'POST',
    headers: {
      apikey: config.anonKey,
      Authorization: `Bearer ${token}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify(args),
  })
  const data = await res.json()
  assert.ok(res.ok, `RPC ${fnName} failed (${res.status}): ${JSON.stringify(data)}`)
  return data
}

const results = []
function pass(name, detail) {
  results.push({ name, ok: true, detail })
  console.log(`PASS | ${name} | ${detail}`)
}

const config = resolveLocalSupabaseConfig()
const fixtures = createFixtureManager(config)
const appServer = await ensureAppServer(config)
let browser
const activePages = []

try {
  const executablePath = resolveChromiumExecutable(chromium)
  browser = await chromium.launch({
    ...(executablePath ? { executablePath } : {}),
    headless: true,
  })

  // =========================================================================
  // 1. 인증 (Auth): 회원가입, 보호 경로 리다이렉트·복귀, SR-12 계정 전환, 다중 탭 동기화
  // =========================================================================
  const authCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  const authPage = await authCtx.newPage()
  activePages.push(['auth', authPage])

  // 1-1. 비로그인 보호 경로 접근 차단 및 로그인 후 정상 복귀
  await authPage.goto(`${appServer.baseUrl}/logs`, { waitUntil: 'networkidle' })
  await authPage.waitForURL((u) => u.pathname === '/login', { timeout: 10000 })
  pass('Auth: guest blocked from /logs', 'redirected to /login')

  // 1-2. UI 회원가입 (로컬 Auth는 이메일 확인 없이 즉시 로그인)
  const signupEmail = `e2e-signup-${fixtures.runId}@test.local`
  fixtures.trackSignupEmail(signupEmail)
  const signupPw = `Signup-${fixtures.runId.slice(-6)}!1`
  await authPage.getByRole('link', { name: '회원가입' }).click()
  await authPage.waitForURL((u) => u.pathname === '/signup', { timeout: 10000 })
  await authPage.fill('input[name="nickname"]', '가입테스터')
  await authPage.fill('input[name="email"]', signupEmail)
  await authPage.fill('input[name="password"]', signupPw)
  await authPage.click('button[type="submit"]')
  await authPage.waitForURL((u) => u.pathname === '/logs', { timeout: 12000 })
  await fixtures.registerUserByEmail(signupEmail)
  pass('Auth: UI signup & return to /logs', signupEmail)

  // 1-3. 다중 탭 로그아웃 동기화
  const secondTab = await authCtx.newPage()
  activePages.push(['auth-tab2', secondTab])
  await secondTab.goto(`${appServer.baseUrl}/logs`, { waitUntil: 'networkidle' })
  await secondTab.getByRole('heading', { name: '학습 기록' }).waitFor({ timeout: 10000 })
  await signOutViaHeader(authPage)
  await secondTab.waitForURL((u) => u.pathname === '/login', { timeout: 12000 })
  pass('Auth: multi-tab sign-out sync', 'tab 2 redirected to /login')
  await authCtx.close()

  // 테스트 계정 A(방장), B(참여자), C(외부인) 생성
  const userA = await fixtures.createUser('host-a', '방장A')
  const userB = await fixtures.createUser('member-b', '멤버B')
  const userC = await fixtures.createUser('outsider-c', '외부인C')

  // 방 A, 방 B 생성 (방장 A)
  const room1 = await rpcAsUser(config, userA.token, 'create_room', {
    p_name: '아침공부방',
    p_max_members: 4,
  })
  const room2 = await rpcAsUser(config, userA.token, 'create_room', {
    p_name: '저녁복습방',
    p_max_members: 4,
  })
  const room1Id = Array.isArray(room1) ? room1[0].id : room1.id
  const room1Code = Array.isArray(room1) ? room1[0].invite_code : room1.invite_code
  const room2Id = Array.isArray(room2) ? room2[0].id : room2.id
  assert.ok(room1Id && room1Code && room2Id)

  // 1-4. SR-12: A가 방 상세에서 로그아웃 뒤 같은 브라우저에서 C로 로그인 -> 홈(/)으로 이동
  const switchCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  const switchPage = await switchCtx.newPage()
  activePages.push(['sr12', switchPage])
  await login(switchPage, appServer.baseUrl, userA.email, userA.password)
  await switchPage.goto(`${appServer.baseUrl}/rooms/${room1Id}`, { waitUntil: 'networkidle' })
  await switchPage.getByRole('heading', { name: '아침공부방' }).waitFor({ timeout: 10000 })
  await signOutViaHeader(switchPage)
  await switchPage.fill('input[name="email"]', userC.email)
  await switchPage.fill('input[name="password"]', userC.password)
  await switchPage.click('button[type="submit"]')
  await switchPage.waitForURL((u) => u.pathname === '/', { timeout: 12000 })
  const homeBodyC = await switchPage.textContent('body')
  assert.ok(!homeBodyC.includes('아침공부방'), 'User C must not see User A room on home')
  pass('Auth: SR-12 account switch isolation', 'A room logout -> C lands on /')
  await switchCtx.close()

  // =========================================================================
  // 2. 학습 방 (Rooms): 권한, 비참여자 차단, 채팅/Presence/타이머, SR-01 전환 격리, 오프라인 복구
  // =========================================================================
  const ctxA = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  const ctxB = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  const ctxC = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  const pageA = await ctxA.newPage()
  const pageB = await ctxB.newPage()
  const pageC = await ctxC.newPage()
  activePages.push(['room-a', pageA], ['room-b', pageB], ['room-c', pageC])

  await Promise.all([
    login(pageA, appServer.baseUrl, userA.email, userA.password),
    login(pageB, appServer.baseUrl, userB.email, userB.password),
    login(pageC, appServer.baseUrl, userC.email, userC.password),
  ])

  // 2-1. 외부인 C 접근 차단
  await pageC.goto(`${appServer.baseUrl}/rooms/${room1Id}`, { waitUntil: 'networkidle' })
  await pageC.getByText(/찾을 수 없어요|들어갈 수 없어요/).waitFor({ timeout: 10000 })
  pass('Room: non-member C blocked by RLS', 'not-found state rendered')
  await ctxC.close()

  // 2-2. 참여자 B 초대 코드로 방 1 입장
  await pageB.goto(`${appServer.baseUrl}/`, { waitUntil: 'networkidle' })
  await pageB.getByRole('button', { name: '초대 코드로 입장' }).first().click()
  await pageB.getByRole('textbox', { name: '초대 코드' }).fill(room1Code)
  await pageB.getByRole('button', { name: '입장하기' }).click()
  await pageB.waitForURL((u) => u.pathname === `/rooms/${room1Id}`, { timeout: 12000 })
  await pageB.getByRole('heading', { name: '아침공부방' }).waitFor({ timeout: 10000 })
  pass('Room: member B joined via invite code', room1Code)

  // 2-3. 방장 A 입장 및 방장 vs 일반 참여자 권한 UI 확인
  await pageA.goto(`${appServer.baseUrl}/rooms/${room1Id}`, { waitUntil: 'networkidle' })
  await pageA.getByRole('heading', { name: '아침공부방' }).waitFor({ timeout: 10000 })
  await pageA.getByRole('button', { name: '시작' }).waitFor({ timeout: 10000 })
  assert.equal(
    await pageB.getByRole('button', { name: '시작' }).count(),
    0,
    'member B has no timer start',
  )
  await pageB.getByRole('button', { name: '방 나가기' }).waitFor({ timeout: 10000 })
  pass('Room: owner vs member UI permissions', 'host has timer controls, member has leave button')

  // 2-4. Presence 동기화 (2명 접속)
  await pageA.getByText('2명 접속').waitFor({ timeout: 15000 })
  await pageB.getByText('2명 접속').waitFor({ timeout: 15000 })
  pass('Room: realtime presence sync', '2명 접속 confirmed on both contexts')

  // 2-5. 다중 사용자 실시간 채팅
  const msgA = `방1-메시지-${fixtures.runId}`
  await pageA.getByLabel('메시지').fill(msgA)
  await pageA.getByRole('button', { name: '보내기' }).click()
  await pageB.getByText(msgA).waitFor({ timeout: 10000 })
  pass('Room: multi-user realtime chat', 'host message delivered to member')

  // 2-6. 공유 타이머 동기화 (방장 시작 -> 참여자 집중 중 반영)
  await pageA.getByRole('button', { name: '시작' }).click()
  await pageB
    .getByText(/집중 중/)
    .first()
    .waitFor({ timeout: 10000 })
  await pageA.getByRole('button', { name: '일시정지' }).click()
  await pageB.getByText('일시정지됨').waitFor({ timeout: 10000 })
  pass('Room: shared timer sync', 'start/pause reflected on member')

  // 2-7. SR-01 방 A -> 방 B 전환 시 이전 방 채팅 혼입 방지
  await pageA.getByRole('link', { name: /저녁복습방/ }).click()
  await pageA.waitForURL((u) => u.pathname === `/rooms/${room2Id}`, { timeout: 10000 })
  await pageA.getByRole('heading', { name: '저녁복습방' }).waitFor({ timeout: 10000 })
  const room2Text = await pageA.textContent('body')
  assert.ok(!room2Text.includes(msgA), 'Room 1 chat must NOT bleed into Room 2')
  pass('Room: SR-01 room switch isolation', 'Room 1 message absent in Room 2')

  // 2-8. 오프라인 단절 및 복구
  await ctxA.setOffline(true)
  await pageA
    .getByText(/오프라인|인터넷 연결/)
    .first()
    .waitFor({ timeout: 10000 })
  await ctxA.setOffline(false)
  await pageA.getByText(/1명 접속|2명 접속/).waitFor({ timeout: 15000 })
  pass('Room: offline disconnect & reconnect recovery', 'presence live after reconnect')

  // =========================================================================
  // 3. 학습 기록 (Study Logs): CRUD, 30개 초과 커서 페이지네이션(SR-02), 오늘 집계(SR-03), 격리
  // =========================================================================
  await pageA.goto(`${appServer.baseUrl}/logs`, { waitUntil: 'networkidle' })
  await pageA.getByRole('button', { name: '기록 쓰기' }).click()
  await pageA.getByLabel('과목·주제').fill('초기과목')
  await pageA.getByLabel('공부 시간').fill('40')
  await pageA.getByLabel(/내용|공부한 내용/).fill('초기 작성 내용입니다.')
  await pageA.getByRole('button', { name: '기록 남기기' }).click()
  await pageA.getByRole('heading', { name: '초기과목', exact: true }).waitFor({ timeout: 10000 })

  // 수정
  await pageA.getByRole('button', { name: '초기과목 기록 메뉴' }).click()
  await pageA.getByRole('menuitem', { name: '고치기' }).click()
  await pageA.getByLabel('과목·주제').fill('수정과목')
  await pageA.getByRole('button', { name: '저장' }).click()
  await pageA.getByRole('heading', { name: '수정과목', exact: true }).waitFor({ timeout: 10000 })

  // 삭제
  await pageA.getByRole('button', { name: '수정과목 기록 메뉴' }).click()
  await pageA.getByRole('menuitem', { name: '지우기' }).click()
  await pageA.getByRole('button', { name: '지우기' }).last().click()
  await pageA.getByText('아직 남긴 기록이 없어요').waitFor({ timeout: 10000 })
  pass('Logs: create, edit, and delete', 'full CRUD flow verified')

  // 3-2. 35개 기록 시딩(동일 시각 타이 포함) -> 30개 커서 페이지네이션 + 동시 삽입 중복 없음 (SR-02)
  const tiedTs = new Date(Date.now() - 1_000).toISOString()
  const seedRows = Array.from({ length: 35 }, (_, idx) => ({
    user_id: userA.id,
    subject: `커서기록-${String(idx + 1).padStart(2, '0')}`,
    content: `동일시각 커서 테스트 ${idx + 1}`,
    duration_min: 10,
    created_at: idx < 5 ? tiedTs : new Date(Date.now() - (idx + 2) * 1000).toISOString(),
  }))
  const seedRes = await fixtures.adminFetch('/rest/v1/study_logs', {
    method: 'POST',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify(seedRows),
  })
  assert.equal(seedRes.status, 201, `seed 35 logs failed: ${JSON.stringify(seedRes)}`)

  await pageA.reload({ waitUntil: 'networkidle' })
  await pageA.getByRole('button', { name: '이전 기록 더 보기' }).waitFor({ timeout: 10000 })
  const firstPageHeadings = await pageA.locator('h3').allTextContents()
  assert.equal(
    firstPageHeadings.length,
    30,
    `expected 30 rows on page 1, got ${firstPageHeadings.length}`,
  )
  const tiedOrder = seedRes.data
    .filter((row) => Date.parse(row.created_at) === Date.parse(tiedTs))
    .sort((left, right) => right.id.localeCompare(left.id))
    .map((row) => row.subject)
  assert.deepEqual(
    firstPageHeadings.slice(0, 5),
    tiedOrder,
    'records sharing created_at must sort by id descending',
  )

  // 페이지 1과 페이지 2 사이에 새 기록 2건 동시 삽입 (offset 방식이라면 중복 발생)
  await fixtures.adminFetch('/rest/v1/study_logs', {
    method: 'POST',
    body: JSON.stringify([
      { user_id: userA.id, subject: '동시삽입-1', content: '중간 삽입 1', duration_min: 15 },
      { user_id: userA.id, subject: '동시삽입-2', content: '중간 삽입 2', duration_min: 15 },
    ]),
  })
  await pageA.getByRole('button', { name: '이전 기록 더 보기' }).click()
  await pageA
    .getByRole('button', { name: '이전 기록 더 보기' })
    .waitFor({ state: 'detached', timeout: 10000 })
  const allLoadedHeadings = await pageA.locator('h3').allTextContents()
  assert.equal(
    allLoadedHeadings.length,
    35,
    `expected 35 unique rows after loadMore, got ${allLoadedHeadings.length}`,
  )
  assert.equal(new Set(allLoadedHeadings).size, 35, 'cursor pagination must produce 0 duplicates')
  pass('Logs: SR-02 cursor pagination & concurrent insert', '30 + 5 = 35 unique rows, 0 duplicates')

  // 3-3. SR-03 오늘 학습 시간 서버 집계(35*10 + 2*15 = 380분 = 6시간 20분)
  const serverSummary = await rpcAsUser(config, userA.token, 'today_study_summary', {})
  assert.deepEqual(
    serverSummary,
    [{ minutes: 380, count: 37 }],
    'server summary must include all current Korea-day records',
  )
  await pageA.goto(`${appServer.baseUrl}/rooms/${room1Id}`, { waitUntil: 'networkidle' })
  await pageA.getByText('6시간 20분').waitFor({ timeout: 10000 })
  await pageA.getByText('오늘 기록 37개 · 모두 보기').waitFor({ timeout: 10000 })
  await pageA.getByText('158%').waitFor({ timeout: 10000 })
  await pageA.getByRole('progressbar', { name: '오늘 목표 달성률' }).waitFor({ timeout: 10000 })
  assert.equal(
    await pageA
      .getByRole('progressbar', { name: '오늘 목표 달성률' })
      .getAttribute('aria-valuenow'),
    '100',
  )
  pass('Logs: SR-03 server today summary & goal', '6시간 20분 (37 records) displayed accurately')

  // 3-4. 사용자별 기록 격리 (멤버 B는 A의 기록을 볼 수 없음)
  await pageB.goto(`${appServer.baseUrl}/logs`, { waitUntil: 'networkidle' })
  await pageB.getByText('아직 남긴 기록이 없어요').waitFor({ timeout: 10000 })
  pass('Logs: cross-user RLS isolation', 'member B sees 0 records of host A')

  await ctxA.close()
  await ctxB.close()
  console.log(`\nALL ${results.length} CORE E2E CHECKS PASSED`)
} catch (err) {
  for (const [label, page] of activePages) {
    if (!page.isClosed()) await saveFailureScreenshot(page, `fail-${label}`, fixtures.runId)
  }
  throw err
} finally {
  if (browser) await browser.close()
  await appServer.stop()
  await fixtures.cleanup()
}
