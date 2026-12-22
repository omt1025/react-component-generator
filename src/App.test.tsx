import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from './App';

function mockFetch() {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url === '/api/config') {
        return Response.json({ envKeys: { anthropic: false, google: false } });
      }
      return new Response('{"type":"done","code":"render(<b>ok</b>)"}\n');
    }),
  );
}

describe('App 상태 유지', () => {
  beforeEach(() => {
    localStorage.clear();
    mockFetch();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('저장된 Provider를 복원한다', () => {
    localStorage.setItem('rcg:provider', JSON.stringify('anthropic'));
    render(<App />);
    expect(screen.getByLabelText('Provider')).toHaveValue('anthropic');
  });

  it('저장된 Provider 값이 올바르지 않으면 기본값(google)을 쓴다', () => {
    localStorage.setItem('rcg:provider', JSON.stringify('unknown'));
    render(<App />);
    expect(screen.getByLabelText('Provider')).toHaveValue('google');
  });

  it('저장된 API 키를 복원한다', () => {
    localStorage.setItem('rcg:apiKey', JSON.stringify('AIza-saved'));
    render(<App />);
    expect(screen.getByLabelText('API Key')).toHaveValue('AIza-saved');
  });

  it('입력한 API 키를 저장한다', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.type(screen.getByLabelText('API Key'), 'AIza-new');
    expect(JSON.parse(localStorage.getItem('rcg:apiKey')!)).toBe('AIza-new');
  });

  it('생성한 프롬프트를 히스토리에 저장하고 목록에 보여준다', async () => {
    localStorage.setItem('rcg:apiKey', JSON.stringify('AIza-saved'));
    const user = userEvent.setup();
    render(<App />);

    await user.type(screen.getByRole('textbox', { name: '만들 컴포넌트 설명' }), '로그인 폼');
    await user.click(screen.getByRole('button', { name: '컴포넌트 생성' }));

    await waitFor(() =>
      expect(JSON.parse(localStorage.getItem('rcg:history')!)).toEqual(['로그인 폼']),
    );
    expect(screen.getByText('최근 프롬프트')).toBeInTheDocument();
  });
});
