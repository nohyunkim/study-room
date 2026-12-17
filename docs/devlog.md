# 개발 기록

## [#0] 기획 문서와 작업 규칙 (2026-12-17)
- 무엇을: `docs/plan.md`(폴더 구조, DB·RLS, 4주 일정)와 `CLAUDE.md`(보안·작업 규칙)를 작성했다.
- 왜: 코드를 쓰기 전에 무료 티어 제약, 권한 모델, 타이머 동기화 방식을 먼저 정해서 나중에 구조를 뒤엎지 않으려고.
- 겪은 문제: 상위 폴더(`Code/`)가 이미 git 저장소라서 `study-room`에 별도 저장소를 만들었다.

## [#0] 디자인 스킬, Playwright MCP 설정 (2026-12-17)
- 무엇을: 디자인 스킬 3종(design-taste-frontend, emil-design-eng, impeccable)과 Playwright MCP를 프로젝트 범위로 설치했다.
- 왜: UI 작업 때 디자인 기준을 일정하게 유지하고, 브라우저에서 직접 화면을 확인하려고.
- 겪은 문제: `claude` CLI가 PATH에 없어서 `.mcp.json`을 직접 작성했다. Windows의 CRLF 변환 때문에 sh 런처가 깨질 수 있어서 `.gitattributes`로 LF를 고정했다.
