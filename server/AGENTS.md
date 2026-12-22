# server/AGENTS.md

## Module Context

Bun으로 실행되는 AI API 프록시. 프롬프트를 Anthropic/Google에 전달하고, 응답을 react-live가 실행할 수 있는 코드로 정규화해 반환한다.

## Tech Stack and Constraints

- 런타임은 Bun (`Bun.serve`, `process.env`). Node 전용 API나 외부 HTTP 라이브러리를 추가하지 말고 전역 `fetch`를 쓴다 (`index.ts:69`, `:101`).
- 환경변수: `ANTHROPIC_API_KEY`, `GOOGLE_API_KEY` (`index.ts:59-62`). 요청에 담긴 키가 환경변수보다 우선한다 (`:64-66`).

## Implementation Patterns

- `index.ts`는 import 시점에 `Bun.serve`를 실행한다 (`:138`). 테스트에서 import하면 3002 포트 서버가 뜬다. 테스트가 필요한 로직은 `generator.ts`, `fallback.ts`처럼 부수효과 없는 모듈로 분리하고 `*.test.ts`를 옆에 둔다 (`generator.ts:1-2`에 같은 의도가 명시돼 있다).
- 모든 응답에 `CORS_HEADERS`를 붙인다. 새 응답을 추가할 때 빠뜨리지 마라 (`index.ts:51-55`).
- Google 모델 폴백 순서는 `GOOGLE_MODELS` 배열이 정의한다 (`index.ts:5`).

## Testing Strategy

- `bun run test -- server/`. 서버 테스트도 `vite.config.ts:17`의 jsdom 환경에서 돌아간다. Bun 전용 API를 테스트 대상 모듈에서 쓰면 실패한다.

## Local Golden Rules

- **응답 정규화는 프롬프트와 후처리 이중 방어다.** `SYSTEM_PROMPT`가 "render() 호출 필수"(`index.ts:12`)와 "코드펜스 금지"(`:16`)를 지시하고, 후처리가 `ensureRenderCall`(`generator.ts:16`), `stripCodeFences`(`generator.ts:5`)로 한 번 더 막는다. 어느 한쪽만 제거하지 마라. 모델이 지시를 어기면 미리보기가 비어 버린다.
- **SYSTEM_PROMPT의 "import 금지"와 "TypeScript 문법 금지"는 하드 제약이다.** react-live는 `noInline` 모드로 코드를 실행하며 (`src/components/LivePreview.tsx:11`) React를 전역으로 제공한다. import나 타입 표기가 들어가면 런타임 에러가 난다 (`index.ts:11`, `:20`). 프롬프트를 고쳐도 이 두 줄은 유지한다.
- **프로바이더 간 비대칭을 의식하라.** 모델 폴백(`index.ts:134-136`)과 `MAX_TOKENS` 잘림 감지(`:123-125`)는 Google 경로에만 있고, Anthropic 경로(`:68-96`)에는 없다. 공통 동작을 추가할 때는 두 경로 모두에 적용할지 판단하고, 한쪽만 고쳤다면 그 이유를 남겨라.
- **에러 분류는 메시지 문자열에 의존한다.** `catch`가 `message.includes('503')`, `'429'`로 상태를 판별한다 (`:194`, `:201`). 새 호출 함수는 `... API error: ${response.status}` 형식으로 상태 코드를 메시지에 포함해야 사용자용 문구로 변환된다.
- 입력 검증 순서(키 확인 후 prompt 확인, `:167-181`)와 상태 코드(400)는 프론트엔드가 `data.error`를 그대로 표시하는 것과 연결돼 있다 (`src/hooks/useComponentGenerator.ts:32`). 에러 응답은 항상 `{ error: string }` 형태를 유지한다.
