import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, fireEvent } from '@testing-library/react';
import { CodeView } from './CodeView';

// jsdom은 레이아웃이 없어 스크롤 관련 값이 모두 0이므로 직접 흉내 낸다.
const original = {
  scrollHeight: Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollHeight'),
  clientHeight: Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight'),
  scrollTop: Object.getOwnPropertyDescriptor(Element.prototype, 'scrollTop'),
};

beforeEach(() => {
  Object.defineProperty(HTMLElement.prototype, 'scrollHeight', { configurable: true, get: () => 1000 });
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => 100 });
  Object.defineProperty(HTMLElement.prototype, 'scrollTop', {
    configurable: true,
    get() {
      return (this as { __top?: number }).__top ?? 0;
    },
    set(value: number) {
      (this as { __top?: number }).__top = value;
    },
  });
});

afterEach(() => {
  for (const [key, descriptor] of Object.entries(original)) {
    const target = key === 'scrollTop' ? Element.prototype : HTMLElement.prototype;
    if (descriptor) Object.defineProperty(target, key, descriptor);
    else delete (target as unknown as Record<string, unknown>)[key];
  }
});

const getBlock = (container: HTMLElement) => container.querySelector('pre') as HTMLPreElement;

describe('CodeView follow', () => {
  it('follow가 켜져 있으면 코드가 늘어날 때 맨 아래로 스크롤한다', () => {
    const { container, rerender } = render(<CodeView code="a" follow />);
    rerender(<CodeView code="a\nb" follow />);
    expect(getBlock(container).scrollTop).toBe(1000);
  });

  it('follow가 꺼져 있으면 스크롤을 건드리지 않는다', () => {
    const { container, rerender } = render(<CodeView code="a" />);
    rerender(<CodeView code="a\nb" />);
    expect(getBlock(container).scrollTop).toBe(0);
  });

  it('사용자가 위로 스크롤해 읽는 중이면 끌어내리지 않는다', () => {
    const { container, rerender } = render(<CodeView code="a" follow />);
    const block = getBlock(container);
    block.scrollTop = 100; // 맨 아래(900)에서 멀리 올라감
    fireEvent.scroll(block);

    rerender(<CodeView code="a\nb" follow />);
    expect(block.scrollTop).toBe(100);
  });

  it('다시 맨 아래 근처로 내려오면 따라가기를 재개한다', () => {
    const { container, rerender } = render(<CodeView code="a" follow />);
    const block = getBlock(container);
    block.scrollTop = 100;
    fireEvent.scroll(block);
    block.scrollTop = 890; // 맨 아래(900) 근처
    fireEvent.scroll(block);

    rerender(<CodeView code="a\nb" follow />);
    expect(block.scrollTop).toBe(1000);
  });
});
