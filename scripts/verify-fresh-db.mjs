/**
 * 격리된 신규 PostgreSQL 컨테이너에서 저장소의 전체 마이그레이션을 순차 적용하고
 * pgTAP 전체 테스트(및 선택적 로컬 DB 스키마 일치 비교)를 검증한다.
 *
 * 기존 로컬 Supabase DB 및 Docker 볼륨에는 일체 쓰기 작업을 수행하지 않는다.
 * 사용:
 *   node scripts/verify-fresh-db.mjs
 *   node scripts/verify-fresh-db.mjs --compare-live
 *   node scripts/verify-fresh-db.mjs --compare-live --allow-live-diff
 */

import { execFileSync, spawnSync } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

const cwd = process.cwd()
const compareLive = process.argv.includes('--compare-live')
const allowLiveDiff = process.argv.includes('--allow-live-diff')
const runTag = crypto.randomBytes(3).toString('hex')
const tmpContainer = `studyroom-fresh-db-${runTag}`
let createdContainer = false

function findRunningLocalDbContainer() {
  const r = spawnSync('docker', ['ps', '--filter', 'name=supabase_db_', '--format', '{{.Names}}'], {
    encoding: 'utf8',
  })
  if (r.status !== 0) return null
  const name = r.stdout.trim().split(/\r?\n/).find(Boolean)
  return name ?? null
}

function resolvePostgresImage(localDbContainer) {
  if (process.env.SUPABASE_POSTGRES_IMAGE?.trim()) {
    return process.env.SUPABASE_POSTGRES_IMAGE.trim()
  }
  if (localDbContainer) {
    const img = execFileSync(
      'docker',
      ['inspect', '--format', '{{.Config.Image}}', localDbContainer],
      {
        encoding: 'utf8',
      },
    ).trim()
    if (img) return img
  }
  return 'public.ecr.aws/supabase/postgres:17.12.0.006'
}

function psqlIn(container, sql, { stopOnError = true, extraArgs = [], user = 'postgres' } = {}) {
  return spawnSync(
    'docker',
    [
      'exec',
      '-i',
      container,
      'psql',
      '-h',
      '127.0.0.1',
      '-U',
      user,
      '-d',
      'postgres',
      '-v',
      `ON_ERROR_STOP=${stopOnError ? 1 : 0}`,
      ...extraArgs,
    ],
    { input: sql, encoding: 'utf8', maxBuffer: 25 * 1024 * 1024 },
  )
}

function normalizePgDump(raw) {
  return raw
    .split(/\r?\n/)
    .filter(
      (line) =>
        line.trim() !== '' &&
        !line.startsWith('--') &&
        !line.startsWith('\\restrict ') &&
        !line.startsWith('\\unrestrict '),
    )
    .join('\n')
}

const localDbContainer = findRunningLocalDbContainer()
const pgImage = resolvePostgresImage(localDbContainer)

if (compareLive && !localDbContainer) {
  console.error('ERROR: --compare-live requires a running local supabase_db_* container.')
  process.exit(1)
}

try {
  console.log(`Starting isolated ephemeral container ${tmpContainer} (${pgImage})...`)
  execFileSync('docker', [
    'run',
    '-d',
    '--rm',
    '--name',
    tmpContainer,
    '-e',
    'POSTGRES_PASSWORD=postgres',
    pgImage,
  ])
  createdContainer = true

  let ready = false
  for (let i = 0; i < 60; i++) {
    const r = psqlIn(tmpContainer, 'select 1;', { extraArgs: ['-tA'] })
    if (r.status === 0 && r.stdout.trim() === '1') {
      ready = true
      break
    }
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1000)
  }
  if (!ready) throw new Error('Isolated PostgreSQL container did not become ready within 60s')

  // Supabase GoTrue/Realtime 런타임이 초기 기동 시 준비하는 auth/realtime 기본 스키마 준비
  {
    // 기존 로컬 DB 스키마를 복사하지 않고 최소 Supabase 계약만 구성한다.
    const minimalBootstrap = `
      create schema if not exists auth;
      create schema if not exists realtime;
      create table if not exists auth.users (
        id uuid primary key,
        email text,
        raw_user_meta_data jsonb default '{}'::jsonb,
        aud text,
        role text,
        created_at timestamptz default now()
      );
      create or replace function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claims', true)::jsonb ->> 'sub', '')::uuid
      $$;
      create or replace function auth.role() returns text language sql stable as $$
        select coalesce(current_setting('request.jwt.claims', true)::jsonb ->> 'role', current_user)
      $$;
      create or replace function realtime.topic() returns text language sql stable as $$
        select nullif(current_setting('realtime.topic', true), '')
      $$;
    `
    const boot = psqlIn(tmpContainer, minimalBootstrap, {
      stopOnError: true,
      extraArgs: ['-q'],
      user: 'supabase_admin',
    })
    if (boot.status !== 0) throw new Error(`Bootstrap failed: ${boot.stderr}`)
  }

  const baseGrants = psqlIn(
    tmpContainer,
    `create schema if not exists realtime;
     create table if not exists realtime.messages (
       id uuid default gen_random_uuid() not null,
       topic text not null,
       extension text not null,
       payload jsonb,
       event text,
       private boolean default false,
       updated_at timestamp without time zone default now() not null,
       inserted_at timestamp without time zone default now() not null
     );
     grant usage on schema auth to anon, authenticated, service_role, postgres;
     grant execute on all functions in schema auth to anon, authenticated, service_role, postgres;
     grant all on schema auth, realtime to postgres;
     grant all on table realtime.messages to postgres;
     grant usage on schema realtime to anon, authenticated, service_role;
     grant execute on function realtime.topic() to authenticated;
     grant select, insert on table realtime.messages to authenticated;
     grant all on table auth.users to postgres;
     do $$ begin
       if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
         create publication supabase_realtime;
       end if;
     end $$;`,
    { stopOnError: true, extraArgs: ['-q'], user: 'supabase_admin' },
  )
  if (baseGrants.status !== 0) throw new Error(`Base schema grants failed: ${baseGrants.stderr}`)

  // 1. 저장소 마이그레이션 순차 적용
  const migDir = path.join(cwd, 'supabase', 'migrations')
  const migrations = fs
    .readdirSync(migDir)
    .filter((f) => f.endsWith('.sql'))
    .sort()
  if (migrations.length === 0) throw new Error('No migration SQL files found')
  console.log(`Applying ${migrations.length} migrations sequentially...`)
  for (const name of migrations) {
    const sql = fs.readFileSync(path.join(migDir, name), 'utf8')
    const r = psqlIn(tmpContainer, sql, { stopOnError: true, extraArgs: ['-q'], user: 'postgres' })
    if (r.status !== 0) throw new Error(`Migration failed [${name}]: ${r.stderr}`)
    console.log(`  OK: ${name}`)
  }

  // 2. 전체 pgTAP 테스트 실행
  const testDir = path.join(cwd, 'supabase', 'tests')
  const tests = fs
    .readdirSync(testDir)
    .filter((f) => f.endsWith('.sql'))
    .sort()
  if (tests.length === 0) throw new Error('No pgTAP SQL files found')
  console.log(`Running ${tests.length} pgTAP test files...`)
  let totalAssertions = 0
  for (const name of tests) {
    const sql = fs.readFileSync(path.join(testDir, name), 'utf8')
    const r = psqlIn(tmpContainer, sql, { stopOnError: true, extraArgs: ['-tA'], user: 'postgres' })
    if (r.status !== 0) throw new Error(`pgTAP error [${name}]: ${r.stderr}`)
    const lines = r.stdout.split(/\r?\n/)
    const okCount = lines.filter((l) => l.startsWith('ok ')).length
    const failCount = lines.filter((l) => l.startsWith('not ok ')).length
    if (failCount > 0) {
      throw new Error(`pgTAP failed (${failCount}) in ${name}\n${r.stdout}`)
    }
    totalAssertions += okCount
    console.log(`  PASS: ${name} (${okCount})`)
  }
  if (totalAssertions === 0) throw new Error('No pgTAP assertions were executed')
  console.log(
    `FRESH DB VERIFICATION PASSED: ${migrations.length} migrations, ${tests.length} files, ${totalAssertions} pgTAP assertions`,
  )

  // 3. 선택적 public 스키마 비교 (비결정적 pg_dump 토큰 제외)
  if (compareLive && localDbContainer) {
    const dumpPublic = (cid) =>
      normalizePgDump(
        execFileSync(
          'docker',
          [
            'exec',
            cid,
            'pg_dump',
            '-U',
            'postgres',
            '-d',
            'postgres',
            '--schema=public',
            '--schema-only',
            '--no-owner',
          ],
          { encoding: 'utf8', maxBuffer: 25 * 1024 * 1024 },
        ),
      )

    const liveSchema = dumpPublic(localDbContainer)
    const freshSchema = dumpPublic(tmpContainer)
    if (liveSchema === freshSchema) {
      console.log('PUBLIC SCHEMA PARITY: EXACT MATCH (0 non-comment SQL differences)')
    } else {
      const liveLines = liveSchema.split('\n')
      const freshLines = freshSchema.split('\n')
      const liveSet = new Set(liveLines)
      const freshSet = new Set(freshLines)
      const onlyLive = liveLines.filter((l) => !freshSet.has(l))
      const onlyFresh = freshLines.filter((l) => !liveSet.has(l))
      console.log(
        `PUBLIC SCHEMA DIFF (expected if local DB has extra unmerged branch migrations): onlyInLive=${onlyLive.length} lines, onlyInFresh=${onlyFresh.length} lines`,
      )
      if (onlyLive.length) console.log('  Sample onlyInLive:', onlyLive.slice(0, 10))
      if (onlyFresh.length) console.log('  Sample onlyInFresh:', onlyFresh.slice(0, 10))
      if (!allowLiveDiff) {
        throw new Error(
          'Fresh public schema differs from the running local DB; use --allow-live-diff only for a known unmerged branch migration',
        )
      }
    }
  }
} finally {
  if (createdContainer) {
    spawnSync('docker', ['rm', '-f', tmpContainer], { stdio: 'ignore' })
    console.log(`Cleaned up isolated container ${tmpContainer}`)
  }
}
