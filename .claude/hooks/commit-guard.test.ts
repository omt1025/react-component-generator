import { describe, expect, it } from 'vitest'
import { isGitCommit } from './commit-guard'

describe('isGitCommit', () => {
  it('git commit 명령을 감지한다', () => {
    expect(isGitCommit('git commit -m "feat: 추가"')).toBe(true)
  })

  it('git add와 commit이 && 로 이어진 명령을 감지한다', () => {
    expect(isGitCommit('git add . && git commit -m "x"')).toBe(true)
  })

  it('git -C 옵션이 붙은 commit도 감지한다', () => {
    expect(isGitCommit('git -C . commit -m "x"')).toBe(true)
  })

  it('세미콜론이나 줄바꿈 뒤의 commit도 감지한다', () => {
    expect(isGitCommit('echo hi; git commit -m "x"')).toBe(true)
    expect(isGitCommit('echo hi\ngit commit -m "x"')).toBe(true)
  })

  it('PowerShell 호출 연산자(&)가 붙은 git commit도 감지한다', () => {
    expect(isGitCommit('& git commit -m "x"')).toBe(true)
    expect(isGitCommit('git add .; & git commit -m "x"')).toBe(true)
  })

  it('git.exe로 실행한 commit도 감지한다', () => {
    expect(isGitCommit('git.exe commit -m "x"')).toBe(true)
  })

  it('서브셸 안의 git commit도 감지한다', () => {
    expect(isGitCommit('(git commit -m "x")')).toBe(true)
  })

  it('commit이 아닌 git 명령은 무시한다', () => {
    expect(isGitCommit('git status')).toBe(false)
    expect(isGitCommit('git log --oneline')).toBe(false)
  })

  it('commit으로 시작하는 다른 이름(파일명, 하위 명령)은 커밋으로 보지 않는다', () => {
    expect(isGitCommit('git --no-pager log commit-guard.ts')).toBe(false)
    expect(isGitCommit('git commit-tree abc123')).toBe(false)
  })

  it('commit이라는 단어가 인자로만 들어간 명령은 무시한다', () => {
    expect(isGitCommit('echo "git commit"')).toBe(false)
    expect(isGitCommit('git log --grep=commit')).toBe(false)
  })
})
