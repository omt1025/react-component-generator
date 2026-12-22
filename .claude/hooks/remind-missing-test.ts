// PostToolUse(Write|Edit) 훅: src/ 아래 파일을 고쳤는데 같은 이름의 테스트가 없으면 stderr로 경고 1줄을 남긴다.
// 도구는 이미 실행된 뒤라 작업은 그대로 진행된다. exit 2는 stderr를 Claude에게 전달하는 용도다.
import { existsSync } from 'node:fs'
import { findMissingTestWarning } from './test-reminder'

const input = JSON.parse(await Bun.stdin.text()) as {
  tool_input?: { file_path?: string }
}

const filePath = input.tool_input?.file_path
if (!filePath) process.exit(0)

const projectDir = process.env.CLAUDE_PROJECT_DIR ?? process.cwd()
const warning = findMissingTestWarning(filePath, projectDir, existsSync)

if (!warning) process.exit(0)

console.error(warning)
process.exit(2)
