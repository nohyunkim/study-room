# StudyRoom 작업 인수인계

- 작업을 시작할 때 `git status --short --branch`, diff, stash, 원격 PR 상태를 확인한다. 미커밋 파일과 기존 로컬 DB는 보존한다.
- STEP 5의 main 기반 브랜치는 `issue/67-test-automation`, Issue는 #67, Draft PR은 #68이다. STEP 5.5의 작업 브랜치 의존 관계는 #68 → Draft PR #66 (`issue/65-ai-quiz-reliability`) → Draft PR #69 (`issue/67-ai-integration`)이다. #66에는 #68 변경을 git merge로 반영하고 #69에는 #66 변경을 git merge로 반영한다. 실제 PR Merge와 main 병합은 별도 작업이다.
- 로컬 검증: `npm ci`, `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm test`, `npm run build`, `npm run test:db:fresh`, `npm run test:e2e`.
- E2E는 로컬 Supabase 전용이다. 기존 DB에 `db:reset`을 실행하지 않는다. CI는 새 러너의 Supabase를 사용한다.
- 운영 Supabase, 실제 Gemini, 결제, PR의 실제 Merge, main 병합, 운영 배포는 이 작업의 범위 밖이다.
- 최신 진행 상황, 실패 재현, 남은 검증은 [docs/step5-handoff.md](docs/step5-handoff.md)에 기록한다.
