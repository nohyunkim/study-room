# 개발 기록

## [#0] 기획 문서와 작업 규칙 (2026-12-17)
- 무엇을: `docs/plan.md`(폴더 구조, DB·RLS, 4주 일정)와 `CLAUDE.md`(보안·작업 규칙)를 작성했다.
- 왜: 코드를 쓰기 전에 무료 티어 제약, 권한 모델, 타이머 동기화 방식을 먼저 정해서 나중에 구조를 뒤엎지 않으려고.
- 겪은 문제: 상위 폴더(`Code/`)가 이미 git 저장소라서 `study-room`에 별도 저장소를 만들었다.

## [#0] 디자인 스킬, Playwright MCP 설정 (2026-12-17)
- 무엇을: 디자인 스킬 3종(design-taste-frontend, emil-design-eng, impeccable)과 Playwright MCP를 프로젝트 범위로 설치했다.
- 왜: UI 작업 때 디자인 기준을 일정하게 유지하고, 브라우저에서 직접 화면을 확인하려고.
- 겪은 문제: `claude` CLI가 PATH에 없어서 `.mcp.json`을 직접 작성했다. Windows의 CRLF 변환 때문에 sh 런처가 깨질 수 있어서 `.gitattributes`로 LF를 고정했다.

## [#1] GitHub 이슈·브랜치·PR 작업 흐름 설정 (2026-12-17)
- 무엇을: gh CLI를 설치하고 CLAUDE.md에 "이슈 → 브랜치 → PR → 사용자가 병합" 규칙을 넣었다. plan.md의 이슈 22개를 GitHub Issue(#2~#23)로 만들고 주차 라벨을 붙였다.
- 왜: `main`에 직접 커밋하는 대신 변경마다 리뷰할 수 있는 단위를 남기고, 진행 상황을 GitHub에서 한눈에 보려고.
- 겪은 문제: 이 작업용 이슈가 #1을 차지해서 plan.md 번호를 하나씩 밀었다. 백그라운드로 띄운 gh 로그인이 승인되지 않아서 사용자 터미널에서 직접 로그인했다.

## [#2] Vite + React + TS 초기화 (2026-12-17)
- 무엇을: Vite react-ts 템플릿으로 프로젝트를 만들고 oxlint, Prettier, strict TS, `.env.example`, 기본 npm 스크립트를 설정했다. 데모 화면과 README는 가져오지 않았다.
- 왜: 이후 이슈에서 바로 기능 코드를 쓸 수 있도록 검사·빌드 명령을 먼저 갖추려고.
- 겪은 문제: 최신 Vite 템플릿은 ESLint 대신 oxlint를 쓴다. 같은 역할이라 그대로 썼다. oxlint가 `.claude` 스킬 파일까지 검사해서 제외했고, tsconfig에 `strict`가 명시되지 않아 직접 켰다.

## [#3] 로컬 Supabase 연결 (2026-12-17)
- 무엇을: Supabase CLI로 Docker 위에 로컬 Supabase를 띄우고 `lib/supabase.ts`, DB 타입 생성 스크립트, 읽기 전용 Supabase MCP를 설정했다. 회원가입·로그인이 되는 것까지 확인했다.
- 왜: 무료 플랜 활성 프로젝트 한도(계정당 2개)가 다른 프로젝트로 차 있어서, 개발은 로컬에서 하고 배포(#6)는 마지막으로 미뤘다. 스키마를 마이그레이션 파일로만 관리하면 나중에 클라우드로 그대로 옮길 수 있다.
- 겪은 문제: `main`을 받아온 뒤 Windows 줄바꿈(CRLF) 때문에 Prettier 검사가 실패해서 `.gitattributes`로 전체 LF를 고정했다. Supabase가 anon key 대신 publishable key를 권장해서 환경변수 이름을 `VITE_SUPABASE_PUBLISHABLE_KEY`로 바꿨다.

## [#4] profiles 테이블, 가입 트리거, RLS (2026-12-17)
- 무엇을: 가입하면 트리거가 profiles 행을 만들고(닉네임이 없거나 짧으면 이메일 앞부분, 20자 초과는 자름), RLS로 본인 조회·본인 닉네임 수정만 허용했다.
- 왜: 닉네임 오류로 가입 자체가 실패하면 안 돼서 트리거에서 값을 보정했다. 컬럼 단위 권한(`grant update (nickname)`)으로 id·created_at 변조도 막았다. 같은 방 멤버 조회는 방 테이블이 생기는 #7에서 정책을 넓힌다.
- 겪은 문제: 없음. 계정 4개로 13개 경우(남의 프로필 조회·수정, 직접 insert/delete, 비로그인 조회 등)를 확인했고 Supabase advisor도 깨끗했다.
