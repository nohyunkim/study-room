# STEP 5 상태와 재현 안내

> STEP 5.5의 최신 격리 검증, 4건의 정확한 실패값, 마이그레이션 양방향 적용, PR #69 CI 및 운영 적용 계획은 [step55-integration-report.md](step55-integration-report.md)를 참조한다. 아래 STEP 5 기록 중 #69 Actions·Edge Runtime 미검증 표기는 해당 시점의 이력이다.

> STEP 5.5 후속 승인에 따라 작업 브랜치의 최종 의존 관계는 **#68 (main 기반) → #66 (#68 기반) → #69 (#66 기반)**이다. 기존 커밋은 재작성하지 않고 브랜치 간 git merge만 사용한다. 세 PR은 Draft를 유지하며 실제 PR Merge·main 병합·운영 배포는 하지 않는다. 아래의 main 기반 #66 표기는 이전 시점의 기록이다.

> 후속 검증에서 #66·#69 각각 신규 DB 마이그레이션 13개와 pgTAP 211개, Vitest 122개가 통과했다. #69 통합 환경의 E2E 16개·AI HTTP 25개·Typecheck·Lint·Format·Build도 통과했고, #66·#68·#69의 Actions 및 Preview가 성공했다. E2E와 AI 테스트의 동시 실행 1회와 E2E 중 AI 재실행 5회는 모두 통과해 이전의 병렬 한도 실패를 재현하지 못했다. fixture·계정·포트의 직접 충돌은 확인되지 않았고 당시 HTTP 상태 기록이 없어 원인은 미확정이다. #69 테스트에는 동일한 기대값을 유지하며 실패 시 HTTP 상태를 표시하는 진단만 추가했다. 일반 요청의 100ms 제한을 변경하려는 시도는 테스트 조건 완화 우려로 자동 승인 검토에서 거부되어 적용하지 않았다.

## 브랜치와 의존 관계

- Issue #67 / `issue/67-test-automation`: main 기반 테스트, CI, 개발 환경 개선. PR #66의 AI 스키마를 포함하지 않는다.
- PR #66 / `issue/65-ai-quiz-reliability`: Draft, main 기반 AI 안정성 작업. 현재 로컬 DB에는 이 PR의 쿼터 마이그레이션이 적용되어 있다.
- PR #68 / `issue/67-test-automation`: 이 문서와 main 기반 CI·E2E 작업.
- PR #69 / `issue/67-ai-integration`: Base PR #66. 로컬 HTTP Gemini 대역과 실제 로컬 DB를 연결한 25개 AI 통합 검증. #68의 날짜 경계 수정도 최종 병합 전에 필요하다.
- 이 브랜치의 `20261224010000_today_summary_kst_boundary.sql`은 main의 11개 마이그레이션 뒤에 적용되는 열두 번째 파일이다. PR #66의 열두 번째 파일은 별개다. 두 PR이 합쳐지면 둘 다 필요하다.
- AI HTTP 대역 통합 테스트는 PR #66의 코드와 스키마에 의존한다. #68에 섞지 않고 #66을 base로 한 #69에 둔다. #66의 기존 pgTAP 날짜 경계 fixture는 #68의 수정 함수가 적용된 DB에서 4개 실패하므로 재기반할 때 갱신해야 한다.

## 개발 환경

Node 22.16.0, npm, Docker Desktop, Chromium을 준비한다. `.env.example`의 공개 Supabase URL과 publishable key를 참고한다. 운영 프로젝트 값은 사용하지 않는다.

```sh
npm ci
npx supabase start
npx playwright-core install chromium
npm run typecheck
npm run lint
npm run format:check
npm test
npm run build
npm run test:db:fresh
npm run test:e2e
```

`test:db:fresh`는 고유 이름의 임시 PostgreSQL 컨테이너에 최소 Auth·Realtime 계약, 현재 브랜치 마이그레이션, 전체 pgTAP을 적용하고 해당 컨테이너만 종료한다. 기존 Supabase DB를 스키마 소스로 사용하지 않는다. `--compare-live`는 읽기 전용으로 현재 로컬 DB와 public 스키마를 비교하고 다르면 실패한다. CI의 새 스택은 정확히 일치해야 한다. PR #66 스키마가 남은 기존 로컬 DB와 비교할 때에는 `node scripts/verify-fresh-db.mjs --compare-live --allow-live-diff`로 예상한 차이를 보고한다.

E2E는 `127.0.0.1` 또는 `localhost`의 Supabase만 허용하고 실행별 고유 계정을 만든다. 실패 화면은 `test-results/e2e/<run-id>/`에 저장한다. `test-results/`는 Git에서 제외한다. Supabase CLI에서 사용자 홈에 쓸 권한이 없는 환경은 `SUPABASE_TELEMETRY_DISABLED=1`을 설정한다. 이는 CLI 사용량 전송 설정이며 Vector 로그 수집과 별개다.

## E2E 실패 재현과 수정

수정 전 `node tests/e2e/core.mjs`은 방·기록 검증 14개 뒤 `getByText('6시간 20분')`에서 10초 타임아웃이 났다. 실제 화면은 `0분`, 같은 사용자 `today_study_summary()` RPC는 `[{"minutes":0,"count":0}]`이었다. 기록 조회에서는 같은 사용자의 35개 기록과 당일 `created_at`이 확인됐다.

원인은 `20261223194000_study_log_accuracy.sql`의 `date AT TIME ZONE` 식이다. PostgreSQL이 이 식을 `timestamp without time zone`으로 계산해 한국 자정 대신 UTC 09:00부터 집계했다. 새 마이그레이션에서 날짜를 `timestamp`로 명시 변환한 뒤 한국 시간대를 적용했다. pgTAP은 신규 기록 포함과 자정 경계를 검증하고, E2E는 RPC의 380분·37건과 화면의 합계·목표율을 검증한다.

스크립트 기동 전 별도 실패도 있었다. Supabase CLI가 샌드박스 밖 `.supabase/telemetry.json`에 쓰려다 `EPERM`으로 종료했다. 이는 브라우저 또는 앱 결함이 아니며 위 환경변수로 해결했다.

## SR 상태

- SR-06: 로컬 브라우저 E2E와 독립 DB 검증을 추가했다. GitHub Actions 실제 실행은 PR 생성 후 확인한다.
- SR-13: 없는 `seed.sql` 참조를 제거하고 Seed를 비활성화했다. 저장소에는 필수 시드 데이터가 없다.
- SR-14: 기존 Vector 로그에서 Docker 로그 소스가 `192.168.65.254:2375` 연결 거부로 반복 실패하는 것을 확인했다. `analytics.enabled: false`로 신규 로컬 환경에서 로그 수집을 끈다. 고유 프로젝트 `sr14-cb1968b5`, 544xx 포트의 새 스택은 기동했고 Vector 컨테이너 없이 핵심 서비스가 건강 상태를 유지했다. pgTAP 177개와 E2E 16개가 이 스택에서 통과했다. 해당 테스트 스택과 전용 볼륨만 정리했다. 기존 `supabase_vector_study-room` 컨테이너는 이전 설정으로 생성되어 여전히 재시작 중이다. Docker TCP 2375를 열지 않았다. 이는 Vector 기능 복구가 아닌 신규 환경의 로그 수집 비활성화다.

## 남은 확인과 배포 순서

PR #68의 Actions는 73개 Vitest, 신규 DB 마이그레이션 12개·pgTAP 177개, public 스키마 일치, 브라우저 E2E 16개를 통과했다. Cloudflare Preview도 통과했다. #69의 AI 통합 검증은 로컬 HTTP 대역으로 25개가 통과했고 Cloudflare Preview도 통과했다. 테스트 계정은 모두 정리됐다. 이전 임시 스크립트는 접근 가능한 임시 폴더에서 찾지 못해 재구성했다. #69에는 아직 GitHub Actions 검증이 없고 Deno Edge Runtime HTTP 라우팅도 직접 검증하지 않았다. 실제 Gemini 호출은 하지 않는다.

병합 및 운영 배포 순서는 #67 CI 통과와 리뷰 → #66의 main 재기반·AI 의존 테스트 및 리뷰 → 각 PR 별도 병합 → 운영 Supabase 상태·백업·마이그레이션 확인 → 운영 DB 마이그레이션 → Edge Function → 프런트엔드 순이다. 이 문서는 운영 작업 승인 또는 완료를 뜻하지 않는다.

미검증 항목: 브라우저 세션 자동 갱신, Refresh Token 실패 UI, Realtime 복구 후 시각 오차 및 내부 이벤트 계측, 원인 미확인 콘솔 오류, 탭 가시성 재조회, 실제 자정 장기 실행, 깊은 커서 성능, 운영 인덱스 잠금 영향, 실제 Gemini 품질·응답 시간, Supabase 클라우드 상태, PR #64 운영 마이그레이션, PR #66 운영 DB·함수 의존성, SR-18 고아 예약, AI 원장 보존 정책.

## STEP 8 UI/UX 진행 (2026-12-25)

Issue #76 / `issue/76-ui-ux-refinement`는 Draft PR #75를 기반으로 분리했다. #71·#74·#75 임시 통합 커밋 `9f47aea` 위에 UI 커밋 `c921917`을 체리픽한 `validation/step8`에서 Typecheck·Lint·Format·Build, Vitest 124/124, 핵심 E2E 16/16, AI HTTP 25/25, 회원 탈퇴 브라우저 E2E, 새 DB pgTAP 257/257(마이그레이션 15개)을 확인했다. 7개 해상도 Chromium 감사에서 핵심 화면 86건, 통합 화면 113건이 통과했고 가로 넘침 0건이다. 자세한 감사·스크린샷·남은 검증은 [step8-report.md](step8-report.md)를 본다. AI 회수 병렬 테스트의 추가 로컬 스택 기동 중 Docker API HTTP 500으로 이번 실행에서는 해당 테스트를 재검증하지 못했다. 기존 DB reset, 실제 Gemini 호출, 운영 접근, PR Merge는 하지 않았다. STEP 9 미착수.

STEP 8 Draft PR #77은 #75 기반으로 생성했고 Actions CI·AI integration·Cloudflare Workers Preview가 통과했다. 마지막 문서 커밋 이후 상태는 PR 검사를 다시 확인한다.
