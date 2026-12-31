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
const app = await ensureAppServer(config, 5178)
const executablePath = resolveChromiumExecutable(chromium)
const browser = await chromium.launch({
  headless: true,
  ...(executablePath ? { executablePath } : {}),
})
const shots = path.resolve('test-results', 'study-planner', fixtures.runId)
fs.mkdirSync(shots, { recursive: true })
const today = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Seoul',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
}).format(new Date())
const yesterday = new Date(Date.parse(`${today}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10)
let page
async function login(user) {
  await page.goto(`${app.baseUrl}/planner`)
  await page.waitForURL('**/login')
  await page.fill('input[name="email"]', user.email)
  await page.fill('input[name="password"]', user.password)
  await page.click('button[type="submit"]')
  await page.waitForURL('**/planner')
  await page.getByRole('heading', { name: '학습 계획' }).waitFor()
}
async function saveForm() {
  await page.getByRole('dialog').getByRole('button', { name: '저장' }).click()
  await page.getByRole('dialog').waitFor({ state: 'hidden' })
}
try {
  const owner = await fixtures.createUser('planner-browser', '계획 사용자')
  const other = await fixtures.createUser('planner-browser-other', '다른 사용자')
  page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await login(owner)
  await page.getByText('계획 없음').first().waitFor()
  await page.getByRole('button', { name: '할 일 추가' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('제목').fill('수학 복습 계획')
  await dialog.getByLabel('과목').fill('수학')
  await dialog.getByLabel('상세 설명').fill('분수 문제 연습')
  await dialog.getByLabel('예상 시간(분)').fill('40')
  await page.route('**/rest/v1/rpc/save_study_plan', (route) => route.abort())
  await dialog.getByRole('button', { name: '저장' }).click()
  await dialog.getByRole('alert').getByText('계획을 저장하지 못했어요.').waitFor()
  await page.unroute('**/rest/v1/rpc/save_study_plan')
  await saveForm()
  await page.getByText('수학 복습 계획').waitFor()
  await page.getByText('0/1개').first().waitFor()
  await page.screenshot({ path: path.join(shots, 'planner-1440.png'), fullPage: true })
  await page.route('**/rest/v1/rpc/save_study_plan', (route) => route.abort())
  await page.getByRole('button', { name: '완료 처리' }).click()
  await page.getByRole('alert').getByText('계획을 저장하지 못했어요.').waitFor()
  await page.getByRole('button', { name: '완료 처리' }).waitFor()
  await page.unroute('**/rest/v1/rpc/save_study_plan')
  await page.getByRole('button', { name: '완료 처리' }).click()
  await page.getByRole('button', { name: '완료 취소' }).waitFor()
  await page.getByText('1/1개').first().waitFor()
  await page.getByText('실제 학습 시간', { exact: true }).waitFor()
  await page.getByText('0분', { exact: true }).first().waitFor()
  await page.getByRole('button', { name: '완료 취소' }).click()
  await page.getByRole('button', { name: '완료 처리' }).waitFor()
  await page.getByRole('button', { name: '수정' }).click()
  await dialog.getByLabel('제목').fill('수학 심화 계획')
  await saveForm()
  await page.getByText('수학 심화 계획').waitFor()
  await page.getByLabel('과목 필터').fill('국어')
  await page.getByText('선택한 날짜와 조건에 맞는 계획이 없어요.').waitFor()
  await page.getByLabel('과목 필터').fill('수학')
  await page.getByLabel('우선순위 필터').selectOption('2')
  await page.getByLabel('완료 상태 필터').selectOption('open')
  await page.getByText('수학 심화 계획').waitFor()
  await page.getByLabel('과목 필터').fill('')
  await page.getByLabel('우선순위 필터').selectOption('')
  await page.getByLabel('완료 상태 필터').selectOption('')
  await page.getByRole('button', { name: '할 일 추가' }).click()
  await dialog.getByLabel('제목').fill('지난 계획')
  await dialog.getByLabel('과목').fill('영어')
  await dialog.getByLabel('예정 날짜').fill(yesterday)
  await saveForm()
  await page.getByRole('heading', { name: '지난 미완료 계획' }).waitFor()
  await page.getByText('지난 계획').first().waitFor()
  await page.getByRole('button', { name: '다음 날짜로 이동' }).last().click()
  await page.getByText('지난 미완료 계획이 없어요.').waitFor()
  await page.getByRole('button', { name: '이전 주' }).click()
  await page.getByRole('button', { name: '다음 주' }).click()
  await page.getByRole('button', { name: today }).click()
  await page
    .locator('li')
    .filter({ hasText: '수학 심화 계획' })
    .getByRole('link', { name: '이 계획으로 기록 쓰기' })
    .click()
  await page.waitForURL('**/logs')
  const logDialog = page.getByRole('dialog')
  await logDialog.getByLabel('과목·주제').fill('수학')
  await logDialog.getByLabel('공부한 내용').fill('연결된 실제 학습')
  await logDialog.getByLabel('공부 시간').fill('25')
  assert.notEqual(await logDialog.getByLabel('관련 학습 계획 (선택)').inputValue(), '')
  await logDialog.getByRole('button', { name: '기록 남기기' }).click()
  await logDialog.waitFor({ state: 'hidden' })
  await page.getByRole('link', { name: '학습 계획 보기' }).click()
  await page.waitForURL('**/planner')
  await page.getByText('연결된 실제 기록 25분').first().waitFor()
  await page.getByRole('link', { name: '복습 관리로 이동' }).click()
  await page.waitForURL('**/review')
  await page.goto(`${app.baseUrl}/planner`)
  await page.getByText('수학 심화 계획').waitFor()
  for (const width of [1440, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 850 })
    await page.screenshot({ path: path.join(shots, `planner-${width}.png`), fullPage: true })
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
      `horizontal overflow at ${width}px`,
    )
  }
  await page
    .locator('li')
    .filter({ hasText: '수학 심화 계획' })
    .getByRole('button', { name: '삭제' })
    .click()
  await page.route('**/rest/v1/rpc/delete_study_plan', (route) => route.abort())
  await page
    .getByRole('dialog', { name: '이 계획을 지울까요?' })
    .getByRole('button', { name: '삭제' })
    .click()
  await page.getByRole('dialog', { name: '이 계획을 지울까요?' }).getByRole('alert').waitFor()
  await page.unroute('**/rest/v1/rpc/delete_study_plan')
  await page
    .getByRole('dialog', { name: '이 계획을 지울까요?' })
    .getByRole('button', { name: '삭제' })
    .click()
  await page.getByText('수학 심화 계획').waitFor({ state: 'hidden' })
  const preserved = await fixtures.adminFetch(
    `/rest/v1/study_logs?select=content,plan_id&user_id=eq.${owner.id}&content=eq.연결된 실제 학습`,
  )
  assert.deepEqual(
    preserved.data.map((row) => row.plan_id),
    [null],
    'plan delete preserves log',
  )
  await page.getByRole('button', { name: /내 계정/ }).click()
  await page.getByRole('menuitem', { name: '로그아웃' }).click()
  await page.waitForURL('**/login')
  await page.locator('input[name="email"]').waitFor()
  await login(other)
  await page.getByText('계획 없음').first().waitFor()
  assert.equal(
    await page.getByText('지난 계획', { exact: true }).count(),
    0,
    'account switch isolates plan data',
  )
  await page.screenshot({ path: path.join(shots, 'planner-empty.png'), fullPage: true })
  await page.route('**/rest/v1/rpc/study_planner_days', (route) => route.abort())
  await page.reload()
  await page.getByRole('alert').getByText('계획을 불러오지 못했어요.').waitFor()
  await page.screenshot({ path: path.join(shots, 'planner-error.png'), fullPage: true })
  assert.deepEqual(errors, [], 'browser render errors')
  console.log(
    `PASS planner Chromium: CRUD, completion, filters, move, linked log, review, account switch, error/empty, 1440/768/390/320; shots ${shots}`,
  )
} finally {
  await browser.close()
  await app.stop()
  await fixtures.cleanup()
}
