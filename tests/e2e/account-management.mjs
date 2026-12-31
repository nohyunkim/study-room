/** Real browser + isolated Supabase Auth + Mailpit. Never print recovery URLs or credentials. */
import assert from 'node:assert/strict'
import { execFileSync, execSync } from 'node:child_process'
import { createClient } from '@supabase/supabase-js'
import { chromium } from 'playwright-core'
import { createFixtureManager, ensureAppServer, resolveChromiumExecutable } from './helpers.mjs'

const status = JSON.parse(execSync('npx supabase status --output json', { encoding: 'utf8' }))
const apiUrl = status.API_URL
const mailUrl = status.MAILPIT_URL || 'http://127.0.0.1:54324'
for (const value of [apiUrl, mailUrl])
  assert.ok(['localhost', '127.0.0.1'].includes(new URL(value).hostname), 'local services only')
const config = {
  apiUrl,
  anonKey: status.ANON_KEY,
  publishableKey: status.PUBLISHABLE_KEY || status.ANON_KEY,
  serviceRoleKey: status.SERVICE_ROLE_KEY,
}
const fixtures = createFixtureManager(config)
let app
let browser

async function login(page, user, password = user.password) {
  await page.goto(`${app.baseUrl}/login`)
  await page.locator('input[name="email"]').fill(user.email)
  await page.locator('input[name="password"]').fill(password)
  await page.getByRole('button', { name: '로그인', exact: true }).click()
  await page.waitForURL(app.baseUrl + '/')
}

async function recoveryLink(email) {
  for (let i = 0; i < 40; i++) {
    const response = await fetch(`${mailUrl}/api/v1/messages`)
    assert.equal(response.status, 200, 'Mailpit API must be available')
    const list = await response.json()
    const summary = list.messages?.find((message) =>
      message.To?.some((recipient) => recipient.Address === email),
    )
    if (summary) {
      const detailResponse = await fetch(`${mailUrl}/api/v1/message/${summary.ID}`)
      assert.equal(detailResponse.status, 200)
      const detail = await detailResponse.json()
      const html = detail.HTML || detail.Text || ''
      const encoded = html.match(/https?:\/\/[^\s"'<>]+\/auth\/v1\/verify\?[^\s"'<>]+/i)?.[0]
      assert.ok(encoded, 'Mailpit email must contain a real Auth verification link')
      const link = encoded.replaceAll('&amp;', '&')
      assert.equal(new URL(link).origin, new URL(apiUrl).origin, 'local recovery link only')
      return link
    }
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
  throw new Error('Mailpit did not receive the recovery email')
}

function ageRecoveryLinkInIsolatedCI(userId) {
  assert.ok(process.env.CI, 'expiration mutation is restricted to a fresh CI runner')
  assert.match(userId, /^[0-9a-f-]{36}$/i)
  assert.ok(['localhost', '127.0.0.1'].includes(new URL(status.DB_URL).hostname))
  const port = new URL(status.DB_URL).port
  const containers = execFileSync(
    'docker',
    ['ps', '--filter', `publish=${port}`, '--format', '{{.ID}}'],
    { encoding: 'utf8' },
  )
    .trim()
    .split(/\s+/)
    .filter(Boolean)
  assert.equal(containers.length, 1, 'exactly one isolated CI database must be selected')
  execFileSync(
    'docker',
    [
      'exec',
      containers[0],
      'psql',
      '-U',
      'postgres',
      '-d',
      'postgres',
      '-v',
      'ON_ERROR_STOP=1',
      '-c',
      `update auth.users set recovery_sent_at = now() - interval '2 hours' where id = '${userId}'`,
    ],
    { stdio: 'pipe' },
  )
}

try {
  const owner = await fixtures.createUser('account-owner', 'BeforeName')
  const other = await fixtures.createUser('account-other', 'OtherName')
  app = await ensureAppServer(config, 5173)
  browser = await chromium.launch({
    executablePath: resolveChromiumExecutable(chromium),
    headless: true,
  })
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await context.newPage()

  await login(page, owner)
  await page.goto(`${app.baseUrl}/account`)
  await page.getByLabel('닉네임').fill('AfterName')
  await page.getByRole('button', { name: '변경사항 저장' }).click()
  await page.getByText('닉네임을 저장했어요.').waitFor()
  assert.equal(await page.getByLabel('가입 이메일').inputValue(), owner.email)
  await page.goto(app.baseUrl)
  await page.getByText('AfterName님, 어서 오세요').waitFor()

  const ownerApi = createClient(apiUrl, config.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const otherApi = createClient(apiUrl, config.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  assert.ifError(
    (await ownerApi.auth.signInWithPassword({ email: owner.email, password: owner.password }))
      .error,
  )
  assert.ifError(
    (await otherApi.auth.signInWithPassword({ email: other.email, password: other.password }))
      .error,
  )
  const { data: room, error: roomError } = await ownerApi.rpc('create_room', {
    p_name: 'Profile test room',
  })
  assert.ifError(roomError)
  assert.ifError((await otherApi.rpc('join_room_by_code', { p_code: room.invite_code })).error)
  assert.ifError(
    (await ownerApi.rpc('send_room_message', { p_room_id: room.id, p_body: 'Name history check' }))
      .error,
  )
  const otherContext = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const otherPage = await otherContext.newPage()
  await login(otherPage, other)
  await otherPage.goto(`${app.baseUrl}/rooms/${room.id}`)
  await otherPage.getByText('Name history check').waitFor()
  await page.goto(`${app.baseUrl}/account`)
  await page.getByLabel('닉네임').fill('FinalName')
  await page.getByRole('button', { name: '변경사항 저장' }).click()
  await page.getByText('닉네임을 저장했어요.').waitFor()
  await otherPage.getByText('FinalName', { exact: true }).first().waitFor()
  await otherPage.getByText('Name history check').waitFor()
  await otherContext.close()

  await page.goto(`${app.baseUrl}/account`)
  for (const width of [1440, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 })
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    )
    assert.equal(overflow, false, `account page must fit ${width}px`)
  }

  await page.getByLabel('현재 비밀번호').fill('incorrect-password')
  await page.getByLabel('새 비밀번호', { exact: true }).fill('Changed-password-123!')
  await page.getByLabel('새 비밀번호 확인').fill('Changed-password-123!')
  await page.getByRole('button', { name: '비밀번호 변경' }).click()
  await page.getByText('현재 비밀번호를 확인할 수 없어요.').waitFor()
  await page.getByLabel('현재 비밀번호').fill(owner.password)
  await page.getByRole('button', { name: '비밀번호 보기' }).click()
  assert.equal(await page.getByLabel('현재 비밀번호').getAttribute('type'), 'text')
  await page.getByRole('button', { name: '비밀번호 숨기기' }).click()
  await page.getByRole('button', { name: '비밀번호 변경' }).click()
  await page.getByText(/비밀번호가 변경됐어요/).waitFor()

  const verifier = createClient(apiUrl, config.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  assert.ok(
    (await verifier.auth.signInWithPassword({ email: owner.email, password: owner.password }))
      .error,
  )
  assert.ifError(
    (
      await verifier.auth.signInWithPassword({
        email: owner.email,
        password: 'Changed-password-123!',
      })
    ).error,
  )

  await page.goto(`${app.baseUrl}/forgot-password`)
  for (const width of [1440, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 })
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth),
      false,
      `recovery request page must fit ${width}px`,
    )
  }
  await page.getByLabel('이메일').fill(owner.email)
  const isRecoveryRequest = (url) => url.pathname === '/auth/v1/recover'
  await page.route(isRecoveryRequest, (route) => route.abort())
  await page.getByRole('button', { name: '복구 메일 요청' }).click()
  await page.getByText(/서버에 연결할 수 없어요/).waitFor()
  await page.unroute(isRecoveryRequest)
  await page.getByRole('button', { name: '복구 메일 요청' }).click()
  await page.getByText(/계정이 있다면 복구 안내 메일/).waitFor()
  assert.equal(await page.getByRole('button', { name: '다시 요청하기' }).isDisabled(), true)
  const link = await recoveryLink(owner.email)

  // A recovery link for owner must be checked even when another account is signed in.
  await page.goto(`${app.baseUrl}/account`)
  await page.getByRole('button', { name: '로그아웃' }).click()
  await page.waitForURL(`${app.baseUrl}/login`)
  await login(page, other)
  await page.goto(`${app.baseUrl}/reset-password`)
  await page.getByText(/복구 링크가 유효하지 않거나 만료/).waitFor()
  try {
    await page.goto(link)
  } catch {
    throw new Error('Local Auth recovery link navigation failed')
  }
  await page.waitForURL((url) => url.pathname === '/reset-password')
  await page.getByLabel('새 비밀번호', { exact: true }).waitFor()
  for (const width of [1440, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 })
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth),
      false,
      `reset page must fit ${width}px`,
    )
  }
  await page.reload()
  await page.getByLabel('새 비밀번호', { exact: true }).waitFor()
  await page.getByLabel('새 비밀번호', { exact: true }).fill('Recovered-password-456!')
  await page.getByLabel('새 비밀번호 확인').fill('Recovered-password-456!')
  await page.getByRole('button', { name: '새 비밀번호 저장' }).click()
  await page.waitForURL(`${app.baseUrl}/login`)
  assert.ok(
    (
      await verifier.auth.signInWithPassword({
        email: owner.email,
        password: 'Changed-password-123!',
      })
    ).error,
  )
  assert.ifError(
    (
      await verifier.auth.signInWithPassword({
        email: owner.email,
        password: 'Recovered-password-456!',
      })
    ).error,
  )
  try {
    await page.goto(link)
  } catch {
    throw new Error('Reused local Auth link navigation failed')
  }
  await page.waitForURL((url) => url.pathname === '/reset-password', {
    waitUntil: 'domcontentloaded',
  })
  await page.getByText(/복구 링크가 유효하지 않거나 만료/).waitFor()
  await page.goto(`${app.baseUrl}/reset-password#access_token=invalid&type=recovery`)
  await page.getByText(/복구 링크가 유효하지 않거나 만료/).waitFor()

  if (process.env.CI) {
    const expired = await fixtures.createUser('account-expired', 'ExpiredUser')
    const requestClient = createClient(apiUrl, config.anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    })
    assert.ifError(
      (
        await requestClient.auth.resetPasswordForEmail(expired.email, {
          redirectTo: `${app.baseUrl}/reset-password`,
        })
      ).error,
    )
    const expiredLink = await recoveryLink(expired.email)
    ageRecoveryLinkInIsolatedCI(expired.id)
    try {
      await page.goto(expiredLink)
    } catch {
      throw new Error('Expired local Auth link navigation failed')
    }
    await page.waitForURL((url) => url.pathname === '/reset-password')
    await page.getByText(/복구 링크가 유효하지 않거나 만료/).waitFor()
  }

  await login(page, other)
  await page.goto(`${app.baseUrl}/account`)
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find((value) => value.endsWith('-auth-token'))
    if (!key) throw new Error('Auth storage key is missing')
    const session = JSON.parse(localStorage.getItem(key))
    session.expires_at = 1
    localStorage.setItem(key, JSON.stringify(session))
  })
  await page.reload()
  await page.getByRole('heading', { name: '내 계정' }).waitFor()
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find((value) => value.endsWith('-auth-token'))
    if (!key) throw new Error('Refreshed Auth storage key is missing')
    const session = JSON.parse(localStorage.getItem(key))
    session.expires_at = 1
    session.refresh_token = 'invalid-refresh'
    localStorage.setItem(key, JSON.stringify(session))
  })
  await page.reload()
  await page.waitForURL(`${app.baseUrl}/login`)
  console.log('Account management browser + Mailpit recovery flow passed')
} finally {
  await browser?.close()
  await app?.stop()
  await fixtures.cleanup()
}
