import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ComponentCard } from './ComponentCard';
import type { GeneratedComponent } from '../types';

const component: GeneratedComponent = {
  id: '1',
  prompt: '버튼',
  code: 'const A = () => <b>hi</b>;\nrender(<A />);',
  createdAt: new Date('2026-01-01T09:00:00'),
};

function renderCard(streaming?: boolean) {
  return render(
    <ComponentCard
      component={component}
      onRemove={vi.fn()}
      onRegenerate={vi.fn()}
      isLoading={false}
      streaming={streaming}
    />,
  );
}

describe('ComponentCard 스트리밍', () => {
  it('스트리밍이 아니면 미리보기 탭이 기본으로 선택된다', () => {
    renderCard();
    expect(screen.getByRole('tab', { name: '미리보기' })).toHaveAttribute('aria-selected', 'true');
  });

  it('스트리밍 중에는 코드 탭이 선택되고 코드를 보여준다', () => {
    renderCard(true);
    expect(screen.getByRole('tab', { name: '코드' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText(/const A = \(\) => <b>hi<\/b>;/)).toBeInTheDocument();
  });

  it('스트리밍 중에는 미리보기 탭을 선택할 수 없다', () => {
    renderCard(true);
    expect(screen.getByRole('tab', { name: '미리보기' })).toBeDisabled();
  });

  it('스트리밍 중에는 삭제와 새로고침 버튼이 비활성화된다', () => {
    renderCard(true);
    expect(screen.getByRole('button', { name: '삭제' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '미리보기 새로고침' })).toBeDisabled();
  });

  it('스트리밍 중에는 생성 중임을 알린다', () => {
    renderCard(true);
    expect(screen.getByRole('status')).toHaveTextContent('코드 생성 중');
  });
});
