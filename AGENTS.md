# AGENTS.md

## Operational Commands

패키지 매니저와 런타임은 bun 고정. npm/yarn/pnpm 사용 금지.

- 개발 서버(API + Vite 동시): `bun run dev`
- API 서버만: `bun run server` (포트 3002)
- 테스트 전체: `bun run test` (`vitest run`, src와 server 테스트 모두 포함)
- 단일 파일 테스트: `bun run test -- server/generator.test.ts`
- 타입체크 + 빌드: `bun run build`
- 린트: `bun run lint`
- `tsc`는 `npx tsc`로 호출하지 마라. 로컬에 설치돼 있어도 npx가 무관한 패키지를 실행한 사례가 있다. `bun run build` 또는 `./node_modules/.bin/tsc -b`를 사용한다.
- 변경 후 완료 보고 전에 `bun run lint`, `bun run test`, `bun run build`를 모두 통과시킨다.

## Golden Rules

### Immutable

- API 키 값은 클라이언트 응답에 절대 포함하지 마라. `/api/config`는 키 보유 여부(boolean)만 반환한다. (`server/index.ts:147-157`, 키 출처 `:59-62`)
- `.env`는 커밋하지 마라. `.gitignore:32`에서 제외돼 있으며, 이 규칙을 지우지 마라.
- 민감 파일(`.env*`, `*credential*`, `*secret*`, `*.pem`, `*.key`, SSH/AWS 키, `.claude/settings.local.json`)은 읽거나 수정하거나 셸로 접근하지 마라. `.claude/settings.json`의 `permissions.deny`가 이를 차단하며, 이 deny 항목을 삭제·완화하지 마라. 키 값이 필요하면 사용자에게 요청한다. 차단을 우회하는 시도(다른 도구, 경로 변형, 복사 후 읽기)도 금지한다.
- Google API는 키를 URL 쿼리로 전달한다 (`server/index.ts:99`). 에러 메시지에 요청 URL이나 fetch 에러 객체 전체를 넣지 마라. 현재는 HTTP 상태 코드만 메시지에 담는다 (`:85`, `:112`).
- 서버와 프론트엔드 간 계약은 `Provider` 타입과 `/api/generate`(JSON) 및 `/api/generate/stream`(NDJSON `delta`/`done`/`error` 이벤트) 요청/응답 형태다. 프론트엔드는 스트림 엔드포인트를 쓴다. 한쪽을 바꾸면 `src/types/index.ts`(`StreamEvent`), `src/utils/streamEvents.ts`, `src/hooks/useComponentGenerator.ts`, `server/index.ts`, `server/stream.ts`(`StreamEvent`)를 함께 바꾼다. `StreamEvent`는 두 곳에 중복 정의돼 있으므로 항상 같이 수정한다.

### Do's and Don'ts

- 포트 3002는 `server/index.ts:139`와 `vite.config.ts:11` 두 곳에 하드코딩돼 있다. 바꿀 때는 둘 다 수정한다.
- 프론트엔드에서는 `/api/...` 상대 경로만 사용한다 (`src/App.tsx`, `src/hooks/useComponentGenerator.ts:23`). 호스트나 포트를 직접 쓰지 마라. Vite 프록시에 의존한다.
- 새 로직은 부수효과 없는 순수 함수로 별도 파일에 두고 테스트를 붙여라. 테스트가 있는 영역은 `server/generator.ts`, `server/fallback.ts`, `src/components/PromptInput.tsx`다. `server/index.ts`, 훅, 카드/미리보기 컴포넌트에는 테스트가 없으므로 수정 시 직접 동작을 확인한다.
- 코드를 생성·수정하는 작업을 끝내면 완료 보고 전에 `evaluator` 서브 에이전트(`.claude/agents/evaluator.md`)를 호출한다. 변경 파일 경로와 작업 목표를 프롬프트에 넘기고, 지적된 결함은 검증해서 고치거나 반박 근거를 보고에 남긴다. 문서·설정만 바꾼 경우는 생략할 수 있다.
- 세부 규칙은 하위 파일을 따른다. 내용을 이 파일에 반복하지 않는다.

## Project Context

프롬프트로 React 컴포넌트를 생성하고 react-live로 미리보기하는 도구. 소개와 실행 방법은 `README.md` 참고.

Stack: React 19, TypeScript, Vite, Bun(API 프록시), react-live, Vitest, Galmuri(픽셀 폰트).

## Standards and References

- 커밋: `<type>: <한국어 요약>`, type은 feat/fix/refactor/chore. 절차는 `.claude/skills/commit/SKILL.md`. push는 사용자가 요청할 때만 한다.
- UI 텍스트와 커밋 메시지는 한국어, 코드 식별자는 영어.
- Maintenance Policy: 이 문서의 규칙과 코드가 어긋나면 작업을 멈추고 AGENTS.md 수정안을 제안하라.

## Context Map

- **[서버 수정 (Bun API, AI 호출, 응답 정규화)](./server/AGENTS.md)** — `server/` 아래 파일 작업 시.
- **[프론트엔드 수정 (React UI, 테마, 훅)](./src/AGENTS.md)** — `src/` 아래 파일 작업 시.
