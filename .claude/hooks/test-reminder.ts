const toPosix = (p: string) => p.replace(/\\/g, '/')

export function findMissingTestWarning(
  filePath: string,
  projectDir: string,
  exists: (path: string) => boolean,
): string | null {
  const file = toPosix(filePath)
  const root = toPosix(projectDir).replace(/\/$/, '')

  if (!file.startsWith(`${root}/src/`)) return null
  const relative = file.slice(root.length + 1)

  if (relative.startsWith('src/test/')) return null
  const match = file.match(/^(.*)\.(ts|tsx)$/)
  if (!match || /\.test$/.test(match[1])) return null

  const base = match[1]
  if (exists(`${base}.test.ts`) || exists(`${base}.test.tsx`)) return null

  return `[test-reminder] ${relative}에 대응하는 테스트(${relative.replace(/\.(ts|tsx)$/, '.test.*')})가 없습니다.`
}
