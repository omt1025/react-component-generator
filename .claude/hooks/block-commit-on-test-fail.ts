// PreToolUse(Bash) 훅: git commit 직전에 전체 테스트를 실행하고, 하나라도 실패하면 차단(exit 2)한다.
import { isGitCommit } from './commit-guard'

const input = JSON.parse(await Bun.stdin.text()) as {
  tool_input?: { command?: string }
}

if (!isGitCommit(input.tool_input?.command ?? '')) process.exit(0)

const result = Bun.spawnSync(['bun', 'run', 'test'], {
  stdout: 'pipe',
  stderr: 'pipe',
})

if (result.exitCode === 0) process.exit(0)

const output = `${result.stdout.toString()}\n${result.stderr.toString()}`.trim()
console.error(
  `커밋 차단: 테스트가 실패했습니다. 모든 테스트를 통과시킨 뒤 다시 커밋하세요.\n\n${output.slice(-3000)}`,
)
process.exit(2)
