import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright-core'
import {
  createFixtureManager,
  ensureAppServer,
  resolveChromiumExecutable,
  resolveLocalSupabaseConfig,
} from '../tests/e2e/helpers.mjs'

// Run from the app version under inspection. The resulting directory is ignored by Git.
const phase = process.argv[2] || 'before'
const config = resolveLocalSupabaseConfig()
const fixtures = createFixtureManager(config)
const output = path.join(process.cwd(), 'test-results', 'step8', `${phase}-${fixtures.runId}`)
fs.mkdirSync(output, { recursive: true })
const server = await ensureAppServer(config, phase === 'before' ? 5186 : 5187)
const browser = await chromium.launch({
  executablePath: resolveChromiumExecutable(chromium),
  headless: true,
})
const widths = [1920, 1440, 1024, 768, 390, 375, 320]
const findings = []
let checks = 0

async function rpc(user, name, args) {
  const response = await fetch(`${config.apiUrl}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: {
      apikey: config.anonKey,
      Authorization: `Bearer ${user.token}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify(args),
  })
  const data = await response.json()
  assert.ok(response.ok, `${name}: ${JSON.stringify(data)}`)
  return Array.isArray(data) ? data[0] : data
}

try {
  const user = await fixtures.createUser('visual', '긴닉네임테스트사용자')
  const room = await rpc(user, 'create_room', {
    p_name: '긴 방 이름을 확인하는 집중 학습 공간',
    p_max_members: 4,
  })
  const logResult = await fixtures.adminFetch('/rest/v1/study_logs', {
    method: 'POST',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify([
      {
        user_id: user.id,
        room_id: room.id,
        subject: '오늘의 학습',
        content: '반응형 화면과 복습 흐름을 점검합니다.',
        duration_min: 75,
      },
    ]),
  })
  assert.equal(logResult.status, 201)
  const quizResult = await fixtures.adminFetch('/rest/v1/quizzes', {
    method: 'POST',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify([
      {
        user_id: user.id,
        study_log_id: logResult.data[0].id,
        model: 'local-visual-fixture',
        questions: [
          {
            question: '오늘 확인할 핵심 개념은 무엇인가요?',
            choices: ['화면 가독성', '임의의 수치', '데이터 삭제', '운영 API'],
            answer_index: 0,
            explanation: '화면 가독성을 확인합니다.',
          },
        ],
      },
    ]),
  })
  assert.equal(quizResult.status, 201)

  const context = await browser.newContext()
  const page = await context.newPage()
  const failedResponses = []
  page.on('response', (response) => {
    if (response.status() >= 400)
      failedResponses.push({ status: response.status(), url: response.url().split('?')[0] })
  })
  const pages = [
    ['login', '/login', false],
    ['signup', '/signup', false],
    ['dashboard', '/', true],
    ['room', `/rooms/${room.id}`, true],
    ['logs', '/logs', true],
    ['quiz', `/quiz/${quizResult.data[0].id}`, true],
  ]
  if (phase === 'integration') {
    pages.push(['account', '/account', true], ['privacy', '/privacy', false])
  }
  for (const [name, route, auth] of pages) {
    if (name === 'dashboard') {
      await page.goto(`${server.baseUrl}/login`, { waitUntil: 'networkidle' })
      await page.locator('input[name=email]').fill(user.email)
      await page.locator('input[name=password]').fill(user.password)
      await page.locator('button[type=submit]').click()
      await page.waitForURL(`${server.baseUrl}/`)
    } else {
      await page.goto(`${server.baseUrl}${route}`, { waitUntil: 'networkidle' })
    }
    await page.locator('h1').first().waitFor({ timeout: 15000 })
    if (auth && new URL(page.url()).pathname !== route)
      throw new Error(`${name} redirected to ${page.url()}`)
    await page.waitForTimeout(400)
    for (const width of widths) {
      await page.setViewportSize({ width, height: 820 })
      await page.waitForTimeout(100)
      const metrics = await page.evaluate(() => ({
        viewport: document.documentElement.clientWidth,
        scroll: document.documentElement.scrollWidth,
        title: document.querySelector('h1')?.textContent || '',
        url: location.pathname,
      }))
      findings.push({
        page: name,
        width,
        ...metrics,
        horizontalOverflow: metrics.scroll > metrics.viewport + 1,
      })
      assert.ok(metrics.title, `${name} ${width}px has no page heading`)
      assert.ok(
        metrics.scroll <= metrics.viewport + 1,
        `${name} ${width}px has horizontal overflow`,
      )
      checks += 2
      if (name === 'room' && width === 320) {
        const titleFits = await page.locator('h1').evaluate((element) => {
          const box = element.getBoundingClientRect()
          return box.left >= 0 && box.right <= document.documentElement.clientWidth + 1
        })
        assert.ok(titleFits, 'SR-11: room title exceeds 320px viewport')
        checks++
      }
      if (name === 'login' && width === 390 && phase === 'after') {
        await page.getByRole('button', { name: '비밀번호 보기' }).click()
        assert.equal(await page.locator('input[name=password]').getAttribute('type'), 'text')
        await page.getByRole('button', { name: '비밀번호 숨기기' }).click()
        checks++
      }
      await page.screenshot({ path: path.join(output, `${name}-${width}.png`), fullPage: true })
    }
  }
  fs.writeFileSync(path.join(output, 'metrics.json'), JSON.stringify(findings, null, 2))
  fs.writeFileSync(
    path.join(output, 'failed-responses.json'),
    JSON.stringify(failedResponses, null, 2),
  )
  console.log(
    JSON.stringify({
      output,
      checks,
      overflows: findings.filter((x) => x.horizontalOverflow),
      failedResponses,
    }),
  )
  await context.close()
} finally {
  await browser.close()
  await server.stop()
  await fixtures.cleanup()
}
