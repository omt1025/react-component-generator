# src/AGENTS.md

## Module Context

React 19 프론트엔드. 프롬프트 입력, 설정, 생성 결과(미리보기/코드)를 클래식 Macintosh 데스크톱 테마의 창 UI로 보여준다. 서버와는 `/api/*`로만 통신한다.

## Tech Stack and Constraints

- 스타일은 일반 CSS 두 파일이다. 토큰과 베이스는 `index.css`, 레이아웃과 컴포넌트 스타일은 `App.css`. CSS-in-JS나 유틸리티 프레임워크를 추가하지 마라.
- 폰트는 Galmuri 하나다. `index.css` 상단의 `@font-face` 3개(Galmuri11 400/700, GalmuriMono11)만 woff2로 불러온다. `galmuri/dist/galmuri.css` 전체를 import하면 모든 ttf가 번들돼 용량이 수 MB 늘어난다.

## Implementation Patterns

- 패널은 `.win` > `.win-title` + `.win-body` 구조를 재사용한다. 새 패널을 만들 때 별도 카드 스타일을 만들지 마라.
- 색은 `index.css`의 `:root` 변수(`--ink`, `--paper`, `--platinum`, `--yellow`, `--blue`, `--red`, `--green`)만 쓴다. 헥스 값을 컴포넌트 CSS에 새로 쓰지 마라.
- 버튼은 2px 잉크 테두리와 단색 오프셋 그림자를 쓰고, `:active`에서 그림자를 없애며 2px 이동한다 (`App.css`의 `.btn-*` 공통 규칙). 새 버튼 클래스는 그 선택자 묶음에 추가한다.
- 라운드는 의도적으로 구분돼 있다. 창, 입력, 칩은 각진 모서리, 버튼과 탭만 둥글다. 섞지 마라.

## Testing Strategy

- `bun run test -- src/`. 컴포넌트 테스트는 Testing Library로 접근 가능한 이름(role + name)을 조회한다.

## Local Golden Rules

- **버튼/레이블 문구는 테스트와 묶여 있다.** `PromptInput.test.tsx`가 `'컴포넌트 생성'`, `'생성 중...'` 버튼 이름으로 조회한다 (`:9`, `:18`, `:27`). 문구를 바꾸면 테스트를 함께 수정한다. 입력창은 `getByRole('textbox')` 단일 조회라서 `PromptInput` 안에 textbox를 하나 더 추가하면 깨진다 (`:17`).
- **미리보기는 LivePreview 안에서만 렌더한다.** `react-live`의 `noInline` 모드는 생성 코드의 `render()` 호출을 기대한다 (`components/LivePreview.tsx:11`). 생성 코드는 임의 코드이므로 `LivePreview` 밖에서 평가하거나 `dangerouslySetInnerHTML`로 넣지 마라.
- 미리보기 새로고침은 `key`를 바꿔 리마운트하는 방식이다 (`components/ComponentCard.tsx:74`, `previewKey`). 상태를 위로 올리거나 key를 제거하면 애니메이션 컴포넌트를 다시 재생할 수 없다.
- API 키 입력값은 프로바이더를 바꿀 때 초기화된다 (`App.tsx` `handleProviderChange`). 다른 프로바이더로 키가 전송되지 않게 하는 동작이므로 유지한다.
- **API 키, Provider, 프롬프트 히스토리, 생성된 컴포넌트는 `localStorage`에 저장된다** (`usePersistentState`, 키는 `rcg:` 접두사: `rcg:apiKey`, `rcg:provider`, `rcg:history`, `rcg:components`). 상태를 새로 영속화할 때는 직접 `localStorage`를 쓰지 말고 `usePersistentState`와 `utils/storage.ts`를 쓰고, 불러온 값은 반드시 `parse`로 검증한다. 손상된 저장 데이터가 렌더링을 깨뜨리면 안 된다.
- **생성 코드는 앱과 같은 origin에서 실행된다** (`LivePreview`). 그 코드는 `localStorage`의 `rcg:apiKey`를 읽을 수 있다. 미리보기를 iframe 샌드박스 등으로 분리하기 전까지 키를 더 민감한 곳(쿠키 등)으로 옮기거나 저장 범위를 넓히지 마라.
- `/api/config` 실패는 의도적으로 무시한다 (`App.tsx`의 `.catch(() => {})`). 서버 키 상태를 못 읽어도 직접 입력으로 사용할 수 있어야 한다.
