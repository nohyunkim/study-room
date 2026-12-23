# AI 퀴즈 로컬 통합 테스트

이 작업은 Draft PR #66의 요청 원장 마이그레이션과 `generate-quiz` 핸들러에 의존한다. main 기반 STEP 5 PR #68에는 포함하지 않는다.

로컬 Supabase에 PR #66의 마이그레이션이 적용된 상태에서 Node 22와 `npm ci`를 준비하고 `npm run test:ai:integration`을 실행한다. 기존 로컬 DB를 초기화하지 않는다. 스크립트는 `supabase status`의 로컬 URL과 키를 읽지만 출력·저장하지 않는다. 테스트마다 임의 계정을 만들고 종료 시 해당 계정만 삭제한다.

Gemini 호출은 `127.0.0.1`의 임시 포트에 띄운 HTTP 대역으로만 보낸다. 정상 생성, 제공사 오류·시간 초과·형식 오류, 차감·환불 및 환불 실패, 병렬 요청·일일 한도, request_id 멱등성·충돌, 응답 유실 후 재시도, 사용자별 권한 분리를 검증한다. 테스트는 실제 `generate-quiz` 핸들러와 로컬 Auth·PostgREST·PostgreSQL RPC를 사용한다. Deno Edge Runtime 자체의 HTTP 라우팅은 이 스크립트의 검증 범위 밖이다.

PR #68 병합 전에는 해당 PR의 CI가 이 의존 브랜치에 포함되지 않는다. PR #66과 #68이 병합된 뒤 새 main에서 이 테스트를 CI에 연결해 실행한다.
