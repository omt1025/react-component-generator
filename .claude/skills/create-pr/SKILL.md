---
name: create-pr
description: |
  현재 브랜치의 변경사항을 분석해 템플릿에 맞는 PR 제목과 본문을 작성하고 GitHub Pull Request를 생성한다.
  "PR 만들어줘", "PR 생성", "풀리퀘스트 올려줘", "create pr", "/create-pr" 같은 요청에 활성화한다.
  PR 생성까지만 수행하며 머지하지 않는다.
context: fork
---

# create-pr: Pull Request 생성

이 스킬은 `context: fork`로 실행되므로 이전 대화 내용을 볼 수 없다. 필요한 정보는 모두 git과 gh로 직접 수집한다.

## 언어 규칙

프로젝트 성격으로 PR 언어와 템플릿을 정한다. 위에서부터 먼저 해당하는 항목을 따른다.

1. `AGENTS.md`/`CLAUDE.md`에 PR 언어 지침이 있으면 그것을 따른다.
2. **해외 오픈소스 프로젝트 -> 영어**, 템플릿 `references/pr-template.en.md`
3. **한국 프로젝트 -> 한국어**, 템플릿 `references/pr-template.ko.md`

판단 근거(여러 개를 종합한다):

- `README.md` 본문 언어, 기존 PR/이슈 제목 언어 (`gh pr list --state all --limit 10`)
- 최근 커밋 메시지 언어 (`git log -10 --format=%s`)
- 저장소 소유자·조직의 성격, `CONTRIBUTING.md`/LICENSE 등 오픈소스 관례
- 근거가 엇갈리거나 불명확하면 기존 PR·커밋에서 가장 많이 쓰인 언어를 따르고, 그래도 모르면 한국어를 쓴다. 선택한 언어와 근거를 최종 보고에 한 줄로 적는다.

공통 규칙:

- 코드 식별자, 파일 경로, 명령어는 언어와 관계없이 원문 그대로 쓴다.
- 최종 보고(사용자에게 돌려주는 결과)는 항상 한국어로 쓴다.

## 템플릿

선택한 언어의 템플릿 파일 하나만 읽어 그 구조를 따른다. 다른 언어 파일은 읽지 않는다. 해당 없는 항목은 지우지 말고 "None" 또는 "해당 없음"으로 쓴다.

- 영어: `references/pr-template.en.md`
- 한국어: `references/pr-template.ko.md`

## 절차

### 1. 사전 확인

```bash
gh auth status
git branch --show-current
git status --short
gh repo view --json name,defaultBranchRef -q '.name + " " + .defaultBranchRef.name'
```

- `gh` 로그인이 안 되어 있으면 중단하고 `! gh auth login`을 안내한다.
- 원격(`origin`)이 없으면 중단하고 알린다.
- 커밋되지 않은 변경이 있으면 PR에 포함되지 않는다는 사실을 보고에 적는다. 커밋은 대신 만들지 않는다. 필요하면 `/commit`을 안내한다.
- 현재 브랜치가 기본 브랜치(main)이면 PR을 만들 수 없다. 변경 내용에서 이름을 정해 `<type>/<짧은-설명>` 브랜치를 만들어 이동한 뒤 계속한다. 커밋이 아직 main에 올라가 있으면 main은 건드리지 않는다.

### 2. 변경 분석

기본 브랜치를 base로 삼는다.

```bash
git fetch origin
git log --oneline origin/<base>..HEAD
git diff --stat origin/<base>...HEAD
git diff origin/<base>...HEAD
```

- 비교할 커밋이 없으면 "PR로 올릴 변경이 없습니다"라고 알리고 종료한다.
- 커밋 메시지가 아니라 실제 diff를 기준으로 무엇이 달라졌는지 파악한다.
- 사용자에게 보이는 변화, 동작 변화, 위험이 있는 부분(설정·API 계약·의존성)을 구분해 둔다.

### 3. 검증 실행

`AGENTS.md`의 명령어를 따른다. 결과는 본문의 Test plan에 실제 결과로 적는다. 실행하지 않은 항목을 통과했다고 쓰지 않는다.

```bash
bun run lint
bun run test
bun run build
```

- 실패하면 PR은 만들되, 실패 사실과 출력 요약을 본문 Test plan과 최종 보고에 그대로 적는다.
- 빌드 산출물(`dist/`)이 생기면 삭제한다.

### 4. 제목과 본문 작성

- 제목: 70자 이내, 커밋 컨벤션과 같은 `<type>: <summary>` 형식(feat/fix/refactor/chore). 커밋이 여러 개면 전체를 대표하는 하나로 요약한다.
- 본문: 선택한 언어의 템플릿을 채운다. 무엇을 바꿨는지(What)보다 왜 바꿨는지(Why)와 리뷰어가 볼 지점을 우선한다.
- 본문 끝에 세션이 지정한 PR attribution 줄이 있으면 그대로 붙인다. 사용자·프로젝트 규칙이 있으면 그쪽이 우선한다.
- 비밀 값, 토큰, `.env` 내용, 로컬 절대 경로를 본문에 넣지 않는다.
- 본문은 임시 파일에 쓰고 `--body-file`로 전달한다. 임시 파일은 저장소 밖(시스템 임시 디렉터리)에 만들고 끝나면 지운다.

### 5. push와 PR 생성

```bash
git push -u origin HEAD
gh pr create --base <base> --title "<title>" --body-file <file>
```

- `git push`는 현재 브랜치를 올리는 것만 한다. `--force`, 기본 브랜치로의 직접 push는 쓰지 않는다.
- 이미 같은 브랜치의 열린 PR이 있으면(`gh pr view`) 새로 만들지 않고 `gh pr edit`으로 제목과 본문을 갱신한다.
- 사용자가 요청하지 않으면 draft, 리뷰어 지정, 라벨은 붙이지 않는다.

### 6. 보고

한국어로 아래를 돌려준다.

```
PR: <URL>
제목: <title>
base <- head: <base> <- <branch>
포함된 커밋: <n>개
검증: lint 통과 / test 통과 (<n>개) / build 통과  (실패·미실행이면 그대로 표기)
언어: <영어/한국어> (근거: <한 줄>)
참고: <커밋되지 않은 변경, 실패한 검증 등 주의사항>
```

## 금지 사항

- PR을 머지하지 않는다. (`gh pr merge` 금지)
- 기본 브랜치에 직접 push하거나 force push하지 않는다.
- 검증을 실행하지 않고 통과했다고 쓰지 않는다.
- 사용자 대신 커밋을 만들지 않는다.
