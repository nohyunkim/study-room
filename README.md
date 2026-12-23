## 주요 기능

- 방 만들기·초대 코드 입장: 2~8명 정원, 방장 권한(이름·정원 변경, 내보내기, 방장 넘기기)
- 공유 집중 타이머: 방장이 시작·일시정지·집중/휴식 전환, 모든 참여자 화면 동기화
- 열람실 좌석: 참여자의 집중·휴식·자리 비움·미접속 상태를 실시간 표시
- 방 채팅: 방 멤버끼리 실시간 메시지, 최근 대화 유지, 도배 제한
- 학습 기록·하루 목표: 날짜별 기록, 오늘 공부 시간과 목표 달성률 표시
- AI 복습 퀴즈: 내 학습 기록으로 4지선다 5문제 생성, 하루 5회 제한

## 기술 스택

| 구분 | 기술 |
| --- | --- |
| Frontend | React, TypeScript, Vite |
| UI | Tailwind CSS, shadcn/ui, Lucide Icons |
| Backend | Supabase (Auth, PostgreSQL, Realtime, Edge Functions) |
| AI | Gemini API |
| Testing | Vitest, pgTAP, Playwright E2E |
| Deployment | Cloudflare Workers |
| Version Control | Git, GitHub |

## 핵심 구현 및 개선

### 1. 서버 시각 기준 공유 타이머

서버가 기록한 시작 시각을 기준으로 각 화면이 남은 시간을 계산하고, 상태가 바뀔 때만 서버에 저장하도록 구현했습니다. 서버 시각을 3회 측정해 기기 시계 오차를 보정합니다.

### 2. DB 저장 없는 실시간 참여자 상태

참여자 상태는 Realtime Presence로만 주고받고, 방 멤버만 채널에 참여할 수 있도록 RLS로 제한했습니다. 연결이 끊겼다 다시 붙으면 타이머를 다시 읽어 상태를 맞춥니다.

### 3. RLS 기반 권한 관리

모든 테이블에 RLS를 적용하고, 여러 행을 함께 바꾸는 작업은 RPC로만 처리했습니다. 권한·한도 규칙은 pgTAP으로 검증합니다.

로컬 개발 환경, E2E 및 신규 DB 검증 절차는 [STEP 5 인수인계](docs/step5-handoff.md)를 참고하세요.

### 4. AI 호출 한도와 안정성

AI는 Edge Function에서만 호출하며, 하루 한도를 SQL 한 문장으로 원자적으로 차감해 동시 요청 30개 중 정확히 5개만 통과하도록 했습니다. 응답은 스키마로 검증하고, 실패하면 차감한 횟수를 되돌립니다.
