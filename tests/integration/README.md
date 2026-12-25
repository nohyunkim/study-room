# AI 퀴즈 로컬 통합 테스트

STEP 7B의 `npm run test:ai:recovery`는 만료 전 예약 보호, 동일 예약의 5중 병렬 회수, 회수와 저장의 12회 병렬 경합을 실제 로컬 Auth·PostgREST·DB RPC로 검사한다. 실행별 가상 계정만 만들고 정리한다. 로컬에서 `SUPABASE_TEST_WORKDIR`을 별도 Supabase 프로젝트 디렉터리로 지정해야 하며, 기존 DB는 사용하지 않는다. CI의 새 러너에서는 기본 로컬 스택을 사용한다. 이 테스트는 실제 Gemini를 호출하지 않는다.

이 작업은 Draft PR #66의 요청 원장 마이그레이션과 `generate-quiz` 핸들러에 의존한다. main 기반 STEP 5 PR #68에는 포함하지 않는다.

로컬 Supabase에 PR #66의 마이그레이션이 적용된 상태에서 Node 22와 `npm ci`를 준비하고 `npm run test:ai:integration`을 실행한다. 기존 로컬 DB를 초기화하지 않는다. 스크립트는 `supabase status`의 로컬 URL과 키를 읽지만 출력·저장하지 않는다. 테스트마다 임의 계정을 만들고 종료 시 해당 계정만 삭제한다.

Gemini 호출은 `127.0.0.1`의 임시 포트에 띄운 HTTP 대역으로만 보낸다. 정상 생성, 제공사 오류·시간 초과·형식 오류, 차감·환불 및 환불 실패, 병렬 요청·일일 한도, request_id 멱등성·충돌, 응답 유실 후 재시도, 사용자별 권한 분리를 검증한다. 테스트는 실제 `generate-quiz` 핸들러와 로컬 Auth·PostgREST·PostgreSQL RPC를 사용한다. Deno Edge Runtime 자체의 HTTP 라우팅은 이 스크립트의 검증 범위 밖이다.

PR #68의 전체 CI는 이 의존 브랜치에 포함되지 않는다. 두 PR의 날짜 보정 및 AI 스키마를 함께 검증하는 전체 CI는 통합 브랜치에서 확인해야 한다.

`ai-integration.yml`은 PR #69 자체에서 위 25개 handler HTTP 테스트를 새 로컬 Supabase에 대해 실행한다. 실제 Edge Runtime 경로는 별도 스모크 테스트다. 로컬 Supabase를 시작한 다음 `node tests/integration/edge-provider-local.mjs`로 로컬 제공사 대역을 띄우고, 다른 터미널에서 다음처럼 실행한다.

```sh
AI_PROVIDER=gemini
AI_MODEL=local-stand-in
AI_API_KEY=local-placeholder
AI_BASE_URL=http://host.docker.internal:15987/v1beta
AI_TIMEOUT_MS=1000
```

위 값을 임시 env 파일에 넣어 `npx supabase functions serve generate-quiz --no-verify-jwt --env-file <임시 파일>`로 로컬 Edge Runtime을 시작한다. 마지막으로 `SUPABASE_TELEMETRY_DISABLED=1 node tests/integration/ai-edge-runtime-local.mjs`를 실행한다. 이 스모크 테스트는 실제 `/functions/v1/generate-quiz` HTTP 라우팅, 로컬 Auth, 로컬 제공사 응답, DB 차감 및 멱등 재시도를 확인한다. 실제 Gemini 주소나 키는 사용하지 않는다. 제공사 오류, 타임아웃, 병렬 요청 등은 위 25개 handler 테스트의 범위이며 Edge Runtime 경로에서는 아직 별도 검증이 필요하다.
