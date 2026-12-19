# StudyRoom 작업 규칙

React + TypeScript + Vite + Supabase, Cloudflare Workers(정적 자산) 배포. 전체 계획은 [docs/plan.md](docs/plan.md)를 따른다.

## 보안 (반드시 지킴)
- **비밀키는 절대 코드에 넣지 않는다.** API 키, service role 키, 토큰을 소스·테스트·문서·커밋 메시지 어디에도 쓰지 않는다.
- 프론트에는 `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`만 둔다. `AI_API_KEY`와 `SUPABASE_SERVICE_ROLE_KEY`는 `supabase secrets`에만 두고 Edge Function 안에서만 읽는다. 비밀값에 `VITE_` 접두사를 붙이지 않는다.
- **`.env` 파일은 커밋하지 않는다.** `.env.example`에 키 이름만 적는다. 커밋 전에 `git status`로 `.env*` 파일이 스테이징되지 않았는지 확인한다.
- 새 테이블은 만들 때 RLS를 켜고 정책도 같은 마이그레이션에 넣는다.

## 작업 방식
- **작업은 이슈 단위로 한다.** plan.md 8장의 이슈 번호를 따르고, 한 번에 이슈 하나만 진행한다.
- **이슈가 끝날 때마다 커밋한다.** 커밋 메시지 형식: `[#번호] 한 줄 요약`
- **이슈가 끝날 때마다 `docs/devlog.md`에 2~3줄을 추가한다.** 무엇을 했는지, 왜 그렇게 했는지, 겪은 문제를 적는다 (아래 형식 참고). devlog는 같은 커밋에 포함한다.
- **이슈가 끝나면 변경한 내용을 3줄로 요약해서 보고한다.**
- README는 모든 기능을 마친 뒤 마지막 이슈(#23)에서 한 번에 작성한다. 그 전에는 만들거나 고치지 않는다.

### devlog 형식
```
## [#번호] 이슈 제목 (YYYY-MM-DD)
- 무엇을: …
- 왜: …
- 겪은 문제: … (없으면 "없음")
```

### GitHub 흐름 (gh CLI 사용)
1. **시작:** 이슈 번호는 GitHub Issue 번호와 같다. 최신 `main`에서 `issue/<번호>-<짧은-영문-설명>` 브랜치를 만든다 (예: `issue/2-vite-setup`).
2. **작업:** 커밋과 devlog를 그 브랜치에 쌓고 `git push -u origin <브랜치>`로 올린다.
3. **마무리:** `gh pr create --base main`으로 PR을 만든다. 제목은 `[#번호] 요약`, 본문에는 3줄 요약, 확인 방법, `Closes #번호`를 넣는다.
4. **병합은 사용자가 한다.** Claude는 PR을 merge하지 않고, `main`에 직접 push하지 않는다.
5. 다음 이슈는 PR이 병합된 뒤 `main`을 pull한 상태에서 시작한다.
6. 계획에 없던 작업이 생기면 `gh issue create`로 새 이슈를 만들고 같은 흐름을 따른다.

## 설계 규칙
- **무료 티어 안에서만** 만든다. 유료 기능이 필요해 보이면 구현하지 말고 먼저 묻는다.
- **AI 제공사와 모델 이름**은 `supabase/functions/_shared/ai.ts`와 환경변수(`AI_PROVIDER`, `AI_MODEL`)에만 둔다. 다른 파일에서 제공사 SDK나 모델명을 직접 쓰지 않는다.
- **타이머**는 서버가 기록한 `started_at`을 기준으로 클라이언트가 계산한다. 상태가 바뀔 때만 RPC로 쓰고, 매초 전송하지 않는다.
- 참여자 상태는 Presence로만 주고받고 DB에 저장하지 않는다.
- AI 호출은 Edge Function에서만 하고, 사용자별 하루 한도(`AI_DAILY_LIMIT`)를 서버에서 원자적으로 확인한다.
- 스키마 변경은 `supabase/migrations/`의 SQL 파일로만 한다. 대시보드에서 직접 바꾸지 않는다.

## 디자인
- 기준 문서: `PRODUCT.md`(누가·왜 쓰는지), `DESIGN.md`(색·서체·컴포넌트 규칙), `.impeccable/surfaces/`(화면별 방향, 로컬 전용). UI 작업 전에 읽고, 화면을 만들거나 다듬을 때는 impeccable 스킬을 쓴다.
- 방향: "독서실 좌석 · 와인색 칸막이". 밝은 테마 하나만 쓴다. 초록·청록·파랑·크림 계열은 쓰지 않는다 (다른 프로젝트와 겹침).
- 색은 `src/index.css`의 토큰(`wine-*`, `lamp*`, `ink*`, `line*`, `ground`, `surface`)만 쓴다. 컴포넌트에 hex를 직접 쓰지 않는다 (SVG 일러스트 내부는 예외).
- 스탠드색(`lamp`)은 "집중 중"과 진행 표시에만 쓴다. 장식용으로 쓰지 않는다.
- 참여자 상태 이름·아이콘은 `src/features/presence/status.ts`에서만 정의한다. 상태는 색만으로 구분하지 않고 항상 아이콘과 글자를 같이 쓴다.
- 시간·숫자는 `tabular` 유틸리티로 고정폭 숫자를 쓴다.
- shadcn 컴포넌트는 `npx shadcn@latest add <이름>`으로 추가한다. `src/components/ui/`는 생성물이라 꼭 필요할 때만 고친다.

## 테스트
- 핵심만 테스트한다: `timerMath`, `quizSchema` (Vitest), RLS·쿼터 (pgTAP). 나머지는 브라우저 두 개로 수동 확인한다.

## 명령어
- `npm run dev`: 개발 서버 (http://localhost:5173)
- `npm run build`: 타입 검사 후 프로덕션 빌드 (`dist/`)
- `npm run lint`: oxlint 검사 (`.claude/`는 제외)
- `npm run typecheck`: TypeScript 검사만
- `npm test`: Vitest 단위 테스트 (`timerMath` 등). `npm run test:watch`는 저장할 때마다 다시 실행
- `npm run format` / `npm run format:check`: Prettier 적용 / 확인
- PR 올리기 전에 `npm run lint && npm run format:check && npm test && npm run build`가 통과해야 한다.

### Supabase (로컬, Docker Desktop이 켜져 있어야 함)
- `npm run db:start` / `npm run db:stop`: 로컬 Supabase 시작 / 중지
- `npm run db:status`: 접속 주소와 로컬 키 확인 (Studio: http://127.0.0.1:54323)
- `npm run db:reset`: DB를 지우고 `supabase/migrations/`를 처음부터 다시 적용
- `npm run db:test`: `supabase/tests/`의 pgTAP 테스트 실행 (RLS·RPC 권한). 마이그레이션을 바꾸면 반드시 실행한다
- `npm run db:types`: DB 스키마로 `src/types/database.ts` 재생성. 마이그레이션을 바꾸면 반드시 실행한다
- 새 마이그레이션: `npx supabase migration new <이름>`
- `npm run functions:serve`: Edge Function 로컬 실행 (`supabase/functions/.env`의 비밀값 사용, 이 파일은 커밋하지 않는다)
- Supabase MCP는 로컬 DB에 **읽기 전용**으로 연결되어 있다. 스키마 변경은 MCP가 아니라 마이그레이션 파일로 한다.
