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
const app = await ensureAppServer(config, 5177)
const executablePath = resolveChromiumExecutable(chromium)
const browser = await chromium.launch({
  headless: true,
  ...(executablePath ? { executablePath } : {}),
})
const shots = path.resolve('test-results', 'quiz-review', fixtures.runId)
fs.mkdirSync(shots, { recursive: true })
let page
try {
  const user = await fixtures.createUser('review', '복습 사용자')
  const empty = await fixtures.createUser('review-empty', '빈 복습 사용자')
  const log = await fixtures.adminFetch('/rest/v1/study_logs?select=id', {
    method: 'POST',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify({
      user_id: user.id,
      subject: '수학',
      content: '분수 공부',
      duration_min: 20,
    }),
  })
  assert.equal(log.status, 201, JSON.stringify(log.data))
  const quiz = await fixtures.adminFetch('/rest/v1/quizzes?select=id', {
    method: 'POST',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify({
      user_id: user.id,
      study_log_id: log.data[0].id,
      model: 'fixture',
      questions: [
        {
          question: '긴 문제: '.repeat(40),
          choices: ['오답', '정답', '다른 답', '기타'],
          answer_index: 1,
          explanation: '긴 해설: '.repeat(40),
        },
        {
          question: '두 번째 문제',
          choices: ['하나', '둘', '셋', '넷'],
          answer_index: 2,
          explanation: '셋이 정답입니다.',
        },
      ],
    }),
  })
  assert.equal(quiz.status, 201, JSON.stringify(quiz.data))
  const quizId = quiz.data[0].id
  page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(`${app.baseUrl}/quiz/${quizId}`)
  await page.waitForURL('**/login')
  await page.fill('input[name="email"]', user.email)
  await page.fill('input[name="password"]', user.password)
  await page.click('button[type="submit"]')
  await page.waitForURL(`**/quiz/${quizId}`)
  await page.getByRole('button', { name: /오답/ }).first().click()
  await page.getByRole('button', { name: '다음 문제' }).click()
  await page.getByRole('button', { name: /셋/ }).first().click()
  await page.getByRole('button', { name: '결과 보기' }).click()
  await page.getByText('2문제 중 1개 · 50%').waitFor()
  await page.getByText('첫 풀이').first().waitFor()
  await page.getByRole('link', { name: '오답노트 보기' }).click()
  await page.waitForURL('**/review')
  await page.getByText('전체 풀이').waitFor()
  await page.getByText('1회', { exact: true }).first().waitFor()
  await page.screenshot({ path: path.join(shots, 'review-desktop-1440.png'), fullPage: true })
  await page.getByRole('combobox', { name: '복습 상태 필터' }).selectOption('all')
  await page.getByText('긴 문제:', { exact: false }).first().waitFor()
  await page.getByRole('combobox', { name: '과목 필터' }).selectOption('수학')
  await page.screenshot({ path: path.join(shots, 'review-note-desktop-1440.png'), fullPage: true })
  await page.getByRole('link', { name: '이 문제 다시 풀기' }).click()
  await page.getByText('문제 1 / 1').waitFor()
  await page.getByRole('button', { name: /정답/ }).first().click()
  await page.getByRole('button', { name: '결과 보기' }).click()
  await page.getByText('1문제 중 1개 · 100%').waitFor()
  await page.getByText('반복 풀이').first().waitFor()
  await page.goto(`${app.baseUrl}/review`)
  await page.getByText('2회', { exact: true }).first().waitFor()
  await page.getByRole('combobox', { name: '복습 상태 필터' }).selectOption('all')
  await page.getByRole('button', { name: '복습 완료 처리' }).click()
  await page.getByText('복습 완료 · 오답 1회').waitFor()
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 800 })
    await page.screenshot({ path: path.join(shots, `review-mobile-${width}.png`), fullPage: true })
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
      `horizontal overflow at ${width}px`,
    )
  }
  const usage = await fixtures.adminFetch(`/rest/v1/ai_usage?select=count&user_id=eq.${user.id}`)
  assert.deepEqual(usage.data, [], 'replay did not consume AI quota')
  const emptyPage = await browser.newPage({ viewport: { width: 390, height: 800 } })
  await emptyPage.goto(`${app.baseUrl}/review`)
  await emptyPage.waitForURL('**/login')
  await emptyPage.fill('input[name="email"]', empty.email)
  await emptyPage.fill('input[name="password"]', empty.password)
  await emptyPage.click('button[type="submit"]')
  await emptyPage.waitForURL('**/review')
  await emptyPage.getByText('아직 풀이 이력이 없어요.').waitFor()
  await emptyPage.screenshot({ path: path.join(shots, 'review-empty.png'), fullPage: true })
  await emptyPage.route('**/rest/v1/rpc/quiz_review_summary', (route) => route.abort())
  await emptyPage.reload()
  await emptyPage.getByRole('alert').getByText('복습 현황을 불러오지 못했어요.').waitFor()
  await emptyPage.screenshot({ path: path.join(shots, 'review-error.png'), fullPage: true })
  assert.deepEqual(errors, [], 'browser render errors')
  console.log(
    `PASS quiz review browser: saved result, retry, filters, status, empty/error, 1440/390/320; screenshots: ${shots}`,
  )
} catch (error) {
  if (page)
    await page.screenshot({ path: path.join(shots, 'failure.png'), fullPage: true }).catch(() => {})
  throw error
} finally {
  await browser.close()
  await app.stop()
  await fixtures.cleanup()
}
