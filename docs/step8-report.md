# STEP 8 UI/UX 감사 및 구현 기록 (2026-12-25)

## 범위와 브랜치

- Issue #76, `issue/76-ui-ux-refinement`; base는 Draft PR #75 (`issue/73-ai-quota-recovery`). #68 → #66 → #69 → #75 체인을 포함한다.
- #71과 #74는 별도 Draft PR이다. `validation/step8`에서 두 PR의 임시 통합 커밋 `9f47aea` 위에 STEP 8 UI 커밋을 적용했다. 충돌 없이 체리픽됐으며 두 PR의 실제 병합은 하지 않았다.
- 아래 스크린샷은 모두 임시 로컬 계정과 기록으로 Chromium에서 촬영했다. Git에 담긴 파일에는 실제 사용자 데이터가 없다. 전체 320·375·390·768·1024·1440·1920px 원본은 각 실행의 `test-results/step8/` 아래에 있고 Git에서 제외한다.

## 감사 결과와 중요도

| 중요도 | 발견 사항 | 처리 |
| --- | --- | --- |
| P1 | 첫 화면의 대시보드에는 방 목록만 있어 오늘 학습량과 목표를 확인하려면 방에 들어가야 했다. | 로비에 서버 RPC의 오늘 공부 시간·기록 수와 실제 프로필 목표·달성률을 표시했다. 로딩·오류에는 수치를 만들지 않는다. |
| P1 | 320px 방 제목과 초대·관리 동작이 좁은 폭에서 여러 줄로 갈라지고, 채팅이 열람실 아래에 있었다(SR-11). | 제목 폭과 줄바꿈을 고정하고 타이머·오늘 현황·채팅을 열람실보다 먼저 배치했다. 320px 제목 경계 검사 통과. |
| P2 | 비밀번호 입력을 확인할 방법이 없고 제출 중 버튼 문구가 그대로였다. | 이름이 있는 보기/숨기기 버튼, 처리 중 문구, 중복 제출 가드를 추가했다. 인증 호출·복귀 경로는 유지했다. |
| P2 | 320px 오늘 공부의 3칸이 지나치게 좁고 타이머·채팅의 일부 조작 높이가 40px이었다. | 통계를 모바일 2칸+1줄로 조정하고 주요 조작을 최소 44px로 늘렸다. 채팅 높이는 화면 높이에 반응한다. |
| P2 | 긴 방·사용자·메시지·퀴즈 문구가 작은 화면에서 줄바꿈과 접근성을 위협한다. | 제목·채팅 이름에 임의 위치 줄바꿈을 적용하고 방 탭에 전체 이름 툴팁을 달았다. 퀴즈 보기·결과 문구에도 긴 문자열 줄바꿈과 조작 높이를 보강했다. |
| P3 | 계정 탈퇴 흐름은 #74에 이미 이메일 재입력·파괴적 버튼·진행 상태가 있다. | 통합 브라우저에서 확인했고 UI PR에는 #74 코드를 중복 포함하지 않았다. |

## 디자인 기준

기존 와인색 브랜드(`#7b3f4c`), 회백색 바탕, 흰 패널, Pretendard와 선 위주의 구획을 유지했다. 새로운 브랜드 색·그라데이션·라이브러리를 추가하지 않았다. 본문 정보는 제목 → 오늘 수치 → 행동 순으로 배치하고, 오류와 로딩을 실제 수치와 구분했다. 모바일의 주요 버튼·아이콘 조작은 44px 이상을 목표로 했다. 초점 윤곽선과 `label`은 기존 시스템을 유지한다.

## 실제 브라우저 화면

| 화면 | 개선 전 | 개선 후 |
| --- | --- | --- |
| 로그인 PC/모바일 | [1440](images/step8/before/login-1440.png) · [390](images/step8/before/login-390.png) | [1440](images/step8/after/login-1440.png) · [390](images/step8/after/login-390.png) |
| 대시보드 PC/모바일 | [1440](images/step8/before/dashboard-1440.png) · [390](images/step8/before/dashboard-390.png) | [1440](images/step8/after/dashboard-1440.png) · [390](images/step8/after/dashboard-390.png) |
| 방 PC/320px | [1440](images/step8/before/room-1440.png) · [320](images/step8/before/room-320.png) | [1440](images/step8/after/room-1440.png) · [320](images/step8/after/room-320.png) |
| 학습 기록 PC/모바일 | [1440](images/step8/before/logs-1440.png) · [390](images/step8/before/logs-390.png) | [1440](images/step8/after/logs-1440.png) · [390](images/step8/after/logs-390.png) |
| 퀴즈 PC/모바일 | [1440](images/step8/before/quiz-1440.png) · [390](images/step8/before/quiz-390.png) | [1440](images/step8/after/quiz-1440.png) · [390](images/step8/after/quiz-390.png) |
| 계정 탈퇴 모바일 (#74) | [390](images/step8/before/account-390.png) | [390](images/step8/after/account-390.png) |

계정 탈퇴는 #74 화면 그대로다. 마지막 학습 기록 강조와 퀴즈 문구 줄바꿈 보강은 위 개선 후 캡처 뒤에 적용했으며 Docker 장애로 동일 데이터 재촬영을 완료하지 못했다. 원본 개선 전 통합 감사 중 #74 스키마가 기존 로컬 DB에 적용되지 않아 방 조회가 HTTP 400을 반환했다. 방의 개선 전 이미지는 스키마가 일치하는 #75 작업 트리에서 촬영했고, #71·#74·#75 통합 화면은 전용 56421 Supabase에서 다시 촬영해 `test-results/step8/integration-1798208018644-94e5f6/`에 보존했다.

## 검증

- `npm ci --offline`, Typecheck, Lint, Format, Vitest **124/124**, Build 통과.
- #75 기준 핵심 브라우저 E2E **16/16**. #71·#74·#75+UI 임시 통합 환경에서도 **16/16**.
- AI HTTP 통합은 실제 Gemini 없이 로컬 HTTP 대역으로 **25/25**. #74 회원 탈퇴 실제 Auth 브라우저 E2E 통과(방장 승계, 채팅/기록 보존, 이전 토큰 차단, 중복 요청).
- 별도 새 PostgreSQL에서 당시 통합 커밋 `9f47aea` 기준 **15개 마이그레이션, pgTAP 257/257**. 이후 조사에서 #74 후속 커밋 누락을 확인했다. 아래 최종 조사 내용을 참조한다.
- 새 Chromium 감사 스크립트는 6개 주요 화면 × 7개 너비에서 제목과 가로 넘침을 검사하고 SR-11 제목 경계·비밀번호 보기 동작을 확인했다: **86건 통과**, 넘침 0. 임시 통합에서는 개인정보·계정 화면을 더해 **113건 통과**, 넘침 0. `failed-responses.json`의 HTTP 오류 0. 전체 접근성 인증을 의미하지 않는다.
- #71 코드의 방·퀴즈 라우트 지연 로딩 유지. 통합 빌드 JS 합계: UI 전 824,556 B → UI 후 828,514 B (+3,958 B, +0.48%). 초기 `index` 청크 436,684 B → 436,697 B (+13 B). 신규 라이브러리 없음.

## 남은 검증과 위험

- 로그인·방·기록·퀴즈의 대표 상태와 정상 경로는 실제 브라우저로 확인했다. 모든 네트워크·권한·세션·청크 실패 상태의 조합, 모바일 실제 키보드 노출, 스크린리더 전체 탐색, 명도 대비 자동 측정, 실기기 성능은 이번 검증 범위에서 완료하지 못했다.
- #74 개인정보 처리 안내와 회원 탈퇴 UI는 통합 화면에서 확인했다. 운영자 연락처·보존 기간·처리 위치를 임의로 추가하지 않았다.
- AI 고아 예약 병렬 테스트를 위한 추가 전용 로컬 스택 기동 중 Docker API가 HTTP 500을 반환해 그 테스트는 이번 실행에서 재검증하지 못했다. 기존 사용자 DB를 reset하지 않았다.
- #71과 #74의 `src/App.tsx` 라우팅 충돌은 기존 임시 통합 커밋에서 해결되어 타입/빌드/브라우저 E2E에 통과했다. 실제 PR 병합 시 같은 충돌 해결을 다시 적용해야 한다.
- Draft PR #77은 #75 기반으로 열었다. GitHub Actions `CI`와 `AI integration`, Cloudflare Workers Preview 빌드가 모두 통과했다. Preview URL: https://389fab7e-study-room.studymate-web-7c0b15.workers.dev . STEP 9는 시작하지 않는다.

## 최종 조사 (2026-12-26)

- STEP 7 통합 QA 작업 트리 기준 커밋은 `9f47aea53fbcab62df639b3d9132eb10038728c6`이며, 그 트리의 실제 SQL은 15개/257개다. 별도 STEP 7A 후속 커밋 `a369f686b0d6846d3e8b8622c495430e74edbf7a`의 계정 토큰 보호 변경까지 합친 STEP 7 최종 범위는 16개/261개다. 16개/261개를 실행한 단일 통합 커밋이나 테스트 로그는 현재 확인하지 못했다.
- STEP 8 통합 기준은 `9f47aea` 위에 UI를 반영한 `e5910a086993236ae270eaca18bd198347dadadc`였다. 이 두 커밋의 `supabase/migrations` 및 `supabase/tests` 트리는 동일하다. 누락된 파일은 `supabase/migrations/20261225003000_account_token_guard.sql` 하나와 `supabase/tests/90_account_deletion.test.sql`의 4개 assertion이다. #74의 `a369f68`에서 추가됐으며, 테스트 계획이 24에서 28로 바뀌었다. 기존 JWT로 `server_now`, `today_study_summary`, `get_my_ai_usage`, `create_room`을 호출하는 4건이다. SQL은 삭제된 계정의 보호 RPC 접근을 차단한다. 통합 충돌에서 삭제된 이력은 없고, #74 최신 Head가 STEP 8 통합 기준에 합쳐지지 않은 것이다.
- 검증 전용 `validation/step8`에 `a369f68`을 체리픽해 `afb20a1`로 복원했다. 현재 파일 기준은 마이그레이션 16개, pgTAP 파일 11개, `plan()` 합계 261개다. Docker Engine 장애로 복원 후 실제 DB 실행은 보류 중이다. #77은 #75 기반 독립 Draft PR이므로 #74 변경을 PR #77에 복사하지 않았다.
- Docker Desktop과 WSL `docker-desktop`은 실행 중이고 원래 사용자 context는 `desktop-linux`다. 그러나 원래 사용자로 실행한 Engine API도 50초 이상 응답하지 않았다. Docker backend 로그에는 `192.168.65.7:2376: no route to host`가 반복된다. 샌드박스 계정은 Docker 설정 파일과 파이프에 접근할 수 없다. 기존 컨테이너와 볼륨 상태는 API 장애로 조회하지 못했다. 원래 사용자 계정에서 54321~54324, 55521~55522, 56421~56424 포트가 `com.docker.backend.exe`와 `wslrelay.exe`에 바인딩된 것을 확인했다. 외부 프로세스의 해당 포트 점유는 확인되지 않았다. `com.docker.service`는 중지 상태다. 기존 데이터, 볼륨, stash를 건드리지 않았다.
- Docker가 복구되기 전까지 복원된 4개 pgTAP, AI 예약 회수 병렬 경합, 중복 환불, 늦은 퀴즈 저장 및 마지막 기록·퀴즈 스타일의 실제 브라우저 재촬영은 미검증이다. 현재 `after` 파일은 최종 스타일 이전 이미지이므로 최종 스크린샷으로 간주하지 않는다. Cloudflare Preview의 빌드 성공은 확인됐으나 실제 페이지 동작은 별도 확인하지 못했다.

