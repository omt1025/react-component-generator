import { describe, it, expect, beforeEach, vi } from 'vitest';
import { readStorage, writeStorage } from './storage';

describe('storage', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('저장한 값을 다시 읽어온다', () => {
    writeStorage('k', { a: 1 });
    expect(readStorage('k', null)).toEqual({ a: 1 });
  });

  it('저장된 값이 없으면 fallback을 반환한다', () => {
    expect(readStorage('missing', 'default')).toBe('default');
  });

  it('JSON이 깨져 있으면 fallback을 반환한다', () => {
    localStorage.setItem('broken', '{not json');
    expect(readStorage('broken', 'default')).toBe('default');
  });

  it('parse가 값을 거부하면 fallback을 반환한다', () => {
    writeStorage('k', 123);
    const parse = (raw: unknown) => (typeof raw === 'string' ? raw : undefined);
    expect(readStorage('k', 'default', parse)).toBe('default');
  });

  it('저장소가 가득 차 쓰기에 실패해도 예외를 던지지 않는다', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('quota', 'QuotaExceededError');
    });
    expect(() => writeStorage('k', 'v')).not.toThrow();
  });

  it('parse가 반환한 값으로 변환해서 돌려준다', () => {
    writeStorage('k', '2026-01-01T00:00:00.000Z');
    const parse = (raw: unknown) => (typeof raw === 'string' ? new Date(raw) : undefined);
    expect(readStorage<Date | null>('k', null, parse)).toEqual(new Date('2026-01-01T00:00:00.000Z'));
  });
});
