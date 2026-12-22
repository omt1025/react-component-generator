// 명령 시작 또는 && ; | 줄바꿈 뒤에 오는 `git [옵션...] commit`만 감지한다.
const GIT_COMMIT = /(?:^|&&|\|\||[;|\n])\s*git(?:\s+-\S+(?:\s+[^-\s]\S*)?)*\s+commit\b/

export function isGitCommit(command: string): boolean {
  return GIT_COMMIT.test(command)
}
