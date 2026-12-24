/**
 * 로컬 브라우저 E2E·통합 테스트 공용 유틸리티.
 * - 로컬 Supabase(127.0.0.1 / localhost)만 허용해 운영 환경 오접근을 원천 차단한다.
 * - 키·토큰·개인 절대경로를 코드에 하드코딩하지 않고 `supabase status` 또는 환경변수에서 읽는다.
 * - 실행별 고유 테스트 계정을 생성하고 종료 시 해당 실행에서 만든 계정만 정리한다.
 */

import { execSync, spawn } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

function assertLocalUrl(urlString, label) {
  const parsed = new URL(urlString)
  const allowed = parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost'
  if (!allowed) {
    throw new Error(
      `Refusing non-local ${label} (${parsed.hostname}). Tests must run locally only.`,
    )
  }
}

/** 로컬 Supabase 접속 정보를 환경변수 또는 `npx supabase status` 출력에서 읽는다. */
export function resolveLocalSupabaseConfig() {
  if (
    process.env.SUPABASE_API_URL &&
    process.env.SUPABASE_ANON_KEY &&
    process.env.SUPABASE_SERVICE_ROLE_KEY
  ) {
    assertLocalUrl(process.env.SUPABASE_API_URL, 'SUPABASE_API_URL')
    return {
      apiUrl: process.env.SUPABASE_API_URL.replace(/\/+$/, ''),
      anonKey: process.env.SUPABASE_ANON_KEY,
      publishableKey: process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY,
      serviceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY,
    }
  }

  const raw = execSync('npx supabase status --output json', {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  const jsonStart = raw.indexOf('{')
  const jsonEnd = raw.lastIndexOf('}')
  if (jsonStart === -1 || jsonEnd === -1) {
    throw new Error(
      'Could not parse JSON from `npx supabase status --output json`. Is local Supabase running?',
    )
  }
  const status = JSON.parse(raw.slice(jsonStart, jsonEnd + 1))
  const apiUrl = (status.API_URL ?? '').replace(/\/+$/, '')
  assertLocalUrl(apiUrl, 'API_URL')
  if (!status.ANON_KEY || !status.SERVICE_ROLE_KEY) {
    throw new Error('Local Supabase ANON_KEY or SERVICE_ROLE_KEY missing from `supabase status`.')
  }
  return {
    apiUrl,
    anonKey: status.ANON_KEY,
    publishableKey: status.PUBLISHABLE_KEY || status.ANON_KEY,
    serviceRoleKey: status.SERVICE_ROLE_KEY,
  }
}

/** Playwright Chromium 실행 파일 경로를 환경 독립적으로 찾는다. */
export function resolveChromiumExecutable(chromium) {
  if (process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?.trim()) {
    return process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH.trim()
  }
  try {
    const bundled = chromium.executablePath()
    if (bundled && fs.existsSync(bundled)) return bundled
  } catch {
    // fall through to cached ms-playwright lookup
  }

  const cacheRoots = [
    process.env.PLAYWRIGHT_BROWSERS_PATH,
    process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'ms-playwright') : null,
    path.join(os.homedir(), '.cache', 'ms-playwright'),
    path.join(os.homedir(), 'Library', 'Caches', 'ms-playwright'),
  ].filter(Boolean)

  for (const root of cacheRoots) {
    if (!fs.existsSync(root)) continue
    const dirs = fs
      .readdirSync(root)
      .filter((d) => d.startsWith('chromium-'))
      .sort()
      .reverse()
    for (const dir of dirs) {
      const candidates = [
        path.join(root, dir, 'chrome-win64', 'chrome.exe'),
        path.join(root, dir, 'chrome-win', 'chrome.exe'),
        path.join(root, dir, 'chrome-linux', 'chrome'),
        path.join(root, dir, 'chrome-linux64', 'chrome'),
        path.join(root, dir, 'chrome-mac', 'Chromium.app', 'Contents', 'MacOS', 'Chromium'),
      ]
      for (const c of candidates) {
        if (fs.existsSync(c)) return c
      }
    }
  }
  return undefined
}

async function isHttpReady(url) {
  try {
    const res = await fetch(url)
    return res.ok
  } catch {
    return false
  }
}

/** 필요하면 로컬 Vite 개발 서버를 임시 기동하고, 종료 콜백을 반환한다. */
export async function ensureAppServer(supabaseConfig, port = 5175) {
  if (process.env.E2E_BASE_URL?.trim()) {
    const baseUrl = process.env.E2E_BASE_URL.trim().replace(/\/+$/, '')
    assertLocalUrl(baseUrl, 'E2E_BASE_URL')
    return { baseUrl, stop: async () => {} }
  }

  const baseUrl = `http://127.0.0.1:${port}`
  if (await isHttpReady(baseUrl)) {
    throw new Error(
      `E2E port ${port} is already serving HTTP; set E2E_BASE_URL explicitly to reuse it.`,
    )
  }
  const isWin = process.platform === 'win32'
  const child = spawn(
    isWin ? 'cmd.exe' : 'npx',
    isWin
      ? ['/c', 'npx', 'vite', '--host', '127.0.0.1', '--port', String(port), '--strictPort']
      : ['vite', '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
    {
      env: {
        ...process.env,
        VITE_SUPABASE_URL: supabaseConfig.apiUrl,
        VITE_SUPABASE_PUBLISHABLE_KEY: supabaseConfig.publishableKey,
      },
      stdio: 'pipe',
      detached: !isWin,
    },
  )

  async function stopCreatedServer() {
    if (!child.pid) return
    if (isWin) {
      await new Promise((resolve) => {
        const killer = spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], {
          stdio: 'ignore',
        })
        killer.once('exit', resolve)
        killer.once('error', resolve)
      })
    } else {
      // npx launches Vite as a child; terminate only this test's process group.
      try {
        process.kill(-child.pid, 'SIGTERM')
      } catch (error) {
        if (error.code !== 'ESRCH') throw error
      }
    }
  }

  let logs = ''
  child.stdout?.on('data', (d) => {
    logs += d.toString()
  })
  child.stderr?.on('data', (d) => {
    logs += d.toString()
  })

  for (let i = 0; i < 60; i++) {
    if (await isHttpReady(baseUrl)) {
      return {
        baseUrl,
        stop: stopCreatedServer,
      }
    }
    await new Promise((r) => setTimeout(r, 250))
  }

  await stopCreatedServer()
  throw new Error(`Vite server did not start on ${baseUrl}:\n${logs}`)
}

/** 테스트별 사용자 생성·정리 헬퍼 */
export function createFixtureManager(config) {
  const runId = `${Date.now()}-${crypto.randomBytes(3).toString('hex')}`
  const userIds = []
  const signupEmails = []

  async function adminFetch(urlPath, init = {}) {
    const res = await fetch(`${config.apiUrl}${urlPath}`, {
      ...init,
      headers: {
        apikey: config.serviceRoleKey,
        Authorization: `Bearer ${config.serviceRoleKey}`,
        'content-type': 'application/json',
        ...(init.headers ?? {}),
      },
    })
    const text = await res.text()
    let data = null
    try {
      data = text ? JSON.parse(text) : null
    } catch {
      data = text
    }
    return { status: res.status, data }
  }

  async function createUser(label, nickname) {
    const email = `e2e-${label}-${runId}@test.local`
    const password = `Pw-${crypto.randomBytes(6).toString('hex')}!1`
    const created = await adminFetch('/auth/v1/admin/users', {
      method: 'POST',
      body: JSON.stringify({
        email,
        password,
        email_confirm: true,
        user_metadata: { nickname },
      }),
    })
    if (created.status !== 200 || !created.data?.id) {
      throw new Error(`Failed to create test user (${label}): HTTP ${created.status}`)
    }
    userIds.push(created.data.id)

    const tokenRes = await fetch(`${config.apiUrl}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: { apikey: config.anonKey, 'content-type': 'application/json' },
      body: JSON.stringify({ email, password }),
    })
    const tokenJson = await tokenRes.json()
    if (tokenRes.status !== 200 || !tokenJson.access_token) {
      throw new Error(`Failed to obtain token for test user (${label}): HTTP ${tokenRes.status}`)
    }
    return { id: created.data.id, email, password, nickname, token: tokenJson.access_token }
  }

  async function registerUserByEmail(email) {
    const listed = await adminFetch(`/auth/v1/admin/users?page=1&per_page=200`)
    const users = listed.data?.users ?? []
    const found = users.find((u) => u.email === email)
    if (found?.id && !userIds.includes(found.id)) userIds.push(found.id)
  }

  async function cleanup() {
    for (const email of signupEmails) await registerUserByEmail(email)
    const failed = []
    for (const id of userIds) {
      try {
        const result = await adminFetch(`/auth/v1/admin/users/${id}`, { method: 'DELETE' })
        if (result.status !== 200 && result.status !== 204) failed.push(id)
      } catch {
        failed.push(id)
      }
    }
    if (failed.length)
      throw new Error(`Failed to clean up ${failed.length} E2E test users from this run`)
  }

  return {
    runId,
    createUser,
    registerUserByEmail,
    trackSignupEmail: (email) => signupEmails.push(email),
    adminFetch,
    cleanup,
  }
}

export async function saveFailureScreenshot(page, name, runId) {
  try {
    const dir = path.join(process.cwd(), 'test-results', 'e2e', runId)
    fs.mkdirSync(dir, { recursive: true })
    const safe = name.replace(/[^a-zA-Z0-9_-]/g, '_')
    await page.screenshot({ path: path.join(dir, `${safe}.png`), fullPage: true })
  } catch {
    // ignore screenshot failure
  }
}
