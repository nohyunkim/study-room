import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright-core'
import {
  createFixtureManager,
  ensureAppServer,
  resolveChromiumExecutable,
  resolveLocalSupabaseConfig,
} from './helpers.mjs'

const config = resolveLocalSupabaseConfig()
const fixtures = createFixtureManager(config)
const app = await ensureAppServer(config, 5176)
const browser = await chromium.launch({
  headless: true,
  ...(resolveChromiumExecutable(chromium)
    ? { executablePath: resolveChromiumExecutable(chromium) }
    : {}),
})
const shots = path.resolve(`test-results/analytics-final-${Date.now()}`)
fs.mkdirSync(shots, { recursive: true })
let page
try {
  const user = await fixtures.createUser('analytics', '통계 검사')
  const other = await fixtures.createUser('analytics-other', '다른 사용자')
  const empty = await fixtures.createUser('analytics-empty', '첫 사용자')
  const insert = async (token, subject, minutes, content = `${subject} 학습 기록`) => {
    const res = await fetch(`${config.apiUrl}/rest/v1/study_logs`, {
      method: 'POST',
      headers: {
        apikey: config.anonKey,
        Authorization: `Bearer ${token}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ subject, content, duration_min: minutes }),
    })
    assert.equal(res.status, 201, await res.text())
  }
  await insert(user.token, '수학', 40)
  await insert(user.token, '수학', 20)
  await insert(other.token, '비공개 과목', 30)
  page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  await page.goto(`${app.baseUrl}/analytics`)
  await page.waitForURL('**/login')
  await page.fill('input[name="email"]', user.email)
  await page.fill('input[name="password"]', user.password)
  await page.click('button[type="submit"]')
  await page.waitForURL('**/analytics')
  await page.getByText('총 학습 시간').waitFor()
  await page.getByText('1시간', { exact: true }).first().waitFor()
  assert.equal(await page.getByText('비공개 과목').count(), 0)
  await page.getByLabel('기간 선택').selectOption('30')
  assert.equal(await page.getByLabel('기간 선택').inputValue(), '30')
  await page.getByLabel('기간 선택').selectOption('week')
  await page.getByLabel('기간 선택').selectOption('30')
  await page.getByLabel('기간 선택').selectOption('7')
  await page.getByLabel('기간 선택').selectOption('week')
  await page.getByRole('button', { name: '이전 달' }).focus()
  await page.keyboard.press('Enter')
  await page
    .getByRole('button', { name: /학습 기록 없음/ })
    .first()
    .click()
  await page.getByText('선택한 날짜에 학습 기록이 없습니다.').waitFor()
  await page.getByRole('button', { name: '다음 달' }).click()
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
  await page
    .getByRole('button', { name: new RegExp(today) })
    .last()
    .click()
  await page
    .getByRole('heading', { name: /학습 기록$/ })
    .last()
    .waitFor()
  for (const width of [1440, 1024, 768, 390, 375, 320]) {
    await page.setViewportSize({ width, height: 900 })
    await page.screenshot({ path: path.join(shots, `${width}.png`), fullPage: true })
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)
    assert.equal(overflow, false, `horizontal overflow at ${width}px`)
  }
  await insert(user.token, '긴'.repeat(40), 1, '긴 학습 기록 '.repeat(300))
  await page.reload()
  await page.getByText('1시간 1분', { exact: true }).first().waitFor()
  await page.locator('li p').filter({ hasText: '긴 학습 기록' }).waitFor()
  await page.screenshot({ path: path.join(shots, '320-long.png'), fullPage: true })
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
    false,
    'long content causes horizontal overflow',
  )
  let fail = true
  await page.route('**/rest/v1/rpc/study_analytics', async (route) => {
    if (fail)
      await route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: '{"message":"offline"}',
      })
    else await route.continue()
  })
  await page.reload()
  await page.getByRole('alert').filter({ hasText: '학습 통계를 불러오지 못했습니다' }).waitFor()
  await page.screenshot({ path: path.join(shots, 'error.png'), fullPage: true })
  fail = false
  await page
    .getByRole('alert')
    .filter({ hasText: '학습 통계를 불러오지 못했습니다' })
    .getByRole('button', { name: '다시 시도' })
    .click()
  await page.getByText('1시간 1분', { exact: true }).first().waitFor()
  await page.unrouteAll()
  await page.evaluate(() => localStorage.clear())
  await page.reload()
  await page.waitForURL('**/login')
  await page.fill('input[name="email"]', other.email)
  await page.fill('input[name="password"]', other.password)
  await page.click('button[type="submit"]')
  await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 12000 })
  await page.goto(`${app.baseUrl}/analytics`)
  try {
    await page.getByText('비공개 과목', { exact: true }).first().waitFor({ timeout: 10000 })
  } catch (error) {
    console.error(
      'Account switch at',
      page.url(),
      (await page.locator('main').innerText()).slice(0, 800),
    )
    throw error
  }
  assert.equal(await page.getByText('수학', { exact: true }).count(), 0)
  await page.evaluate(() => localStorage.clear())
  await page.reload()
  await page.waitForURL('**/login')
  await page.fill('input[name="email"]', empty.email)
  await page.fill('input[name="password"]', empty.password)
  await page.click('button[type="submit"]')
  await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 12000 })
  await page.goto(`${app.baseUrl}/analytics`)
  await page.getByText('이 기간에는 학습 기록이 없습니다.').waitFor()
  await page.getByText('과목 데이터가 없습니다.').waitFor()
  await page.screenshot({ path: path.join(shots, 'empty.png'), fullPage: true })
  const detail = page.locator('section[aria-labelledby="detail-title"]')
  const addRows = async (count) => {
    const res = await fetch(`${config.apiUrl}/rest/v1/study_logs`, {
      method: 'POST',
      headers: {
        apikey: config.anonKey,
        Authorization: `Bearer ${empty.token}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify(
        Array.from({ length: count }, (_, i) => ({
          subject: 'Boundary',
          content: `record ${i}`,
          duration_min: 1,
        })),
      ),
    })
    assert.equal(res.status, 201, await res.text())
  }
  for (const count of [99, 100, 101]) {
    await addRows(count === 99 ? 99 : 1)
    await page.reload()
    await detail.getByText(`전체 기록 ${count}개`, { exact: false }).waitFor()
    await detail.getByText(`현재 표시 ${Math.min(count, 100)}개`, { exact: false }).waitFor()
    assert.equal(
      await detail.getByRole('button', { name: '기록 더 보기' }).count(),
      count > 100 ? 1 : 0,
    )
    if (count === 101) {
      await detail.getByText('총 1시간 41분', { exact: false }).waitFor()
      await detail.getByRole('button', { name: '기록 더 보기' }).click()
      await detail.getByText('현재 표시 101개', { exact: false }).waitFor()
      assert.equal(await detail.getByRole('button', { name: '기록 더 보기' }).count(), 0)
    }
  }
  console.log(
    'PASS analytics Chromium: protected route, real RPC total, isolation, rapid periods, empty day and user, calendar, retry, account switch, six viewport widths',
  )
  console.log(`Screenshots: ${shots}`)
} finally {
  await page?.close()
  await browser.close()
  await app.stop()
  await fixtures.cleanup()
}
