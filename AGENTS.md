# StudyRoom 작업 규칙

- 작업 전 Git status, diff, stash, 관련 PR 상태를 확인한다. 미커밋 파일과 stash를 보존한다.
- E2E는 로컬 Supabase에서만 실행한다. 기존 DB에 `db:reset`을 실행하거나 Docker 볼륨을 삭제하지 않는다.
- 검증 명령: `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm test`, `npm run build`, `npm run test:db:fresh`, `npm run test:e2e`.
- 운영 Supabase, 실제 Gemini, 결제, PR 병합, main 병합, 운영 배포는 별도 작업으로 다룬다.
- 개발 보고서와 테스트 캡처는 로컬에 보관하고 서비스 코드, 테스트, 필수 설정만 Git에 올린다.
