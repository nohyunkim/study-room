/** STEP 9: local-only routing, page metadata, and SPA 404 browser checks. */
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import { chromium } from 'playwright-core'
import {
  createFixtureManager,
  ensureAppServer,
  resolveChromiumExecutable,
  resolveLocalSupabaseConfig,
} from './helpers.mjs'

const config = resolveLocalSupabaseConfig()
const fixtures = createFixtureManager(config)
const server = await ensureAppServer(config, 5189)
const browser = await chromium.launch({ executablePath: resolveChromiumExecutable(chromium) })
const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
const page = await context.newPage()

async function expectTitle(path, title) {
  await page.goto(`${server.baseUrl}${path}`, { waitUntil: 'networkidle' })
  await page.waitForFunction((expected) => document.title === expected, title)
  assert.equal(await page.title(), title)
  assert.equal(
    await page.locator('meta[name="robots"]').getAttribute('content'),
    'noindex, nofollow',
  )
}

try {
  const missing = await page.goto(`${server.baseUrl}/missing-page`, { waitUntil: 'networkidle' })
  assert.equal(missing?.status(), 200, 'Vite SPA fallback serves HTML with HTTP 200')
  await page.getByRole('heading', { name: '페이지를 찾을 수 없어요' }).waitFor()
  assert.equal(await page.title(), '페이지를 찾을 수 없음 | StudyRoom')
  assert.equal(new URL(page.url()).pathname, '/missing-page')
  assert.equal(
    await page.locator('meta[name="robots"]').getAttribute('content'),
    'noindex, nofollow',
  )
  assert.ok(
    (await page.locator('meta[property="og:description"]').getAttribute('content'))?.includes(
      '같이 앉아서',
    ),
  )
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth),
    false,
    '404 mobile page must not overflow horizontally',
  )
  await page.reload({ waitUntil: 'networkidle' })
  await page.getByRole('heading', { name: '페이지를 찾을 수 없어요' }).waitFor()
  console.log('PASS: direct/reloaded unknown URL stays on mobile 404, with noindex and HTTP 200')

  await page.getByRole('link', { name: '홈으로 가기' }).click()
  await page.waitForURL(`${server.baseUrl}/login`)
  await page.waitForFunction(() => document.title === '로그인 | StudyRoom')
  assert.equal(await page.title(), '로그인 | StudyRoom')
  await expectTitle('/signup', '회원가입 | StudyRoom')
  await expectTitle('/logs', '로그인 | StudyRoom')

  const user = await fixtures.createUser('metadata', '메타데이터 테스트')
  await page.locator('input[name="email"]').fill(user.email)
  await page.locator('input[name="password"]').fill(user.password)
  await page.locator('button[type="submit"]').click()
  await page.waitForURL(`${server.baseUrl}/logs`)
  await page.waitForFunction(() => document.title === '학습 기록 | StudyRoom')
  assert.equal(await page.title(), '학습 기록 | StudyRoom')
  await expectTitle('/', '대시보드 | StudyRoom')

  const roomId = crypto.randomUUID()
  await expectTitle(`/rooms/${roomId}`, '학습 방 | StudyRoom')
  await page.getByRole('heading', { name: '방을 찾을 수 없어요' }).waitFor()
  assert.equal((await page.title()).includes(roomId), false)
  const quizId = crypto.randomUUID()
  await expectTitle(`/quiz/${quizId}`, 'AI 복습 퀴즈 | StudyRoom')
  await page.getByRole('heading', { name: '퀴즈를 찾을 수 없어요' }).waitFor()
  assert.equal((await page.title()).includes(quizId), false)

  if (process.env.STEP9_EXPECT_PRIVACY === '1') {
    await expectTitle('/privacy', '개인정보 처리방침 | StudyRoom')
    await page.getByRole('heading', { name: /개인정보/ }).waitFor()
    await expectTitle('/account', '계정 관리 | StudyRoom')
    console.log('PASS: #74 privacy and account routes retain static private metadata')
  }

  console.log('PASS: login return, protected resource errors, static titles and noindex')
} finally {
  await context.close()
  await browser.close()
  await server.stop()
  await fixtures.cleanup()
}
