# StudyRoom

같이 앉아서, 각자 집중하는 온라인 독서실.

초대 코드로 들어온 2~8명이 **같은 타이머로 집중하고 쉬고**, 옆자리 스탠드가 켜진 걸 보며 버틴다. 공부가 끝나면 **학습 기록**을 남기고, 그 기록으로 만든 **AI 복습 퀴즈**를 푼다.

![방 화면: 공유 타이머와 열람실 좌석](docs/images/room.png)

> **배포:** 프론트엔드는 Cloudflare Workers에 연결되어 main에 병합될 때마다 자동 배포된다 (https://study-room.studymate-web-7c0b15.workers.dev). 클라우드 Supabase 프로젝트는 무료 플랜 자리가 생기면 옮길 예정이라, 지금 배포 주소는 "준비 중" 화면을 보여준다. 모든 기능은 [로컬 실행](#로컬에서-실행하기)으로 확인할 수 있다. 남은 단계는 [plan.md 8장 #6](docs/plan.md)에 있다.

## 주요 기능

| 기능 | 내용 |
| --- | --- |
| 방과 초대 코드 | 이메일로 가입하고 방을 만든다. 초대 코드로 들어오며, 방장은 정원·이름 변경, 내보내기, 방장 넘기기, 코드 재발급을 할 수 있다. 한 사람이 10개 방까지 참여한다. |
| 공유 집중 타이머 | 방장이 시작·일시정지·넘기기를 하면 방 전체 화면이 같이 움직인다. 집중·휴식 시간은 방마다 정하고, 끝나는 시각과 다음 단계가 보인다. |
| 열람실 좌석 | 누가 집중 중·휴식 중·자리 비움·미접속인지 좌석으로 보여준다. 상태는 아이콘과 글자로 구분하고, 탭을 내리면 자동으로 "자리 비움"이 된다. |
| 학습 기록과 하루 목표 | 과목·공부 시간·내용을 남기고 날짜별로 모아 본다. 오늘 공부한 시간과 하루 목표 달성률을 방 화면에서 바로 본다. |
| AI 복습 퀴즈 | 내가 쓴 기록 하나로 4지선다 5문제를 만든다. 한 문제씩 풀며 바로 정답과 해설을 보고, 끝나면 점수와 전체 다시 보기를 본다. 하루 5회까지. |

<table>
  <tr>
    <td width="62%"><img src="docs/images/logs.png" alt="학습 기록 화면" /></td>
    <td><img src="docs/images/mobile.png" alt="휴대폰에서 본 방 화면" /></td>
  </tr>
  <tr>
    <td colspan="2"><img src="docs/images/quiz.png" alt="퀴즈 풀기 화면" /></td>
  </tr>
</table>

## 기술 스택

- **프론트엔드:** React 19, TypeScript, Vite, Tailwind CSS v4, shadcn/ui(Radix), React Router
- **백엔드:** Supabase (Auth, Postgres + RLS, Realtime, Edge Functions)
- **AI:** Gemini API (`gemini-3.5-flash-lite`, 구조화된 JSON 출력). Edge Function 안에서만 호출한다.
- **배포:** Cloudflare Workers (정적 자산, GitHub 연결 자동 배포·PR 미리보기)
- **테스트·도구:** Vitest, pgTAP, oxlint, Prettier

모든 서비스를 무료 플랜 안에서 쓰도록 설계했다.

## 설계에서 신경 쓴 점

**타이머는 시각 하나만 공유한다.** 서버가 `started_at`을 `now()`로 기록하고, 각 화면이 남은 시간을 직접 계산한다. 시작·일시정지·넘기기처럼 상태가 바뀔 때만 RPC로 쓰고 매초 보내지 않는다. 기기 시계가 틀려도 화면이 맞도록, 서버 시각을 세 번 재서 왕복 시간이 가장 짧은 값으로 오차를 보정한다. 계산은 순수 함수(`timerMath.ts`)로 분리해 테스트했다.

**참여자 상태는 DB에 저장하지 않는다.** 집중·휴식·자리 비움은 Realtime Presence로만 주고받는다. 방 하나에 private 채널 하나를 쓰고, 채널 참여 권한은 `realtime.messages`의 RLS로 방 멤버에게만 준다. 연결이 끊겼다 다시 붙으면 타이머를 다시 읽어 놓친 변경을 맞춘다.

**권한은 전부 DB가 판단한다.** 모든 테이블에 RLS를 걸었다. 방 생성·입장·방장 넘기기·타이머 조작처럼 여러 행을 함께 바꾸는 일은 `security definer` RPC로만 하고, 오류는 `ROOM_FULL` 같은 코드로 돌려줘 화면에서 문장으로 바꾼다. 헬퍼 함수는 API에 노출되지 않는 `private` 스키마에 둔다.

**AI 호출은 서버에서만, 한도는 원자적으로.** 브라우저는 Edge Function(`generate-quiz`)만 부른다. 함수는 내 기록인지 먼저 확인한 뒤, `insert … on conflict do update … where count < limit` 한 문장으로 하루 횟수를 차감한다. 한도 5에 동시 요청 30개를 보내도 정확히 5개만 통과하는 것을 확인했다. 모델 응답은 스키마 검사를 거쳐 저장하고, 형식이 틀리면 한 번 더 요청한다. 그래도 실패하거나 제공사 한도에 걸리면 차감한 횟수를 되돌린다. 제공사와 모델 이름은 `_shared/ai.ts`와 환경변수에만 있어서 다른 제공사로 바꾸기 쉽다.

**비밀값은 브라우저에 없다.** 프론트엔드에는 공개해도 되는 `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`만 있다. AI 키와 service role 키는 Edge Function의 secrets에만 둔다.

## 로컬에서 실행하기

### 준비물

- Node.js 22 이상
- [Docker Desktop](https://www.docker.com/products/docker-desktop/) (로컬 Supabase가 컨테이너로 뜬다)
- AI 퀴즈까지 쓰려면 [Google AI Studio](https://aistudio.google.com/) API 키 (무료)

Supabase CLI는 개발 의존성에 들어 있어서 따로 설치하지 않아도 된다.

### 순서

```bash
npm install

# 1. 로컬 Supabase 시작 (처음엔 이미지를 받느라 몇 분 걸린다)
npm run db:start
npm run db:reset          # supabase/migrations/를 처음부터 적용

# 2. 프론트엔드 환경변수
cp .env.example .env
npm run db:status         # 나오는 API URL과 Publishable key를 .env에 넣는다

# 3. (선택) AI 퀴즈용 Edge Function
cp supabase/functions/.env.example supabase/functions/.env
# supabase/functions/.env의 AI_API_KEY에 키를 넣는다
npm run functions:serve   # 별도 터미널에서 켜 둔다

# 4. 개발 서버
npm run dev               # http://localhost:5173
```

로컬에서는 이메일 인증을 껐기 때문에 아무 이메일로 바로 가입할 수 있다. 실시간 기능은 브라우저 창 두 개(하나는 시크릿 창)로 다른 계정에 로그인하면 확인할 수 있다. DB는 Studio(http://127.0.0.1:54323)에서 볼 수 있다.

`.env`와 `supabase/functions/.env`는 커밋하지 않는다 (`.gitignore`에 있음).

## 테스트

```bash
npm test          # Vitest: 타이머 계산(timerMath), AI 응답 검사(quizSchema)
npm run db:test   # pgTAP: RLS, 방·타이머 RPC 권한, 학습 기록, AI 하루 한도 (로컬 Supabase 필요)
```

핵심 로직만 자동 테스트한다. 화면은 이슈마다 브라우저 두 개로 직접 확인했다 (Vitest 41개, pgTAP 142개).

그 밖의 명령: `npm run lint`(oxlint), `npm run format:check`(Prettier), `npm run build`(타입 검사 후 빌드), `npm run db:types`(DB 스키마로 TypeScript 타입 생성).

## 폴더 구조

```
src/
├─ pages/              # 화면 단위 (로비, 방, 학습 기록, 퀴즈, 로그인)
├─ features/           # 기능별 훅·컴포넌트
│  ├─ auth/            #   세션, 로그인 필요 화면 보호
│  ├─ rooms/           #   방 목록·상세, RPC 호출, 오류 문장
│  ├─ timer/           #   timerMath(순수 함수), useRoomTimer, 타이머 패널
│  ├─ presence/        #   Realtime 채널, 상태 정의(status.ts)
│  ├─ study-logs/      #   기록·하루 목표
│  └─ quiz/            #   퀴즈 만들기·풀기
├─ components/         # 헤더, 공용 대화상자, shadcn/ui
└─ lib/                # Supabase 클라이언트, 날짜·시간 포맷
supabase/
├─ migrations/         # 스키마·RLS·RPC (스키마 변경은 여기서만)
├─ tests/              # pgTAP
└─ functions/
   ├─ _shared/         # ai.ts(제공사 어댑터), quizSchema.ts, cors.ts
   └─ generate-quiz/   # 퀴즈 생성 Edge Function
```

## 문서

- [docs/plan.md](docs/plan.md): 기능, 테이블, RLS 정책, AI 퀴즈 흐름, 무료 티어 한도, 작업 순서
- [docs/devlog.md](docs/devlog.md): 이슈별로 무엇을, 왜 했고 어떤 문제를 겪었는지
- [PRODUCT.md](PRODUCT.md), [DESIGN.md](DESIGN.md): 사용자와 목적, 색·서체·컴포넌트 규칙 ("독서실 좌석 · 와인색 칸막이")
