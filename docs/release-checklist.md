# 배포 전 확인 목록

이 문서는 운영 변경을 승인하거나 수행한 기록이 아니다. 현재 열린 Draft PR의 통합 검증과 실제 운영 배포를 분리한다. `main` 병합은 Cloudflare 운영 빌드를 시작할 수 있으므로, 운영 연결과 자동 배포 동작을 먼저 확인한다.

## 통합과 순서

- 현재 의존 사슬은 #68 → #66 → #69 → #75 → #77 → #79이다. #74는 #69에서, #71은 `main`에서 분기했다. 실제 병합은 각 PR의 최신 Head와 Base를 다시 확인한 뒤 수행한다.
- 운영에 올릴 **단일 최종 트리**에서 #71의 방·퀴즈 지연 로딩, #74의 `/privacy`·`/account` 및 `20261225003000_account_token_guard.sql`, #79의 제목·404를 함께 확인한다. 검증 브랜치의 merge는 GitHub PR 병합이 아니다.
- DB 적용 순서는 PR 번호가 아니라 `supabase/migrations/`의 버전과 **운영 DB의 적용 이력**으로 정한다. 현재 신규 DB 검증은 16개 파일을 순차 적용하고 pgTAP 261개를 실행한다. 기존 운영 DB의 상태는 확인되지 않았다.
- 운영 변경 전에는 Supabase 프로젝트 식별자, 현재 마이그레이션 이력·스키마·확장·권한·데이터량, 실행 중인 함수, Cron/로그 정책, Cloudflare 연결 및 자동 배포 트리거를 읽기 전용으로 확인한다. 불일치가 있으면 적용을 멈추고 별도 변경 계획을 만든다.

## 배포 게이트

1. 개인정보 처리방침의 운영자 연락처·보존 기간·처리 위치·AI 제공사 조건을 확정하고 검토한다. `docs/privacy-policy-draft.md`는 공개 확정본이 아니다.
2. `docs/ai-request-ledger-policy-draft.md`의 원장·백업 보존 기간, 삭제 기준, 회수 스케줄 주기·배치·실패 알림·담당자를 결정한다. 회수 RPC 구현만으로 운영 스케줄러가 활성화되지는 않는다.
3. 운영 DB의 검증된 백업과 복원 절차를 준비하고 복원 가능성을 별도 환경에서 확인한다. DB 변경은 단순 Git revert로 되돌릴 수 없다. 이전 스키마와 새 함수·프런트의 호환 구간을 검토한다.
4. 운영 DB에 승인된 미적용 마이그레이션만 버전순으로 적용하고 스키마·RLS·RPC 권한을 확인한다. 그다음 `generate-quiz`, `delete-account` Edge Function과 서버 비밀값을 배포한다. 마지막으로 프런트엔드를 공개한다. 자동 배포가 이 순서를 방해하면 트리거를 조정한 뒤 병합한다.
5. 함수 비밀값은 Supabase 서버 측 `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `AI_PROVIDER`, `AI_MODEL`, `AI_API_KEY`, `AI_DAILY_LIMIT` 등 실제 코드가 요구하는 항목을 확인한다. 브라우저 빌드에는 `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`만 넣는다. 테스트용 `AI_BASE_URL`과 `local-placeholder`를 운영에 사용하지 않는다.
6. 공개 후 전용 시험 계정으로 가입·로그인, 방·타이머·채팅, 기록·목표, 퀴즈의 성공·실패·한도, 탈퇴·기존 JWT 차단, 404·noindex 및 함수 오류를 점검한다. 실제 사용자 데이터나 유료 API를 시험에 사용하지 않는다. 실패 시 프런트·함수의 호환 가능한 이전 버전 복구와 DB 백업 복원 여부를 별도 판단한다.

## 비용과 잔여 제한

무료 운영은 확인되지 않았다. Supabase DB·Auth·Realtime·Edge·백업·로그·Cron, AI 제공사 사용량, Cloudflare 빌드·요청·대역폭의 현재 요금과 한도를 실제 계정에서 확인하고 경보를 설정한다. 운영 규모의 DB 잠금·성능, AI 응답 품질, Cloudflare Preview 실제 페이지, SPA 404의 HTTP 상태는 배포 전후 별도 측정이 필요하다. `robots.txt`와 `noindex`는 인증·RLS를 대체하지 않는다.
