import { describe, it, expect } from 'vitest';
import { parseComponents } from './parseComponents';

const valid = { id: '1', prompt: '버튼', code: 'render(<b/>)', createdAt: '2026-01-01T09:00:00.000Z' };

describe('parseComponents', () => {
  it('배열이 아니면 undefined를 반환한다', () => {
    expect(parseComponents({ not: 'array' })).toBeUndefined();
  });

  it('필수 필드가 문자열이 아닌 항목은 제외한다', () => {
    const result = parseComponents([valid, { ...valid, id: 2 }, { ...valid, code: null }]);
    expect(result).toHaveLength(1);
    expect(result![0].id).toBe('1');
  });

  it('createdAt이 유효한 날짜가 아닌 항목은 제외한다', () => {
    expect(parseComponents([{ ...valid, createdAt: 'not-a-date' }])).toEqual([]);
  });

  it('null 같은 객체가 아닌 항목이 섞여 있어도 예외 없이 제외한다', () => {
    expect(parseComponents([null, 'x', valid])).toHaveLength(1);
  });
});
