// 명령 시작 또는 && ; | 줄바꿈 뒤에 오는 `git [옵션...] commit`만 감지한다.
// PowerShell의 호출 연산자(&), git.exe, 서브셸 ( 도 같은 방식으로 본다.
const GIT_COMMIT = /(?:^|&&|\|\||[;|\n(])\s*(?:&\s*)?git(?:\.exe)?(?:\s+-\S+(?:\s+[^-\s]\S*)?)*\s+commit(?=\s|$)/

export function isGitCommit(command: string): boolean {
  return GIT_COMMIT.test(command)
}
