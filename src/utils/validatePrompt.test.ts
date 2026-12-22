import { describe, it, expect } from 'vitest';
import { validatePrompt } from './validatePrompt';

describe('validatePrompt', () => {
  it('정확히 500자는 유효하고 글자 수를 반환한다', () => {
    const result = validatePrompt('가'.repeat(500));
    expect(result.valid).toBe(true);
    expect(result.length).toBe(500);
  });

  it('501자부터는 무효이고 글자 수 제한을 안내하는 에러를 반환한다', () => {
    const result = validatePrompt('가'.repeat(501));
    expect(result.valid).toBe(false);
    expect(result.error).toBe('프롬프트는 500자 이하로 입력해주세요. (현재 501자)');
  });

  it('앞뒤 공백은 글자 수에 포함하지 않는다', () => {
    const result = validatePrompt(`  ${'가'.repeat(500)}  \n`);
    expect(result.valid).toBe(true);
    expect(result.length).toBe(500);
  });
});
