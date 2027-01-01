# StudyRoom

StudyRoom은 각자 공부하면서도 같은 방에 모여 집중할 수 있는 웹 서비스입니다. 공유 타이머와 실시간 좌석·채팅으로 함께 공부하는 감각을 만들고, 개인 학습 기록을 목표 관리와 AI 복습 퀴즈로 이어 줍니다.

## 기능과 현재 상태

| 기능 | 현재 위치 |
| --- | --- |
| 초대 코드 기반 학습 방, 방장 권한, 공유 타이머, 채팅·Presence | `main` |
| 개인 학습 기록·목표, 커서 페이지네이션, 한국 시간 기준 오늘 집계 | `main` (#62·#63·#64 병합) |
| 기간별 학습 통계·과목 비중·학습 캘린더 | STEP 12 Draft PR (Issue #81) |
| 퀴즈 풀이 이력·오답노트·규칙 기반 복습 | STEP 13 Draft PR #84 |
| 개인 학습 계획·할 일과 학습 기록 연결 | STEP 14 Draft PR |
| 닉네임·비밀번호 변경과 메일을 통한 비밀번호 재설정 | STEP 15 Draft PR |
| 학습 기록 검색·필터·정렬과 전체 결과 CSV 내보내기 | STEP 16 Draft PR (Issue #89) |
| 기본 AI 퀴즈와 일일 사용량 제한 | `main` |
| AI 차감·환불 멱등성, HTTP 통합, 고아 예약 회수 | Draft PR #66·#69·#75 |
| 경로별 코드 분할 | Draft PR #71 |
| 회원 탈퇴·개인정보 안내와 탈퇴 토큰 보호 | Draft PR #74 |
| 모바일·학습 기록·퀴즈 UI 보강 | Draft PR #77 |
| README, 메타데이터, 색인 정책, 일반 URL 404 | STEP 9 브랜치 (Issue #78) |

Draft PR의 기능은 `main`에 병합되지 않았습니다. Cloudflare Preview 빌드 성공은 운영 서비스나 전체 페이지의 동작 검증을 뜻하지 않습니다. 운영 Supabase 연결·배포 상태는 확인되지 않았습니다.

## 구성과 설계

브라우저의 React·TypeScript 앱이 Supabase Auth, PostgreSQL, Realtime에 연결됩니다. 데이터 접근은 RLS로 제한하고 여러 행을 함께 바꾸는 작업은 RPC에서 처리합니다. AI 퀴즈 요청은 Edge Function을 거쳐 제공사에 전달되며, 요청 예약·완료·환불 상태는 DB에 기록합니다. 정적 프런트엔드는 Cloudflare Workers 설정으로 빌드합니다.

| 영역 | 사용 기술 |
| --- | --- |
| UI | React, React Router, Vite, Tailwind CSS, shadcn/ui, Pretendard |
| 백엔드 | Supabase Auth, PostgreSQL·RLS·RPC, Realtime, Edge Functions |
| 검증 | Vitest, pgTAP, Playwright, GitHub Actions |

주요 문제 해결은 다음과 같습니다.

- 방·계정 전환 때 이전 구독과 화면 상태가 다음 사용자에게 섞이지 않도록 격리했습니다(#62·#63).
- 학습 기록은 생성 시각과 ID를 함께 쓰는 커서로 조회하고, 오늘 합계는 서버 RPC에서 한국 날짜 경계를 계산합니다(#64).
- AI 사용량은 DB에서 원자적으로 예약하고 요청 ID로 중복 차감·환불을 막습니다. 만료된 예약은 병렬 회수와 퀴즈 저장 경합을 검증했습니다(Draft #66·#75).
- RLS와 보호 RPC로 접근 범위를 제한하고, 탈퇴 뒤 남은 JWT의 보호 RPC 호출을 차단합니다(Draft #74).
- 방·퀴즈 경로를 필요할 때 불러오는 코드 분할을 별도 PR에서 검증했습니다(Draft #71).

## 로컬 실행

`.node-version`은 Node.js 22를 지정합니다. 검증에 사용한 환경은 Node.js 22.16.0, npm 10.9.2, Docker Desktop과 `package.json`의 Supabase CLI 3.6.0입니다. Docker Engine이 응답하는 상태에서 다음 순서로 실행합니다.

```sh
npm ci
npm run db:start
npm run db:status
```

`.env.example`을 `.env`로 복사하고 `db:status`의 로컬 `API_URL`과 `PUBLISHABLE_KEY`를 각각 `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`에 넣습니다. 프런트엔드에는 service role 키나 AI 키를 넣지 않습니다. 이어서 실행합니다.

```sh
npx supabase migration up
npm run dev
```

`migration up`은 현재 로컬 스택의 미적용 파일만 적용합니다. 여러 Draft 브랜치의 적용 순서가 뒤섞인 기존 DB에는 별도 검토가 필요합니다. 기존 DB를 초기화하거나 삭제하는 명령은 이 절차에 포함하지 않습니다. 새 격리 DB에서 전체 마이그레이션을 확인하려면 `npm run test:db:fresh`를 사용합니다.

Edge Function을 로컬에서 띄울 때는 `supabase/functions/.env.example`을 `supabase/functions/.env`로 복사합니다. **실제 Gemini 키 없이 경로를 확인하려면** 먼저 `node tests/integration/edge-provider-local.mjs`로 로컬 HTTP 대역을 실행하고, 함수의 로컬 환경 파일에 `AI_PROVIDER=gemini`, `AI_MODEL=local-stand-in`, `AI_API_KEY=local-placeholder`, `AI_BASE_URL=http://host.docker.internal:15987/v1beta`, `AI_DAILY_LIMIT=5`, `AI_TIMEOUT_MS=1000`을 설정한 뒤 다른 터미널에서 `npm run functions:serve`를 실행합니다. 이 설정은 로컬 전용입니다. `npm run test:ai:integration`은 자체 로컬 HTTP 대역을 사용하며 실제 Gemini를 호출하지 않습니다.

## 검증 명령

```sh
npm run typecheck
npm run lint
npm run format:check
npm test
npm run build
npm run test:db:fresh
npm run test:e2e
npm run test:account:management:e2e
npm run test:ai:integration
```

E2E와 AI HTTP 통합 테스트에는 실행 중인 **로컬** Supabase가 필요합니다. `test:db:fresh`는 별도 일회성 PostgreSQL 컨테이너를 사용하고 기존 Supabase DB를 초기화하지 않습니다. AI 예약 회수 전용 테스트는 별도 로컬 스택을 준비한 뒤 `SUPABASE_TEST_WORKDIR`를 해당 작업 디렉터리로 지정하고 `npm run test:ai:recovery`로 실행합니다. 해당 스크립트는 전용 스택의 포트 55521을 확인합니다.

## 색인과 배포

현재는 운영 공개 주소가 확정되지 않아 모든 페이지에 `noindex`를 적용하고 `robots.txt`도 전체 크롤링을 막습니다. 개인 기록·방·퀴즈·계정 화면은 색인 대상이 아닙니다. 이 설정은 인증·RLS를 대신하지 않습니다. canonical URL이나 sitemap은 운영 주소와 공개 범위가 정해진 뒤 결정합니다.

Cloudflare Workers의 SPA fallback은 직접 URL을 `index.html`로 제공하고 React Router가 화면을 선택합니다. 따라서 앱의 404 화면과 서버의 HTTP 404 상태는 다릅니다. 존재하지 않는 SPA 경로는 화면에 404를 표시해도 HTTP 200으로 응답할 수 있습니다.

운영 적용 전 확인 항목은 [배포 전 확인 목록](docs/release-checklist.md)에 정리했습니다.
