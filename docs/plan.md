# StudyRoom 개발 계획

같이 공부하는 온라인 스터디룸 웹서비스.

- **프론트엔드**: React + TypeScript + Vite → Cloudflare Workers (정적 자산, GitHub 연결 자동 배포)
- **백엔드**: Supabase (Auth, Postgres, Realtime, Edge Functions)
- **AI**: Gemini 무료 키. 제공사와 모델은 `supabase/functions/_shared/ai.ts` 한 파일과 환경변수로만 다룬다.
- **원칙**: 모든 서비스를 무료 티어 안에서 운영한다.

---

## 1. 핵심 기능

| # | 기능 | 요점 |
|---|------|------|
| ① | 로그인 · 방 생성 · 초대 코드 입장 | 이메일+비밀번호 로그인. 방장(owner)과 멤버(member) 권한 |
| ② | 실시간 참여자 상태 · 공유 집중 타이머 | 상태는 Realtime Presence로 전달. 타이머는 시작 시각을 기준으로 각 클라이언트가 계산하고, 상태가 바뀔 때만 전송 |
| ③ | 학습 기록 · AI 퀴즈 | 학습 기록을 저장하고, 그 기록으로 Edge Function이 퀴즈 생성. 사용자별 하루 호출 수 제한 |

---

## 2. 폴더 구조

```
study-room/
├─ .env.example               # 환경변수 목록 (값은 비움)
├─ .gitignore                 # .env, .env.* 제외 (.env.example만 허용)
├─ index.html
├─ vite.config.ts
├─ public/
│  └─ _headers                # 보안 헤더, /assets 장기 캐시
├─ wrangler.jsonc             # Workers 정적 배포: dist/, 없는 주소는 index.html (SPA)
├─ .node-version              # 빌드 Node 버전 (22)
├─ docs/
│  ├─ plan.md                 # 이 문서
│  └─ devlog.md               # 이슈별 개발 기록
├─ src/
│  ├─ main.tsx
│  ├─ App.tsx                 # 라우터
│  ├─ lib/
│  │  ├─ supabase.ts          # createClient (anon key만 사용)
│  │  └─ env.ts               # VITE_ 환경변수 읽기·검증
│  ├─ types/
│  │  └─ database.ts          # supabase gen types 결과물
│  ├─ components/             # 공용 UI (Button, Modal 등)
│  ├─ pages/                  # LoginPage, LobbyPage, RoomPage, LogsPage
│  └─ features/
│     ├─ auth/                # useSession, 로그인 폼
│     ├─ rooms/               # 방 생성, 초대 코드 입장, 멤버 목록
│     ├─ presence/            # usePresence (Realtime Presence)
│     ├─ timer/
│     │  ├─ timerMath.ts      # 남은 시간 계산 (순수 함수)
│     │  ├─ timerMath.test.ts
│     │  └─ useRoomTimer.ts   # 구독 + RPC 호출
│     ├─ study-logs/          # 기록 작성·목록
│     └─ quiz/                # 퀴즈 요청·표시
└─ supabase/
   ├─ config.toml
   ├─ migrations/             # 스키마, RLS, RPC를 SQL로 관리
   ├─ tests/                  # pgTAP: RLS·쿼터 핵심 테스트
   └─ functions/
      ├─ _shared/
      │  ├─ ai.ts             # ★ AI 제공사·모델 분리 지점 (이 파일만 제공사를 안다)
      │  ├─ quizSchema.ts     # AI 응답 검증
      │  └─ cors.ts
      └─ generate-quiz/
         └─ index.ts
```

### 환경변수

| 위치 | 이름 | 설명 |
|------|------|------|
| 프론트 (`.env`, Cloudflare Workers 빌드 변수) | `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` | 공개해도 되는 값만. RLS가 보안을 담당 |
| Edge Function (로컬: `supabase/functions/.env`, 클라우드: `supabase secrets set`) | `AI_PROVIDER` (예: `gemini`), `AI_MODEL`, `AI_API_KEY`, `AI_DAILY_LIMIT` (기본 5) | 서버에서만 사용. **`VITE_` 접두사를 절대 붙이지 않음** |
| Edge Function (자동 주입) | `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | service role 키는 함수 안에서만 사용 |

> **개발 환경:** 무료 플랜 활성 프로젝트 한도(계정당 2개)가 이미 차 있어서, 개발은 Docker 위의 **로컬 Supabase**(`npx supabase start`)로 한다. 스키마는 전부 마이그레이션 파일로 관리하므로, 클라우드 프로젝트가 생기면 `supabase db push`로 그대로 옮긴다.

`_shared/ai.ts`는 `generateQuiz(prompt): Promise<{ text, model }>`와 오류 종류(`AiError`: config·rate_limited·upstream·empty)만 밖에 내보낸다. 안에서 `AI_PROVIDER` 값에 따라 어댑터를 고르고 `AI_MODEL`(없으면 제공사별 기본값)을 쓴다. 돌려준 `model`은 quizzes.model에 기록한다. 제공사를 바꿀 때는 이 파일과 환경변수만 수정한다.

> Gemini 어댑터(#19)는 generateContent REST(`/v1beta/models/{model}:generateContent`)에 `responseMimeType: application/json`과 `responseJsonSchema`로 JSON을 요청하고, 키는 `x-goog-api-key` 헤더로만 보낸다. 기본 모델은 안정판 `gemini-3.5-flash-lite`다. 무료 티어의 모델별 한도는 공식 문서 표에 없고 AI Studio의 Rate limit 화면에서만 보이므로, 키를 만든 뒤 그 화면에서 확인하고 `AI_MODEL`·`AI_DAILY_LIMIT`을 정한다.

---

## 3. DB 테이블

모든 테이블은 `public` 스키마에 두고 RLS를 켠다.

### profiles
| 컬럼 | 타입 | 비고 |
|------|------|------|
| id | uuid PK | `auth.users.id` 참조, on delete cascade |
| nickname | text not null | 2~20자 |
| daily_goal_min | int | 하루 목표 공부 시간(분), 기본 240, 30~720 (#29). 달성률은 오늘 학습 기록 합계로 계산 |
| created_at | timestamptz | default now() |

가입할 때 `auth.users` insert 트리거로 자동 생성한다.

### rooms
| 컬럼 | 타입 | 비고 |
|------|------|------|
| id | uuid PK | gen_random_uuid() |
| name | text not null | 1~40자 |
| owner_id | uuid null | profiles.id. 마지막 참여자인 방장이 탈퇴해 비활성화된 방은 null (#72) |
| is_active | boolean | 기본 true. 남은 참여자가 없는 방장은 탈퇴 시 false가 되고 초대 입장을 막음 (#72) |
| invite_code | text unique not null | 영문·숫자 8자리, 헷갈리는 문자(0/O, 1/I) 제외 |
| max_members | int | default 8 |
| created_at | timestamptz | |

### room_members
| 컬럼 | 타입 | 비고 |
|------|------|------|
| room_id | uuid | rooms.id, on delete cascade |
| user_id | uuid | profiles.id, on delete cascade |
| role | text | check in ('owner','member') |
| joined_at | timestamptz | |
| | | PK (room_id, user_id) |

### room_timers (방당 1행)
| 컬럼 | 타입 | 비고 |
|------|------|------|
| room_id | uuid PK | rooms.id, on delete cascade |
| status | text | check in ('idle','running','paused') |
| phase | text | check in ('focus','break') |
| duration_sec | int | 이번 페이즈의 총 길이 (예: 1500) |
| started_at | timestamptz null | 마지막으로 시작하거나 재개한 시각 (**서버 now()**) |
| elapsed_before_sec | int | 일시정지 전까지 흐른 시간 누계 |
| focus_sec / break_sec | int | 방의 집중·휴식 길이 설정 (기본 3000 / 600, 집중 5~180분·휴식 1~60분) |
| round | int | 몇 번째 집중인지 (휴식 → 집중으로 넘어갈 때 1 증가) |
| updated_by | uuid | |
| updated_at | timestamptz | |

**타이머 계산 방식** (`timerMath.ts`)
- running: `remaining = duration_sec - elapsed_before_sec - (serverNow - started_at)`
- paused: `remaining = duration_sec - elapsed_before_sec`
- `serverNow = Date.now() + offset`. 입장할 때 `server_now()` RPC를 한 번 불러 시계 오차를 보정한다.
- 화면은 로컬 `requestAnimationFrame` 또는 1초 interval로만 갱신한다. **매초 전송은 하지 않는다.**
- 0이 되면 각 클라이언트가 로컬에서 "완료"로 표시한다. 다음 페이즈 전환은 방장이 버튼을 눌러 상태를 바꿀 때만 전송한다.
- 변경은 RPC(`timer_start`, `timer_pause`, `timer_reset`, `timer_set_phase`, `timer_configure`)로만 하고, 시각은 서버의 `now()`로 기록한다. 클라이언트는 Realtime `postgres_changes`로 행 변경을 받는다. 늦게 들어온 사람은 행을 한 번 select하면 된다.

### study_logs
| 컬럼 | 타입 | 비고 |
|------|------|------|
| id | uuid PK | |
| user_id | uuid | profiles.id, 기본값 `auth.uid()`, on delete cascade |
| room_id | uuid null | 어느 방에서 공부했는지 (선택, 내가 멤버인 방만), on delete set null |
| subject | text | 과목/주제, 1~40자 |
| content | text | 공부한 내용, 최대 4000자 (AI 토큰 절약) |
| duration_min | int | 1~720분 |
| created_at | timestamptz | |

### quizzes
| 컬럼 | 타입 | 비고 |
|------|------|------|
| id | uuid PK | |
| user_id | uuid | profiles.id, on delete cascade |
| study_log_id | uuid | (study_log_id, user_id) → study_logs (id, user_id), on delete cascade. 기록 주인에게만 붙는다 |
| questions | jsonb | `[{question, choices[4], answer_index, explanation}]`, 배열 1~10개 |
| model | text | 생성에 쓴 모델명 (기록용) |
| created_at | timestamptz | |

### ai_usage
| 컬럼 | 타입 | 비고 |
|------|------|------|
| user_id | uuid | |
| usage_date | date | `(now() at time zone 'Asia/Seoul')::date`, 한국 시간 자정에 초기화 |
| count | int | |
| | | PK (user_id, usage_date) |

### room_messages (#57)
| 컬럼 | 타입 | 비고 |
|------|------|------|
| id | bigint | identity, 정렬 기준 |
| room_id | uuid | FK → rooms, on delete cascade |
| user_id | uuid | FK → profiles, on delete set null. 회원 탈퇴 시 작성 메시지는 프로필 삭제 트리거로 먼저 삭제 (#72) |
| nickname | text | 보낼 때의 닉네임 (나간 사람 표시용) |
| body | text | 앞뒤 공백 제거 후 1~300자 |
| created_at | timestamptz | |

멤버만 읽고(RLS), 쓰기는 `send_room_message(room_id, body)` RPC로만 한다. 10초에 5개를 넘으면 `TOO_FAST`, 방마다 최근 200개만 남긴다. 새 메시지는 방 채널의 postgres_changes(INSERT)로 받는다.

### 참여자 상태 (DB 테이블 없음)
집중 중·휴식 중·자리비움 같은 상태는 Realtime **Presence**의 payload(`{user_id, nickname, status}`)로만 주고받는다. DB 쓰기가 없어서 무료 티어 부담이 작다.

---

## 4. RLS 정책

**공통 헬퍼** (`security definer`, `set search_path = ''`)
- `is_room_member(room_id uuid) → boolean`
- `is_room_owner(room_id uuid) → boolean`

> room_members 정책 안에서 room_members를 다시 조회하면 무한 재귀가 생기므로 헬퍼 함수로 우회한다.
> 헬퍼는 API에 노출되지 않는 `private` 스키마에 둔다 (`private.is_room_member` 등). 같은 방 멤버 프로필 조회는 `private.shares_room_with(user_id)`로 확인한다.

| 테이블 | SELECT | INSERT | UPDATE | DELETE |
|--------|--------|--------|--------|--------|
| profiles | 본인, 또는 같은 방 멤버 | (트리거) | 본인 (nickname, daily_goal_min만) | ✗ |
| rooms | `is_room_member(id)` | ✗ → RPC `create_room` | `is_room_owner(id)` (name, max_members만) | `is_room_owner(id)` |
| room_members | `is_room_member(room_id)` | ✗ → RPC `join_room_by_code` | ✗ | 멤버 본인(나가기). 방장은 다른 멤버 강퇴만 가능, 방장은 나가지 않고 방을 삭제 |
| room_timers | `is_room_member(room_id)` | ✗ (create_room에서 생성) | ✗ → RPC (방장만) | ✗ (cascade) |
| study_logs | 본인 | 본인 (`user_id = auth.uid()`, 방은 `is_room_member`) | 본인 (subject, content, duration_min만) | 본인 |
| quizzes | 본인 | ✗ (Edge Function, service role) | ✗ | 본인 |
| ai_usage | 본인 | ✗ | ✗ | ✗ |

**RPC (security definer, 내부에서 `auth.uid()`와 권한 검사)**
- `create_room(name)`: rooms, room_members(owner), room_timers를 한 트랜잭션에서 생성한다.
- `join_room_by_code(code)`: 코드로 방을 찾고 정원을 확인한 뒤 member로 추가한다. 비멤버는 RLS 때문에 rooms를 볼 수 없어서 이 함수로만 입장한다.
- `regenerate_invite_code(room_id)`: 방장만 실행할 수 있다.
- `transfer_ownership(room_id, new_owner_id)`: 방장만 같은 방 멤버에게 방장을 넘긴다. 이전 방장은 멤버가 되어 나갈 수 있다.
- 한 사용자가 참여할 수 있는 방은 최대 10개다 (무료 티어 보호). 초대 코드는 대소문자·하이픈·공백을 가리지 않는다.
- RPC 오류는 message에 고정 코드(`NOT_AUTHENTICATED`, `INVALID_NAME`, `INVALID_CAPACITY`, `ROOM_LIMIT`, `ROOM_NOT_FOUND`, `ROOM_FULL`, `NOT_OWNER`, `INVALID_TARGET`, `NOT_MEMBER`)를 넣고, 화면에서 한국어 문장으로 바꾼다.
- `timer_*`: 방장만 실행할 수 있고(아니면 `NOT_OWNER`), 시각은 `now()`로 기록한다. 일시정지할 때 누계는 페이즈 길이를 넘지 않는다. `timer_configure`는 길이 범위를 벗어나면 `INVALID_DURATION`, `timer_set_phase`는 알 수 없는 페이즈면 `INVALID_PHASE`.
- `server_now()`: 시계 오차 보정용.
- `consume_ai_quota(user_id, limit)` / `refund_ai_quota(user_id, usage_date default 오늘)`: **anon과 authenticated의 execute 권한을 revoke**하고 service role만 호출한다. `insert … on conflict do update set count = count + 1 where count < limit returning count`로 원자적으로 차감하고, 차감하면 오늘 쓴 횟수를, 한도에 닿았으면 null을 돌려준다(→ 429). 동시에 30번 불러도 한도(5)만큼만 성공하는 것을 확인했다 (#18).

**Realtime 채널 권한**
- 채널 `room:{room_id}`는 **private 채널**로 만든다. `realtime.messages`에 RLS를 걸어 `is_room_member`인 사용자만 Presence에 참여할 수 있게 한다.
- `postgres_changes`(room_timers)에는 테이블 RLS가 그대로 적용된다.
- 같은 채널로 멤버 구성 변경 알림(Broadcast `members_changed`)도 보낸다. 받은 화면은 멤버 목록을 다시 불러온다.
- 클라우드 프로젝트에서는 Realtime 설정의 public 채널 허용을 끈다 (#6). private 채널만 쓰므로 영향이 없다.

---

## 5. AI 퀴즈 흐름 (Edge Function `generate-quiz`)

1. 요청 헤더의 JWT로 사용자를 확인한다 (`auth.getUser`).
2. `consume_ai_quota`를 호출하고, 한도를 넘었으면 **429**를 반환한다.
3. 사용자 JWT로 만든 클라이언트로 study_log를 조회한다. RLS 덕분에 남의 기록은 자동으로 막힌다.
4. `_shared/ai.ts`의 `generateQuiz()`를 호출하고, 응답은 JSON 모드로 요청한다.
5. `quizSchema.ts`로 검증한다. 실패하면 1회 재시도하고, 그래도 실패하면 `refund_ai_quota` 후 502를 반환한다.
6. quizzes에 insert하고 결과를 반환한다.

> Gemini 무료 티어의 분당·일일 한도는 수시로 바뀐다. 착수 전에 공식 문서에서 현재 값을 확인하고 `AI_DAILY_LIMIT`을 그보다 넉넉히 낮게 잡는다.
>
> 2026-12-19 AI Studio Rate limit 화면 기준: `gemini-3.5-flash-lite`는 무료로 분당 15회, 하루 500회(프로젝트 전체, 태평양 시간 자정 초기화). 다른 Flash 모델은 하루 20회라 Flash Lite를 쓴다. 퀴즈 1개에 최대 2번(재시도) 부르므로 `AI_DAILY_LIMIT=5`면 하루 최소 50명이 쓸 수 있다.

**구현 (#20)**: `supabase/functions/generate-quiz/index.ts`
- `POST { study_log_id }` → 201 `{ quiz, usage: { used, limit } }`, `GET` → `{ usage }` (화면의 남은 횟수 표시용)
- 기록은 한도를 차감하기 전에 읽어서, 없는 기록·남의 기록(404)은 횟수를 쓰지 않는다.
- 오류는 `{ error, message, usage? }`: `NOT_AUTHENTICATED`(401), `INVALID_REQUEST`(400), `LOG_NOT_FOUND`(404), `DAILY_LIMIT`(429), `AI_BUSY`(503, 제공사 한도), `AI_BAD_RESPONSE`·`AI_FAILED`(502), `AI_NOT_CONFIGURED`·`SERVER_ERROR`(500). 한도 차감 뒤 실패하면 모두 1회를 되돌린다.
- 로컬 실행: `supabase/functions/.env`(커밋 안 함, `.env.example` 참고)에 키를 넣고 `npm run functions:serve`.

---

## 6. 무료 티어 체크리스트

- **Supabase Free**: DB 용량, Realtime 동시 접속 수·메시지 수, Edge Function 호출 수에 한도가 있다. 1주일 동안 활동이 없으면 프로젝트가 일시정지되므로 데모 전에 확인한다.
- **Supabase Auth 기본 SMTP**: 시간당 발송 수가 매우 적다. 개발 중에는 이메일 확인을 끄거나, 비밀번호 로그인 위주로 테스트한다.
- **Cloudflare Workers Free**: 정적 자산 요청은 무료이고, Workers Builds는 월 빌드 시간 한도가 있다. main 병합 때 배포하고 PR 브랜치는 미리보기 빌드만 쓴다.
- **Realtime 절약**: 타이머는 상태가 바뀔 때만 쓰고, Presence는 상태가 바뀔 때만 `track`한다. 방을 나가면 채널을 `removeChannel`로 정리한다.

---

## 7. 테스트 (핵심만)

| 대상 | 도구 | 케이스 |
|------|------|--------|
| `timerMath.ts` | Vitest | running·paused·0 이하 클램프·시계 오차 적용 |
| `quizSchema.ts` | Vitest (또는 deno test) | 정상 JSON, 필드 누락, 코드블록(```json)으로 감싼 응답 |
| RLS·쿼터 | pgTAP (`supabase test db`) | 비멤버는 방을 조회할 수 없음, 멤버는 타이머를 수정할 수 없음, 하루 한도를 넘으면 차감 실패 |

그 밖의 UI 테스트는 하지 않는다. 대신 이슈마다 브라우저 두 개로 수동 확인한다.

---

## 8. 4주 작업 순서

이슈 번호는 GitHub Issue 번호와 같다 (#1은 작업 흐름 설정에 사용). 이슈 하나 = 브랜치 하나 + PR 하나 + devlog 기록.

### 1주차: 기반 (가볍게)
- **#2** Vite + React + TS 초기화, oxlint/Prettier, `.gitignore`, `.env.example`
- **#3** 로컬 Supabase(Docker) 시작, `supabase/` 초기화, `lib/supabase.ts`, DB 타입 생성, 읽기 전용 Supabase MCP
- **#4** profiles 테이블, 가입 트리거, RLS
- **#26** 디자인 시스템 설정 (Tailwind + shadcn/ui + Pretendard)
- **#5** 로그인·회원가입·로그아웃 화면, 세션 가드 라우팅

> 목표: 로컬에서 로그인까지 된다. (번호와 진행 순서가 다르다: #4 → #26 → #5)

### 2주차: 방과 실시간 참여자
- **#7** rooms·room_members 테이블, 헬퍼 함수, RLS
- **#8** `create_room`, `join_room_by_code`, `regenerate_invite_code` RPC
- **#35** 방장 넘기기 `transfer_ownership` RPC (계획 추가, 화면은 #10)
- **#9** 로비 화면 (내 방 목록, 방 만들기, 코드로 입장)
- **#10** 방 화면, 멤버 목록, 나가기·강퇴
- **#11** private 채널 권한 설정, Presence로 참여자 상태 표시
- **#12** pgTAP: 비멤버 조회 차단 테스트

### 3주차: 공유 타이머와 학습 기록
- **#13** room_timers 테이블, timer RPC, `server_now()`
- **#14** `timerMath.ts`와 Vitest 테스트
- **#15** `useRoomTimer` (postgres_changes 구독, 시계 오차 보정), 타이머 UI (방장만 조작)
- **#16** 타이머와 Presence 연동 (집중 중이면 상태 자동 표시)
- **#17** study_logs 테이블, RLS, 기록 작성·목록 화면

### 4주차: AI 퀴즈와 마무리
- **#18** quizzes·ai_usage 테이블, 쿼터 함수, pgTAP 쿼터 테스트
- **#19** `_shared/ai.ts` (Gemini 어댑터), `quizSchema.ts`와 테스트
- **#20** `generate-quiz` Edge Function (로컬 실행, 로컬 secrets 설정)
- **#21** 퀴즈 화면 (생성, 풀기, 남은 횟수 표시, 429 처리)
- **#22** 에러·로딩 상태 정리, 모바일 레이아웃 점검
- **#6** 클라우드 Supabase 프로젝트로 이전(`supabase db push`, secrets), Cloudflare 배포, Realtime public 채널 허용 끄기
  - [x] Cloudflare Workers를 GitHub와 연결 (main 자동 배포, PR 미리보기). 주소: `study-room.studymate-web-7c0b15.workers.dev`
  - [x] 서버 주소가 없으면 빈 화면 대신 "준비 중" 화면
  - [ ] 클라우드 Supabase 프로젝트 (무료 자리가 생기면): `supabase login` → `link` → `db push --dry-run` → `db push` → `functions deploy generate-quiz` → `secrets set --env-file supabase/functions/.env`
  - [ ] 대시보드: Realtime public 채널 허용 끄기, Auth Site URL·Redirect URL을 배포 주소로, 이메일 확인 여부 결정
  - [ ] Cloudflare 빌드 변수 `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` 넣고 다시 배포
- **#23** README 작성 (전체를 한 번에), 최종 배포 (배포 주소 연결은 #6 체크리스트에서 마무리)

### 추가 기능
- **#55** 저장소 정리 (README 간결화, 작업용 문서 제외)
- **#57** 방 채팅 (최근 메시지 저장, 실시간 전달, 도배 제한)

---

## 9. 나중에 할 것 (이번 범위 밖)
- 소셜 로그인, 공부 시간 통계·랭킹, 퀴즈 오답 노트
