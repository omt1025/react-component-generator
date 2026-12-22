import { describe, expect, it } from 'vitest'
import { findMissingTestWarning } from './test-reminder'

const ROOT = '/proj'
const none = () => false

describe('findMissingTestWarning', () => {
  it('src 아래 파일에 같은 이름의 테스트가 없으면 경고 1줄을 반환한다', () => {
    const warning = findMissingTestWarning('/proj/src/utils/foo.ts', ROOT, none)
    expect(warning).toContain('src/utils/foo.ts')
    expect(warning).not.toContain('\n')
  })

  it('같은 이름의 .test.ts가 있으면 경고하지 않는다', () => {
    const exists = (p: string) => p === '/proj/src/utils/foo.test.ts'
    expect(findMissingTestWarning('/proj/src/utils/foo.ts', ROOT, exists)).toBeNull()
  })

  it('.tsx 파일은 .test.tsx가 있으면 경고하지 않는다', () => {
    const exists = (p: string) => p === '/proj/src/components/Card.test.tsx'
    expect(findMissingTestWarning('/proj/src/components/Card.tsx', ROOT, exists)).toBeNull()
  })

  it('.tsx 파일도 .test.ts가 있으면 경고하지 않는다', () => {
    const exists = (p: string) => p === '/proj/src/components/Card.test.ts'
    expect(findMissingTestWarning('/proj/src/components/Card.tsx', ROOT, exists)).toBeNull()
  })

  it('src 밖의 파일은 무시한다', () => {
    expect(findMissingTestWarning('/proj/server/index.ts', ROOT, none)).toBeNull()
  })

  it('테스트 파일 자체는 무시한다', () => {
    expect(findMissingTestWarning('/proj/src/utils/foo.test.ts', ROOT, none)).toBeNull()
  })

  it('ts/tsx가 아닌 파일은 무시한다', () => {
    expect(findMissingTestWarning('/proj/src/App.css', ROOT, none)).toBeNull()
  })

  it('src/test 설정 파일은 무시한다', () => {
    expect(findMissingTestWarning('/proj/src/test/setup.ts', ROOT, none)).toBeNull()
  })

  it('드라이브 문자 대소문자가 달라도 src 아래 파일로 인식한다', () => {
    const warning = findMissingTestWarning('c:/Users/me/proj/src/utils/foo.ts', 'C:/Users/me/proj', none)
    expect(warning).toContain('src/utils/foo.ts')
  })

  it('대소문자가 달라도 같은 이름의 테스트가 있으면 경고하지 않는다', () => {
    const exists = (p: string) => p === 'c:/Users/me/proj/src/utils/foo.test.ts'
    expect(findMissingTestWarning('c:/Users/me/proj/src/utils/foo.ts', 'C:/Users/me/proj', exists)).toBeNull()
  })

  it('윈도우 경로 구분자도 처리한다', () => {
    const warning = findMissingTestWarning('C:\\proj\\src\\utils\\foo.ts', 'C:\\proj', none)
    expect(warning).toContain('src/utils/foo.ts')
  })
})
