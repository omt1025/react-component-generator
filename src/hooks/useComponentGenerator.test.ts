import { describe, it, expect, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useComponentGenerator } from './useComponentGenerator';

const KEY = 'rcg:components';

describe('useComponentGenerator 저장 복원', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('저장된 컴포넌트를 복원하고 createdAt을 Date로 되돌린다', () => {
    localStorage.setItem(
      KEY,
      JSON.stringify([
        { id: '1', prompt: '버튼', code: 'render(<b/>)', createdAt: '2026-01-01T09:00:00.000Z' },
      ]),
    );

    const { result } = renderHook(() => useComponentGenerator());

    expect(result.current.components).toHaveLength(1);
    expect(result.current.components[0].prompt).toBe('버튼');
    expect(result.current.components[0].createdAt).toBeInstanceOf(Date);
  });
});
