import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { chromium } from 'playwright-core'
import {
  createFixtureManager,
  ensureAppServer,
  resolveChromiumExecutable,
  resolveLocalSupabaseConfig,
} from './helpers.mjs'

const config = resolveLocalSupabaseConfig()
const fixtures = createFixtureManager(config)
const app = await ensureAppServer(config, 5181)
const browser = await chromium.launch({
  headless: true,
  ...(resolveChromiumExecutable(chromium)
    ? { executablePath: resolveChromiumExecutable(chromium) }
    : {}),
})
let page
try {
  const user = await fixtures.createUser('logs', '기록 사용자')
  const other = await fixtures.createUser('logs-other', '다른 사용자')
  const planId = randomUUID()
  const savedPlan = await fixtures.adminFetch('/rest/v1/study_plans', {
    method: 'POST',
    body: JSON.stringify({
      id: planId,
      user_id: user.id,
      title: '복습 계획',
      subject: '수학',
      planned_date: '2027-01-02',
      last_request_id: randomUUID(),
    }),
  })
  assert.equal(savedPlan.status, 201)
  const records = Array.from({ length: 34 }, (_, i) => ({
    id: randomUUID(),
    user_id: user.id,
    subject: i === 0 ? '긴'.repeat(40) : i === 1 ? '영어' : '수학',
    content: i === 1 ? '=SUM(1,2), "English"\n두 번째 줄' : `검색 대상 ${i}`,
    duration_min: i === 1 ? 60 : 30,
    plan_id: i === 1 ? planId : null,
    created_at: new Date(Date.parse('2027-01-01T15:00:00Z') + i * 60_000).toISOString(),
  }))
  assert.equal(
    (
      await fixtures.adminFetch('/rest/v1/study_logs', {
        method: 'POST',
        body: JSON.stringify(records),
      })
    ).status,
    201,
  )
  assert.equal(
    (
      await fixtures.adminFetch('/rest/v1/study_logs', {
        method: 'POST',
        body: JSON.stringify({
          user_id: other.id,
          subject: '비공개 과목',
          content: '다른 사람의 비밀',
          duration_min: 720,
        }),
      })
    ).status,
    201,
  )
  assert.equal(
    (
      await fixtures.adminFetch('/rest/v1/quizzes', {
        method: 'POST',
        body: JSON.stringify({
          user_id: user.id,
          study_log_id: records[1].id,
          questions: [{}],
          model: 'local-test',
        }),
      })
    ).status,
    201,
  )

  page = await browser.newPage({ viewport: { width: 1440, height: 900 }, acceptDownloads: true })
  const login = async (who) => {
    await page.goto(`${app.baseUrl}/logs`)
    await page.waitForURL('**/login')
    await page.fill('input[name="email"]', who.email)
    await page.fill('input[name="password"]', who.password)
    await page.click('button[type="submit"]')
    await page.waitForURL('**/logs')
  }
  await login(user)
  await page.getByText('검색 결과 전체 34개').waitFor()
  await page.getByText('현재 표시 30개').waitFor()
  assert.equal(await page.getByText('비공개 과목').count(), 0)
  await page.getByRole('button', { name: /이전 기록 더 보기/ }).click()
  await page.getByText('현재 표시 34개').waitFor()
  await page.getByRole('searchbox', { name: '기록 검색' }).fill('  English  ')
  await page.getByText('검색 결과 전체 1개').waitFor()
  await page.getByRole('button', { name: '검색 초기화' }).click()
  await page.getByText('검색 결과 전체 34개').waitFor()
  await page.getByLabel('과목').selectOption('영어')
  await page.getByLabel('AI 퀴즈').selectOption('yes')
  await page.getByLabel('학습 계획').selectOption('yes')
  await page.getByText('검색 결과 전체 1개').waitFor()
  await page.getByLabel('기간').selectOption('custom')
  await page.getByLabel('시작일').fill('2027-01-02')
  await page.getByLabel('종료일').fill('2027-01-02')
  await page.getByText('검색 결과 전체 1개').waitFor()
  await page.getByLabel('정렬').selectOption('longest')
  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: '검색 결과 CSV' }).click()
  const download = await downloadPromise
  const csv = await (await import('node:fs/promises')).readFile(await download.path(), 'utf8')
  assert(csv.startsWith('\uFEFF'))
  assert(csv.includes('복습 계획'))
  assert(csv.includes('"=SUM(1,2), ""English""\n두 번째 줄"') === false) // formula prefix required
  assert(csv.includes('"\'=SUM(1,2), ""English""\n두 번째 줄"'))
  assert(!csv.includes('비공개 과목'))
  const allDownloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: '전체 기록 CSV' }).click()
  const allDownload = await allDownloadPromise
  const allCsv = await (await import('node:fs/promises')).readFile(await allDownload.path(), 'utf8')
  assert(allCsv.startsWith('\uFEFF'))
  assert(allCsv.includes('검색 대상 33'))
  assert(allCsv.includes('복습 계획'))
  assert(!allCsv.includes('비공개 과목'))
  await page.getByRole('button', { name: '필터 초기화' }).click()
  await page.getByText('검색 결과 전체 34개').waitFor()
  await page.getByLabel('정렬').selectOption('oldest')
  await page.getByText('검색 결과 전체 34개').waitFor()
  await page.getByRole('searchbox', { name: '기록 검색' }).fill('존재하지 않는 검색어')
  await page.getByText('검색 결과가 없어요').waitFor()
  let fail = true
  await page.route('**/rest/v1/rpc/study_log_search', async (route) => {
    if (fail)
      await route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: '{"message":"offline"}',
      })
    else await route.continue()
  })
  await page.reload()
  await page.getByText('기록을 불러오지 못했어요').waitFor()
  fail = false
  await page.getByRole('button', { name: '다시 불러오기' }).click()
  await page.getByText('검색 결과 전체 34개').waitFor()
  await page.getByRole('searchbox', { name: '기록 검색' }).fill('검색 대상 1')
  await page.getByRole('searchbox', { name: '기록 검색' }).fill('English')
  await page.getByText('검색 결과 전체 1개').waitFor()
  for (const width of [1440, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 })
    await page.getByRole('searchbox', { name: '기록 검색' }).focus()
    assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('type')), 'search')
    await page.getByRole('button', { name: '필터 초기화' }).click()
    await page.getByLabel('기간').selectOption('custom')
    await page.getByLabel('시작일').fill('2027-01-02')
    await page.getByLabel('종료일').fill('2027-01-02')
    await page.getByLabel('과목').selectOption('긴'.repeat(40))
    await page.getByLabel('AI 퀴즈').selectOption('no')
    await page.getByLabel('학습 계획').selectOption('no')
    await page.getByLabel('정렬').selectOption('shortest')
    await page.getByText('검색 결과 전체 1개').waitFor()
    await page.getByRole('heading', { name: '긴'.repeat(40) }).waitFor()
    const overflow = await page.evaluate(() => ({
      documentWidth: document.documentElement.scrollWidth,
      viewportWidth: innerWidth,
      elements: [...document.querySelectorAll('body *')]
        .filter((element) => element.getBoundingClientRect().right > innerWidth + 1)
        .slice(0, 8)
        .map((element) => ({
          tag: element.tagName,
          className: element.className?.toString().slice(0, 80),
          text: element.textContent?.slice(0, 35),
          right: Math.round(element.getBoundingClientRect().right),
        })),
    }))
    assert.equal(
      overflow.documentWidth > width,
      false,
      `overflow at ${width}: ${JSON.stringify(overflow)}`,
    )
  }
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.getByRole('button', { name: /내 계정/ }).click()
  await page.getByRole('menuitem', { name: '로그아웃' }).click()
  await login(other)
  await page.getByText('검색 결과 전체 1개').waitFor()
  assert.equal(await page.getByText('영어', { exact: true }).count(), 0)
  console.log('PASS study log management browser E2E')
} finally {
  await page?.close()
  await browser.close()
  await app.stop()
  await fixtures.cleanup()
}
