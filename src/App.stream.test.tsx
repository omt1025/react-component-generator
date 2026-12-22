import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from './App';

const encoder = new TextEncoder();

function mockStreamingFetch() {
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      controller = c;
    },
  });

  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url === '/api/config') {
        return Response.json({ envKeys: { anthropic: false, google: false } });
      }
      return new Response(body);
    }),
  );

  return {
    push: (line: object) => controller.enqueue(encoder.encode(`${JSON.stringify(line)}\n`)),
    close: () => controller.close(),
  };
}

async function startGeneration() {
  localStorage.setItem('rcg:apiKey', JSON.stringify('AIza-saved'));
  const user = userEvent.setup();
  render(<App />);
  await user.type(screen.getByRole('textbox', { name: '만들 컴포넌트 설명' }), '로그인 폼');
  await user.click(screen.getByRole('button', { name: '컴포넌트 생성' }));
}

describe('App 스트리밍 UX', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('코드가 도착하면 코드 탭에 실시간으로 보여준다', async () => {
    const stream = mockStreamingFetch();
    await startGeneration();

    stream.push({ type: 'delta', text: 'const Login = () => ' });
    expect(await screen.findByText(/const Login = \(\) =>/)).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: '코드' })).toHaveAttribute('aria-selected', 'true');

    stream.push({ type: 'delta', text: '<form />;' });
    expect(await screen.findByText(/<form \/>;/)).toBeInTheDocument();

    stream.push({ type: 'done', code: 'render(<b>ok</b>)' });
    stream.close();
  });

  it('생성이 끝나면 미리보기 탭으로 전환한다', async () => {
    const stream = mockStreamingFetch();
    await startGeneration();

    stream.push({ type: 'delta', text: 'partial' });
    await screen.findByText(/partial/);

    stream.push({ type: 'done', code: 'render(<b>ok</b>)' });
    stream.close();

    await waitFor(() =>
      expect(screen.getByRole('tab', { name: '미리보기' })).toHaveAttribute('aria-selected', 'true'),
    );
    expect(screen.getByRole('tab', { name: '미리보기' })).toBeEnabled();
    expect(screen.queryByText(/partial/)).not.toBeInTheDocument();
  });
});
